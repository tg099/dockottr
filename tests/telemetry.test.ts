import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Archive, day } from '../server/archive.ts'
import { Hardware } from '../server/hardware.ts'
import { measure, counters, diskStats } from '../server/metrics.ts'
import { points, correlation, insight, outliers, trend, summarize } from '../src/measurements.ts'
import { allowedActions, type Container } from '../shared.ts'
import type { Inspect } from '../server/docker.ts'
const dir = mkdtempSync(tmpdir() + '/ottr-stats-')
process.env.DATA_DIR = dir
const { decodeLogs } = await import('../server/logs.ts')
const { db } = await import('../server/store.ts')
const { Monitor } = await import('../server/monitor.ts')
const { docker } = await import('../server/docker.ts')
const { readyTime, runtime, total } = await import('../server/telemetry.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

test('actual elapsed time, reset counters, multiple interfaces, inactive file and I/O service times', () => {
  const snapshot = (i: number) => ({
    cpu_stats: { cpu_usage: { total_usage: i * 3000000000 } },
    memory_stats: {
      usage: 400,
      stats: { total_inactive_file: 100, inactive_file: 22, anon: 177, file: 110, shmem: 50, swap: 5 },
    },
    networks: {
      a: { rx_bytes: 1000 * i, tx_bytes: 400 * i, tx_errors: 1, rx_errors: 2 * i },
      b: { rx_bytes: 100 * i, tx_bytes: 20 * i, tx_errors: 2, rx_errors: 3 * i },
    },
    blkio_stats: {
      io_service_bytes_recursive: [
        { op: 'Read', value: 1000 * i },
        { op: 'Write', value: 300 * i },
        { op: 'Total', value: 1300 * i },
      ],
      io_service_time_recursive: [{ op: 'Read', value: 4e6 * i }],
      io_serviced_recursive: [{ op: 'Read', value: 2 * i }],
    },
  })
  const a = counters(snapshot(1), 1000),
    b = counters(snapshot(2), 3000)
  const m = measure(snapshot(2), b, a)
  assert.deepEqual(m.values, {
    cpu: 150,
    ram: 300,
    memory: 400,
    anon: 177,
    shared: 50,
    cache: 110,
    swap: 5,
    read: 500,
    write: 150,
    rx: 550,
    tx: 210,
    errors: 2.5,
    latency: 2,
  })
  assert.equal(m.totals.rx, 1100)
  assert.equal(measure({}, b).values.cpu, undefined)
  assert.deepEqual(measure({}, { ...a, t: 5000 }, b).values, {})
  assert.deepEqual(measure({}, counters({}, 5000), b).values, {})
  assert.equal(measure({ memory_stats: { usage: 120, stats: { inactive_file: 35 } } }, a).values.ram, 85)
})
test('latency is scoped to the disk, excludes partitions, idle devices and counter resets', () => {
  const a = diskStats('8 0 sda 1 0 0 10 5 0 0 20 0 0 0\n8 1 sda1 1 0 0 10 5 0 0 20 0 0 0', new Map())
  assert.equal(a.devices.length, 1)
  const b = diskStats('8 0 sda 3 0 0 15 7 0 0 23 0 0 0', a.disks)
  assert.equal(b.devices[0].values.latency, 2)
  assert.equal(
    diskStats('8 0 sda 1 0 0 10 5 0 0 20 0 0 0', b.disks).devices[0].values.latency,
    undefined,
  )
  assert.equal(
    diskStats('8 0 sda 3 0 0 15 7 0 0 23 0 0 0', b.disks).devices[0].values.latency,
    undefined,
  )
})
test('GPU readings expire, container mappings are validated and unrelated fields discarded', async () => {
  const hw = new Hardware(),
    id = '1'.repeat(64),
    now = Date.now()
  process.env.GPU_FILE = dir + '/gpu.json'
  writeFileSync(
    process.env.GPU_FILE,
    JSON.stringify({
      time: now,
      containers: { [id]: { gpu: 42, token: 'secret' } },
      devices: [{ name: 'RTX 1', gpu: 80, vram: 400 }],
    }),
  )
  const data = await hw.read(now)
  assert.deepEqual(data.byId[id], { gpu: 42 })
  assert.ok(data.devices.some((d) => d.values.gpu === 80))
  assert.deepEqual((await hw.read(now + 31000)).byId, {})
  delete process.env.GPU_FILE
})
test('archive preserves min/max, timestamp, missing intervals and actual byte deltas across restart and retention tiers', () => {
  const time = Date.UTC(2026, 1, 1)
  const path = dir + '/test.db'
  const a = new Archive(path)
  for (const i of [1, 2, 3, 7, 30, 61])
    a.record(
      time + 1000 * i,
      [{ name: 'web', values: { cpu: i === 2 ? 95 : 5, rx: 13 }, totals: { rx: 20 } }],
      [{ name: 'web', start: time, ready: time + 850 }],
    )
  a.flush(time + 62000)
  a.db.close()
  const b = new Archive(path)
  b.record(time + 63000, [{ name: 'web', values: { cpu: 10 } }])
  const current = b.series('web', time, time + 65000, time + 65000)
  assert.equal(current.step, 1000)
  assert.equal(current.points.length, 7)
  assert.equal(current.starts.length, 1)
  assert.equal(current.points[1].values.cpu![3], 95)
  for (const age of [2, 8, 31, 366]) {
    const coarse = b.series('web', time, time + 65000, time + age * day)
    const result = summarize(points(coarse, 'cpu'))
    assert.equal(result.peak![3], 95)
    assert.equal(result.peak![4], time + 2000)
    assert.equal(result.low, 5)
    assert.equal(result.n, 7)
    assert.equal(summarize(points(coarse, 'rx')).total, 120)
  }
  b.flush(time + 800 * day)
  assert.equal(b.series('web', time, time + 65000, time + 800 * day).points.length, 0)
  b.db.close()
})
test('stable trend and aligned correlation, no leak warning across outages, outliers and insufficient data', () => {
  const a = new Archive(':memory:')
  const start = Date.UTC(2026, 2, 1)
  for (let i = 0; i < 80; i++)
    a.record(start + i * 60000, [
      {
        name: 'web',
        values: { up: 100, cpu: 100 - i, ram: (100 + i) * 1048576, rx: i === 70 ? 300 : 2 },
      },
    ])
  const s = a.series('web', start, start + 80 * 60000, start + 80 * 60000)
  const data = points(s, 'ram')
  assert.ok(trend(data)!.slope > 0)
  assert.equal(insight(s).leak, true)
  assert.ok(insight(s).ramTarget! >= 179 * 1048576)
  assert.equal(outliers(points(s, 'rx')).length, 1)
  assert.ok(correlation(data, points(s, 'cpu'))!.r < -0.99)
  assert.equal(trend(data.slice(0, 5)), undefined)
  assert.equal(correlation(data.slice(0, 5), data), undefined)
  s.points[10].values.up![0] = 0
  assert.equal(insight(s).leak, false)
  a.db.close()
})
test('binary Docker frames, unframed TTY, ANSI removal and truncation checks', () => {
  function frame(n: number, s: string) {
    const b = Buffer.alloc(8)
    b[0] = n
    b.writeUInt32BE(Buffer.byteLength(s), 4)
    return Buffer.concat([b, Buffer.from(s)])
  }
  const encoded = Buffer.concat([frame(1, 'ä\n'), frame(2, '\x1b[31mFehler\x1b[0m\n')])
  assert.deepEqual(decodeLogs(encoded, false, 2), [
    { stream: 'stdout', text: 'ä' },
    { stream: 'stderr', text: 'Fehler' },
  ])
  assert.equal(decodeLogs(Buffer.from('a\nb\nc\n'), true, 2)[0].text, 'b')
  assert.throws(() => decodeLogs(encoded.subarray(0, -1), false, 10))
})
test('no startup estimate from a rotated status log or missing healthcheck', () => {
  const now = Date.now(),
    first = new Date(now - 3000).toISOString()
  const state = {
    Running: true,
    Status: 'running',
    StartedAt: first,
    Health: {
      Status: 'healthy',
      Log: [{ Start: first, End: new Date(now - 2000).toISOString(), ExitCode: 0 }],
    },
  }
  assert.equal(readyTime(state, now, false), now - 2000)
  state.Health.Log = Array(5).fill(state.Health.Log[0])
  assert.equal(readyTime(state, now, false), undefined)
  assert.equal(readyTime({ ...state, Health: undefined }, now, true), undefined)
})
test('safe runtime projection and action checks block self, stale names, busy jobs and AutoRemove', async () => {
  const c = {
    Id: 'a'.repeat(64),
    Names: ['/app'],
    Image: 'app',
    ImageID: '1',
    State: 'running',
    HostConfig: { NetworkMode: 'bridge' },
    Labels: { 'com.docker.swarm.service.name': 'app', secret: 'excluded' },
  }
  const row = runtime(c)
  assert.equal(row.control, false)
  assert.ok(!JSON.stringify(row).includes('excluded'))
  row.values.cpu = 50
  assert.equal(total([row, row]).values.cpu, 100)
  assert.deepEqual(allowedActions('paused'), ['unpause'])
  const base = {
    Id: c.Id,
    Name: '/app',
    Config: {},
    HostConfig: { AutoRemove: true },
    State: { Status: 'running' },
  } as Inspect
  let calls = 0
  const m = new Monitor({
    ...docker,
    inspect: async () => base,
    stop: async () => {
      calls++
    },
    list: async () => [c],
  })
  m.containers = [{ name: 'app', id: c.Id } as Container]
  m.offline = false
  await assert.rejects(m.control(c.Id, 'stop', 'test'))
  base.HostConfig.AutoRemove = false
  base.Name = '/changed'
  await assert.rejects(m.control(c.Id, 'stop', 'test'))
  base.Name = '/app'
  m.containers[0].self = true
  await assert.rejects(m.control(c.Id, 'stop', 'test'))
  m.containers[0].self = false
  const stop = m.control(c.Id, 'stop', 'test')
  await assert.rejects(m.control(c.Id, 'stop', 'test'))
  assert.throws(() => m.requestUpdates([{ id: c.Id, digest: 'x' }], 'test'))
  await stop
  assert.equal(calls, 1)
})
