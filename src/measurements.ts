import { tr, locale, language } from './language.ts'
import { metrics, type Metric, type Stat, type Series } from '../shared.ts'
export const number = (n: number, digits = 1) =>
  n.toLocaleString(locale, { maximumFractionDigits: digits })
export function bytes(n: number) {
  const i = Math.min(5, Math.floor(Math.log(Math.max(1, Math.abs(n))) / Math.log(1024)))
  return number(n / 1024 ** i, 2) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'][i]
}
export function format(k: Metric, v?: number) {
  if (v === undefined || !Number.isFinite(v)) return '–'
  const unit = metrics[k][1]
  return unit.startsWith('B')
    ? bytes(v) + unit.slice(1)
    : number(v, Math.abs(v) < 1 ? 3 : 2) + ' ' + unit
}
export function duration(ms: number) {
  if (ms < 60000) return number(Math.max(0, ms / 1000), 2) + ' s'
  const minutes = Math.floor(ms / 60000),
    hours = Math.floor(minutes / 60)
  return hours >= 24
    ? Math.floor(hours / 24) + ' ' + tr('T') + ' ' + (hours % 24) + ' ' + tr('Std.')
    : (hours ? hours + ' ' + tr('Std.') + ' ' : '') +
        (minutes % 60) +
        ' ' +
        (language === 'en' ? 'min' : 'Min.')
}
export const clock = (t: number) => new Date(t).toLocaleTimeString(locale)
export const timestamp = (t: number) => new Date(t).toLocaleString(locale)
export type Point = { t: number; v: number; stat: Stat }
export function points(s: Series | undefined, k: Metric): Point[] {
  return (
    s?.points.flatMap(({ t, values }) => {
      const stat = values[k]
      return stat ? [{ t, v: stat[0] / stat[1], stat }] : []
    }) ?? []
  )
}
export function summarize(p: Point[]) {
  const n = p.reduce((a, x) => a + x.stat[1], 0)
  return {
    n,
    mean: n ? p.reduce((a, x) => a + x.stat[0], 0) / n : undefined,
    total: n ? p.reduce((a, x) => a + x.stat[5], 0) : undefined,
    low: n ? Math.min(...p.map((x) => x.stat[2])) : undefined,
    peak: p.toSorted((a, b) => b.stat[3] - a.stat[3])[0]?.stat,
  }
}
function quantile(values: number[], fraction: number) {
  return values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * fraction)]
}
export function correlation(a: Point[], b: Point[]) {
  const second = new Map(b.map((p) => [p.t, p.v]))
  const pairs = a.filter((p) => second.has(p.t)).map((p) => [p.v, second.get(p.t)!])
  const n = pairs.length
  if (n < 10) return
  const mx = pairs.reduce((s, p) => s + p[0], 0) / n,
    my = pairs.reduce((s, p) => s + p[1], 0) / n
  let xy = 0,
    xx = 0,
    yy = 0
  for (const [x, y] of pairs) {
    xy += (x - mx) * (y - my)
    xx += (x - mx) ** 2
    yy += (y - my) ** 2
  }
  if (xx > 0 && yy > 0) return { n, r: Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy))) }
}
export function trend(p: Point[]) {
  const last = p.at(-1)
  if (!last || p.length < 20) return
  const span = last.t - p[0].t
  if (span < 30 * 60000) return
  const avg = p.reduce((s, x) => s + x.v, 0) / p.length
  const mid = p.reduce((s, x) => s + x.t, 0) / p.length
  const slope =
    p.reduce((s, x) => s + (x.v - avg) * (x.t - mid), 0) / p.reduce((s, x) => s + (x.t - mid) ** 2, 0)
  const variance = p.reduce((s, x) => s + (x.v - avg) ** 2, 0)
  const fit = variance
    ? 1 - p.reduce((s, x) => s + (x.v - avg - slope * (x.t - mid)) ** 2, 0) / variance
    : 1
  const horizon = Math.min(86400000, span / 4)
  return { span, slope, fit, horizon, projected: Math.max(0, avg + slope * (last.t + horizon - mid)) }
}
export function insight(series: Series) {
  const ram = points(series, 'ram'),
    cpu = points(series, 'cpu')
  const baseline = ram.map((p) => p.v)
  const growth = trend(ram)
  const enough = ram.length >= 20 && ram.at(-1)!.t - ram[0].t >= 1800000
  const leak =
    !!growth &&
    growth.span >= 3600000 - 2 * series.step &&
    growth.fit > 0.85 &&
    growth.slope * growth.span > Math.max(32 * 1024 ** 2, ram[0].v * 0.15) &&
    !series.starts.some((s) => s.start >= ram[0].t) &&
    !points(series, 'up').some((p) => p.v < 100) &&
    ram.every((p, i) => !i || p.t - ram[i - 1].t <= Math.max(120000, 3 * series.step))
  return {
    leak,
    growth,
    ramTarget: enough
      ? Math.max(quantile(baseline, 0.95) * 1.25, summarize(ram).peak![3] * 1.1)
      : undefined,
    cpuTarget:
      cpu.length >= 20 && enough
        ? Math.ceil(
            quantile(
              cpu.map((p) => p.v),
              0.95,
            ) * 1.25,
          ) / 100
        : undefined,
  }
}
export function outliers(data: Point[]) {
  if (data.length < 31) return []
  const baseline = data.map((x) => x.v)
  const median = quantile(baseline, 0.5)
  const spread =
    quantile(
      baseline.map((v) => Math.abs(v - median)),
      0.5,
    ) * 1.4826
  const cutoff = median + Math.max(4 * spread, Math.abs(median) * 0.25, 1e-6)
  return data.filter((p) => p.v > cutoff).toSorted((a, b) => b.v - a.v)
}
