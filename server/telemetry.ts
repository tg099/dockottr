import { gzip } from 'node:zlib'
import { promisify } from 'node:util'
import { Worker } from 'node:worker_threads'
import { z } from 'zod'
import { Router } from 'express'
import { admin } from './auth.ts'
import { docker, request, type Listed, type Inspect } from './docker.ts'
import { dir, Problem, log } from './store.ts'
import { notify, type Notice } from './notify.ts'
import { Hardware } from './hardware.ts'
import { counters, measure, type Reading, type Stats } from './metrics.ts'
import { readLogs } from './logs.ts'
import type { Monitor } from './monitor.ts'
import type { Message, Start } from './archive.ts'
import type { Live, Runtime, Series, Network, Sample } from '../shared.ts'

const compress = promisify(gzip)
export function total(rows: Runtime[]) {
  const result: Sample = { name: '@total', values: {}, totals: {} }
  for (const row of rows) {
    for (const k of [
      'cpu',
      'ram',
      'rx',
      'tx',
      'read',
      'write',
      'size',
      'memory',
      'cache',
      'anon',
      'shared',
      'swap',
      'errors',
      'drops',
      'packets',
    ] as const) {
      const v = row.values[k],
        t = row.totals?.[k]
      if (v !== undefined) result.values[k] = (result.values[k] ?? 0) + v
      if (t !== undefined) result.totals![k] = (result.totals![k] ?? 0) + t
    }
  }
  return result
}
const interval = Math.min(60, Math.max(1, Math.round(Number(process.env.METRICS_SECONDS) || 1))) * 1000
type Net = { Name: string; Driver: string; Internal: boolean; IPAM?: { Config?: { Subnet?: string }[] } }
type Previous = {
  reading?: Reading
  status: Runtime
  inspected: number
  ready?: number
  problem?: boolean
}
export function readyTime(state: Inspect['State'], now: number, observedStarting: boolean) {
  const start = Date.parse(state.StartedAt ?? '')
  if (!(start > 0 && start <= now) || state.Health?.Status !== 'healthy') return
  const checks = state.Health.Log ?? []
  // Docker retains only a handful of checks. Never mistake a late routine probe for startup.
  const pass = checks.find((c) => c.ExitCode === 0)
  const end = Date.parse(pass?.End ?? '')
  if (end >= start && end <= now && (observedStarting || checks.length < 5)) return end
  if (observedStarting) return now
}
export function runtime(c: Listed): Runtime {
  const labels = c.Labels
  return {
    id: c.Id,
    name: c.Names[0].slice(1),
    state: c.State,
    mode: c.HostConfig.NetworkMode,
    control: !labels?.['com.docker.swarm.service.name'] && labels?.['io.dockottr.self'] !== 'true',
    ports: (c.Ports ?? []).map(({ IP, PrivatePort, PublicPort, Type }) => ({
      IP,
      PrivatePort,
      PublicPort,
      Type,
    })),
    addresses: Object.entries(c.NetworkSettings?.Networks ?? {}).map(([name, n]) => ({
      name,
      ip: n.IPAddress ?? '',
      v6: n.GlobalIPv6Address ?? '',
    })),
    values: { up: c.State === 'running' ? 100 : 0 },
  }
}
function visible(c: Listed) {
  return (
    c.Names?.[0] &&
    c.Labels?.['io.dockottr.helper'] !== 'true' &&
    !/\.dockottr-backup-[a-f0-9]{10}$/.test(c.Names[0])
  )
}
async function inspect(id: string) {
  return request<Inspect>('/containers/' + id + '/json', 'GET', undefined, undefined, false, 4000)
}
class Recorder {
  worker?: Worker
  broken = false
  pending = 0
  next = 0
  queries = new Map<number, (value?: Series) => void>()
  constructor() {
    const worker = (this.worker = new Worker(new URL('./archive.ts', import.meta.url), {
      workerData: { path: dir + '/metrics.db' },
    }))
    worker.on('message', ({ id, result, ok }) => {
      if (id) {
        this.queries.get(id)?.(result)
        this.queries.delete(id)
      } else {
        this.pending = Math.max(0, this.pending - 1)
        this.broken = !ok
      }
    })
    worker.on('error', () => {
      this.broken = true
    })
    worker.on('exit', () => {
      this.worker = undefined
      this.broken = true
      for (const complete of this.queries.values()) complete()
      this.queries.clear()
    })
  }
  write(msg: Extract<Message, { type: 'record' }>) {
    if (!this.worker || this.pending >= 30) {
      this.broken = true
      return
    }
    this.pending++
    this.worker.postMessage(msg)
  }
  async series(name: string, from: number, until: number, hourly: boolean) {
    if (!this.worker || this.queries.size >= 12)
      throw new Problem('Messarchiv ist gerade nicht verfügbar.', 503)
    const id = ++this.next
    const series = await new Promise<Series | undefined>((resolve) => {
      this.queries.set(id, resolve)
      this.worker!.postMessage({ type: 'series', id, name, from, until, hourly } satisfies Message)
    })
    if (!series) throw new Problem('Messarchiv konnte nicht gelesen werden.', 503)
    return series
  }
}
export class Telemetry {
  last: Live = { time: 0, interval, rows: [], devices: [], networks: [], warnings: [] }
  previous = new Map<string, Previous>()
  hardware = new Hardware()
  recorder = new Recorder()
  sizes = new Map<string, number>()
  sizeAt = 0
  netAt = 0
  sizeError = false
  netError = false
  networks: Network[] = []
  failed = false
  stopped = false
  inventory(now: number) {
    if (now - this.sizeAt >= 900000) {
      this.sizeAt = now
      request<Listed[]>('/containers/json?all=1&size=1')
        .then((rows) => {
          this.sizes = new Map(
            rows
              .filter((r) => Number.isFinite(r.SizeRw) && r.SizeRw! >= 0)
              .map((r) => [r.Id, r.SizeRw!]),
          )
          this.sizeError = false
        })
        .catch(() => {
          this.sizeError = true
          this.sizes.clear()
        })
    }
    if (now - this.netAt >= 30000) {
      this.netAt = now
      request<Net[]>('/networks')
        .then((nets) => {
          this.networks = nets.map((n) => ({
            name: n.Name,
            driver: n.Driver,
            internal: n.Internal,
            subnets: (n.IPAM?.Config ?? []).flatMap((c) => (c.Subnet ? [c.Subnet] : [])),
          }))
          this.netError = false
        })
        .catch(() => {
          this.netError = true
        })
    }
  }
  async tick(monitor: Monitor) {
    const time = Date.now()
    const [containers, hw] = await Promise.all([docker.list(), this.hardware.read(time)])
    this.inventory(time)
    const items = containers.filter(visible)
    const rows = items.map(runtime)
    const starts: Start[] = [],
      notices: Notice[] = []
    const next = new Map<string, Previous>()
    let index = 0
    const collect = async () => {
      while (index < items.length) {
        const i = index++,
          c = items[i],
          row = rows[i]
        const old = this.previous.get(row.id)
        const entry: Previous = {
          status: row,
          inspected: old?.inspected ?? 0,
          ready: old?.ready,
          problem: old?.problem,
        }
        next.set(row.id, entry)
        const prev = old?.status
        if (
          !prev ||
          prev.state !== row.state ||
          prev.health === 'starting' ||
          time - entry.inspected >= 5000
        ) {
          try {
            const info = await inspect(row.id)
            const s = info.State
            row.health = s.Health?.Status
            row.restarts = info.RestartCount
            row.exit = s.ExitCode
            row.oom = s.OOMKilled
            const start = Date.parse(s.StartedAt ?? '')
            if (start > 0) row.started = start
            entry.inspected = time
            const same = prev?.started === start
            if (!same) entry.ready = undefined
            if (!entry.ready) {
              const ready = readyTime(s, time, !!prev && (!same || prev.health === 'starting'))
              if (ready) {
                starts.push({ name: row.name, start, ready })
                entry.ready = ready
              }
            }
            const problem =
              (row.state === 'running' && row.health === 'unhealthy') ||
              row.state === 'restarting' ||
              row.state === 'dead' ||
              (row.state === 'exited' && (!!row.oom || !!row.exit))
            const restored = row.state === 'running' && (!row.health || row.health === 'healthy')
            if (
              !monitor.updating(row.name) &&
              ((problem && !entry.problem) || (entry.problem && restored))
            ) {
              const detail = problem
                ? row.oom
                  ? 'RAM erschöpft'
                  : row.health === 'unhealthy'
                    ? 'Healthcheck fehlgeschlagen'
                    : row.state === 'exited'
                      ? 'Exit-Code ' + row.exit
                      : 'Container instabil'
                : 'Container wieder bereit'
              const event = problem ? 'healthFailed' : 'healthRestored'
              const container = { name: row.name, image: c.Image }
              log(problem ? 'error' : 'success', row.name + ' · ' + detail, event, container)
              notices.push({ event, container, detail })
              entry.problem = problem
            }
          } catch {
            row.error = 'Status unvollständig'
            entry.inspected = 0
          }
        } else {
          const { started, health, restarts, exit, oom } = prev
          Object.assign(row, { started, health, restarts, exit, oom })
        }
        if (row.health && row.state === 'running' && row.health !== 'starting')
          row.values.healthy = row.health === 'healthy' ? 100 : 0
        if (row.state === 'running') {
          try {
            const s = await request<Stats>(
              '/containers/' + row.id + '/stats?stream=false&one-shot=true',
              'GET',
              undefined,
              undefined,
              false,
              3000,
            )
            if (!s?.cpu_stats && !s?.memory_stats) throw Error()
            const current = counters(s, Date.now())
            const before = old?.reading
            const valid =
              before && current.t - before.t <= interval * 3 + 1000 && prev?.started === row.started
            const m = measure(s, current, valid ? before : undefined)
            Object.assign(row.values, m.values, hw.byId[row.id])
            row.totals = m.totals
            row.limit = s.memory_stats?.limit
            row.sampled = current.t
            entry.reading = current
          } catch {
            row.error = 'Messwerte fehlen'
          }
        }
        if (this.sizes.has(row.id)) row.values.size = this.sizes.get(row.id)
      }
    }
    await Promise.all(Array.from({ length: Math.min(12, items.length) }, collect))
    this.previous = next
    const warnings = hw.warnings
    if (this.sizeError) warnings.push('Docker liefert keine Größen der beschreibbaren Schichten.')
    if (this.netError) warnings.push('Netzwerkliste konnte nicht aktualisiert werden.')
    if (this.recorder.broken)
      warnings.push('Messarchiv nicht verfügbar. Datenverzeichnis und Speicherplatz prüfen.')
    hw.devices.unshift(total(rows))
    this.last = { time, interval, rows, devices: hw.devices, networks: this.networks, warnings }
    this.recorder.write({
      type: 'record',
      time,
      samples: [...rows.map(({ name, values, totals }) => ({ name, values, totals })), ...hw.devices],
      starts,
    })
    if (notices.length) void notify(notices).catch(() => {})
  }
  async start(monitor: Monitor) {
    const before = Date.now()
    try {
      await this.tick(monitor)
      this.failed = false
    } catch {
      this.failed = true
    }
    if (!this.stopped)
      setTimeout(() => void this.start(monitor), Math.max(100, interval - (Date.now() - before))).unref()
  }
}
const idSchema = z.string().regex(/^[a-f0-9]{64}$/)
const historyQuery = z.object({
  hourly: z.literal('1').optional(),
  name: z.string().min(1).max(256),
  range: z.coerce
    .number()
    .int()
    .min(60000)
    .max(730 * 86400000),
  until: z.coerce.number().int().positive().optional(),
})
export function telemetryRouter(telemetry: Telemetry, monitor: Monitor) {
  const router = Router()
  router.get('/live', (_, res) => {
    const data = telemetry.last
    const stale =
      telemetry.failed || (data.time && Date.now() - data.time > Math.max(10000, interval * 3))
    res.json(
      stale ? { ...data, warnings: ['Keine aktuellen Docker-Messwerte.', ...data.warnings] } : data,
    )
  })
  router.get('/series', async (req, res) => {
    const { name, range, hourly, until = Date.now() } = historyQuery.parse(req.query)
    if (
      (hourly && range > 30 * 86400000) ||
      until > Date.now() + 1000 ||
      until - range < Date.now() - 730 * 86400000 - 5000
    )
      throw new Problem('Zeitraum außerhalb der Aufbewahrung.')
    const result = await telemetry.recorder.series(name, until - range, until, !!hourly)
    res.vary('Accept-Encoding')
    if (req.acceptsEncodings('gzip'))
      res
        .type('json')
        .set('Content-Encoding', 'gzip')
        .send(await compress(JSON.stringify(result), { level: 1 }))
    else res.json(result)
  })
  router.get('/logs/:id', admin, async (req, res) => {
    const id = idSchema.parse(req.params.id)
    const tail = z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .parse(req.query.tail ?? 200)
    const row = monitor.containers.find((c) => c.id === id)
    if (!row) throw new Problem('Container nicht gefunden.', 404)
    const current = await inspect(id)
    if (current.Id !== id || current.Name !== '/' + row.name)
      throw new Problem('Container wurde geändert.', 409)
    res.json({ lines: await readLogs(id, !!current.Config.Tty, tail) })
  })
  router.post('/control', admin, async (req, res) => {
    const { id, action } = z
      .object({ id: idSchema, action: z.enum(['start', 'stop', 'restart', 'pause', 'unpause']) })
      .parse(req.body)
    await monitor.control(id, action, res.locals.user.name)
    res.json({ ok: true })
  })
  return router
}
