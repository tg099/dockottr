import { DatabaseSync } from 'node:sqlite'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import type { Sample, Metric, Bucket, Series, StartRecord } from '../shared.ts'

export const day = 86400000
// One row holds a block of up to 60 buckets. Blocks are checkpointed together.
// This keeps writes independent of UI requests and limits SQLite index growth.
export const tiers = [
  { step: 1000, keep: day },
  { step: 10000, keep: 7 * day },
  { step: 60000, keep: 30 * day },
  { step: 900000, keep: 365 * day },
  { step: 3600000, keep: 730 * day },
]
export function merge(bucket: Bucket, point: Bucket) {
  for (const key of Object.keys(point.values) as Metric[]) {
    const s = point.values[key]!,
      old = bucket.values[key]
    if (!old) bucket.values[key] = [...s]
    else {
      old[0] += s[0]
      old[1] += s[1]
      old[2] = Math.min(s[2], old[2])
      if (s[3] > old[3]) {
        old[3] = s[3]
        old[4] = s[4]
      }
      old[5] += s[5]
    }
  }
  return bucket
}
function single(t: number, sample: Sample) {
  const point: Bucket = { t, values: {} }
  for (const k of Object.keys(sample.values) as Metric[]) {
    const v = sample.values[k]!
    if (Number.isFinite(v)) point.values[k] = [v, 1, v, v, t, sample.totals?.[k] ?? 0]
  }
  return point
}
function decode(data: Uint8Array): Bucket[] {
  return JSON.parse(inflateRawSync(data).toString())
}
// Keep slow tiers in short blocks. A checkpoint should not rewrite hours of history.
const width = (step: number) => (step === 1000 ? 60000 : step * 6)
const floor = (t: number, step: number) => Math.floor(t / step) * step
type Block = { name: string; step: number; time: number; points: Bucket[]; dirty: boolean }
export type Start = StartRecord & { name: string }
export class Archive {
  db: DatabaseSync
  blocks = new Map<string, Block>()
  checkpoint = 0
  cleaned = 0
  failed = false
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=2000;
      CREATE TABLE IF NOT EXISTS blocks(name TEXT, step INTEGER,time INTEGER, data BLOB,PRIMARY KEY(name,step,time)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS expires ON blocks(step,time);
      CREATE TABLE IF NOT EXISTS starts(name TEXT,start INTEGER,ready INTEGER, PRIMARY KEY(name,start)) WITHOUT ROWID;`)
  }
  record(time: number, samples: Sample[], starts: Start[] = []) {
    // Finish the previous minute before the next one starts. On clean shutdown the
    // worker also checkpoints partial blocks. Query results include unflushed data.
    if (floor(time, 60000) > floor(this.checkpoint, 60000)) {
      if (this.blocks.size) this.flush(time)
      else this.checkpoint = time
    }
    const save = this.db.prepare('INSERT OR IGNORE INTO starts VALUES(?,?,?)')
    for (const s of starts) save.run(s.name, s.start, s.ready)
    const find = this.db.prepare('SELECT data FROM blocks WHERE name=? AND step=? AND time=?')
    for (const sample of samples) {
      const point = single(time, sample)
      if (!Object.keys(point.values).length) continue
      for (const { step } of tiers) {
        const base = floor(time, width(step)),
          stamp = floor(time, step)
        const id = sample.name + ':' + step + ':' + base
        let block = this.blocks.get(id)
        if (!block) {
          const row = find.get(sample.name, step, base)
          block = {
            name: sample.name,
            step,
            time: base,
            points: row ? decode(row.data as Uint8Array) : [],
            dirty: false,
          }
          this.blocks.set(id, block)
        }
        let last = block.points.at(-1)
        if (!last || last.t < stamp) {
          last = { t: stamp, values: {} }
          block.points.push(last)
        }
        if (last.t === stamp) {
          merge(last, point)
          block.dirty = true
        }
      }
    }
  }
  flush(time = Date.now()) {
    const write = this.db.prepare('INSERT OR REPLACE INTO blocks VALUES(?,?,?,?)')
    this.db.exec('BEGIN')
    try {
      for (const block of this.blocks.values()) {
        if (block.dirty)
          write.run(
            block.name,
            block.step,
            block.time,
            deflateRawSync(JSON.stringify(block.points), { level: 1 }),
          )
      }
      if (time - this.cleaned >= 3600000) {
        const expire = this.db.prepare('DELETE FROM blocks WHERE step=? AND time<?')
        for (const { step, keep } of tiers) expire.run(step, time - keep - width(step))
        this.db.prepare('DELETE FROM starts WHERE start<?').run(time - 730 * day)
        this.cleaned = time
      }
      this.db.exec('COMMIT')
      this.failed = false
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      this.failed = true
      // Bound the dirty set and retry only once per minute on a full disk.
      this.checkpoint = time
      for (const [id, b] of this.blocks)
        if (b.time + width(b.step) < time - 300000) this.blocks.delete(id)
      throw error
    }
    this.checkpoint = time
    for (const [id, b] of this.blocks) {
      b.dirty = false
      if (b.time + width(b.step) <= time) this.blocks.delete(id)
    }
  }
  series(name: string, from: number, until: number, now = Date.now(), hourly = false): Series {
    const target = hourly ? 3600000 : Math.max(1000, (until - from) / 800)
    const available = tiers.filter((t) => now - from <= t.keep)
    const tier = available.filter((t) => t.step <= target).at(-1) ?? available[0] ?? tiers.at(-1)!
    const step = tier.step * Math.ceil(target / tier.step)
    const begin = floor(from, width(tier.step))
    const stored = this.db
      .prepare(
        'SELECT time,data FROM blocks WHERE name=? AND step=? AND time BETWEEN ? AND ? ORDER BY time',
      )
      .all(name, tier.step, begin, until)
    // Decode one block at a time even for two-year queries.
    const source = new Map<number, Bucket[] | Uint8Array>(
      stored.map((r) => [Number(r.time), r.data as Uint8Array]),
    )
    for (const b of this.blocks.values()) {
      if (b.name === name && b.step === tier.step && b.time >= begin && b.time <= until)
        source.set(b.time, b.points)
    }
    const points: Bucket[] = []
    for (const block of source.values())
      for (const p of Array.isArray(block) ? block : decode(block)) {
        if (p.t < floor(from, tier.step) || p.t > until) continue
        const t = floor(p.t, step)
        if (points.at(-1)?.t !== t) points.push({ t, values: {} })
        merge(points.at(-1)!, p)
      }
    const starts = this.db
      .prepare(
        'SELECT start,ready FROM starts WHERE name=? AND start BETWEEN ? AND ? ORDER BY start DESC LIMIT 100',
      )
      .all(name, from, until) as StartRecord[]
    return { from, until, step, points, starts }
  }
}
export type Message =
  | { type: 'record'; time: number; samples: Sample[]; starts: Start[] }
  | { type: 'series'; id: number; name: string; from: number; until: number; hourly: boolean }
  | { type: 'flush' }
if (!isMainThread) {
  const archive = new Archive(workerData.path)
  parentPort!.on('message', (msg: Message) => {
    try {
      if (msg.type === 'series')
        parentPort!.postMessage({
          id: msg.id,
          result: archive.series(msg.name, msg.from, msg.until, Date.now(), msg.hourly),
        })
      else if (msg.type === 'record') {
        archive.record(msg.time, msg.samples, msg.starts)
        parentPort!.postMessage({ ok: !archive.failed })
      } else {
        archive.flush()
        archive.db.close()
        parentPort!.close()
      }
    } catch {
      parentPort!.postMessage({ id: msg.type === 'series' ? msg.id : undefined, error: true })
    }
  })
}
