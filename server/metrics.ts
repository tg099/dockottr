import type { Metric, Values, Sample } from '../shared.ts'
type Counter = Record<string, number>
type DeviceCounter = { op: string; value: number }
export type Stats = {
  read?: string
  cpu_stats?: { cpu_usage?: { total_usage?: number } }
  memory_stats?: { usage?: number; limit?: number; stats?: Counter }
  networks?: Record<string, Counter>
  blkio_stats?: Record<string, DeviceCounter[] | null>
}
export type Reading = {
  t: number
  cpu?: number
  rx?: number
  tx?: number
  read?: number
  write?: number
  drops?: number
  errors?: number
  packets?: number
  nanos?: number
  operations?: number
}
function sum(values: (number | undefined)[]) {
  if (!values.length || values.some((v) => !Number.isFinite(v))) return undefined
  return (values as number[]).reduce((a, b) => a + b, 0)
}
export function counters(s: Stats, t: number): Reading {
  const net = (...keys: string[]) =>
    sum(Object.values(s.networks ?? {}).flatMap((n) => keys.map((k) => n[k])))
  const io = (key: string, op?: string) => {
    const entries = s.blkio_stats?.[key]
    if (!Array.isArray(entries)) return
    const values = entries.filter((e) =>
      op ? e.op.toLowerCase() === op : ['read', 'write'].includes(e.op.toLowerCase()),
    )
    return values.length ? sum(values.map((e) => e.value)) : entries.length ? 0 : undefined
  }
  return {
    t: Date.parse(s.read ?? '') > 0 ? Date.parse(s.read!) : t,
    cpu: s.cpu_stats?.cpu_usage?.total_usage,
    rx: net('rx_bytes'),
    tx: net('tx_bytes'),
    drops: net('rx_dropped', 'tx_dropped'),
    errors: net('rx_errors', 'tx_errors'),
    packets: net('rx_packets', 'tx_packets'),
    read: io('io_service_bytes_recursive', 'read'),
    write: io('io_service_bytes_recursive', 'write'),
    nanos: io('io_service_time_recursive'),
    operations: io('io_serviced_recursive'),
  }
}
export function delta(now?: number, prev?: number) {
  return now !== undefined && prev !== undefined && now >= prev ? now - prev : undefined
}
export function measure(s: Stats, current: Reading, prev?: Reading) {
  const values: Values = {},
    totals: Values = {}
  const m = s.memory_stats,
    stats = m?.stats ?? {}
  const put = (key: Metric, n?: number) => {
    if (n !== undefined && Number.isFinite(n) && n >= 0) values[key] = n
  }
  if (m?.usage !== undefined) {
    const inactive = stats.total_inactive_file ?? stats.inactive_file
    put('memory', m.usage)
    put('ram', m.usage - (inactive !== undefined && inactive < m.usage ? inactive : 0))
    put('cache', stats.total_cache ?? stats.file ?? stats.cache)
    put('anon', stats.total_rss ?? stats.anon ?? stats.rss)
    put('shared', stats.total_shmem ?? stats.shmem)
    put('swap', stats.total_swap ?? stats.swap)
  }
  if (prev && current.t > prev.t) {
    const seconds = (current.t - prev.t) / 1000
    const cpu = delta(current.cpu, prev.cpu)
    // Cumulative CPU time in ns. One fully occupied core is 100%.
    if (cpu !== undefined) put('cpu', cpu / 1e7 / seconds)
    for (const k of ['rx', 'tx', 'read', 'write', 'drops', 'errors', 'packets'] as const) {
      const diff = delta(current[k], prev[k])
      if (diff !== undefined) {
        totals[k] = diff
        put(k, diff / seconds)
      }
    }
    const ns = delta(current.nanos, prev.nanos),
      count = delta(current.operations, prev.operations)
    if (ns !== undefined && count) put('latency', ns / 1e6 / count)
  }
  return { values, totals }
}

type Disk = { reads: number; writes: number; readMs: number; writeMs: number }
export function diskStats(text: string, previous: Map<string, Disk>) {
  const devices: Sample[] = []
  const disks = new Map<string, Disk>()
  for (const line of text.trim().split('\n')) {
    const parts = line.trim().split(/\s+/)
    const name = parts[2]
    if (!/^(sd[a-z]+|hd[a-z]+|vd[a-z]+|xvd[a-z]+|nvme\d+n\d+|mmcblk\d+|md\d+|dm-\d+)$/.test(name))
      continue
    const d = { reads: +parts[3], writes: +parts[7], readMs: +parts[6], writeMs: +parts[10] }
    if (!Object.values(d).every(Number.isFinite)) continue
    disks.set(name, d)
    const p = previous.get(name)
    const values: Values = {}
    if (
      p &&
      d.reads >= p.reads &&
      d.writes >= p.writes &&
      d.readMs >= p.readMs &&
      d.writeMs >= p.writeMs
    ) {
      const count = d.reads + d.writes - p.reads - p.writes
      if (count) values.latency = (d.readMs + d.writeMs - p.readMs - p.writeMs) / count
    }
    devices.push({ name: '@disk/' + name, values })
  }
  return { devices, disks }
}
