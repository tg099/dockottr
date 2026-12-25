import { msg, tr, locale, language } from './language.ts'
import { useState, useMemo, useId } from 'react'
import {
  Activity,
  SlidersHorizontal,
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  LineChart,
  MemoryStick,
  Radio,
  Timer,
  Zap,
  Lightbulb,
  ChartNoAxesCombined,
  HardDrive,
  Microchip,
} from 'lucide-react'
import { metrics, type Metric, type Series, type Sample } from '../shared.ts'
import { useLive, usePoll, LiveStatus, Updated, param, link } from './live.tsx'
import {
  bytes,
  clock,
  correlation,
  duration,
  format,
  insight,
  number,
  outliers,
  points,
  summarize,
  timestamp,
  trend,
  type Point,
} from './measurements.ts'
const hour = 3600000,
  day = 24 * hour
const ranges = [
  ['5 Min.', 300000],
  ['1 Std.', hour],
  ['6 Std.', 6 * hour],
  ['24 Std.', day],
  ['7 Tage', 7 * day],
  ['30 Tage', 30 * day],
  ['1 Jahr', 365 * day],
  ['2 Jahre', 730 * day],
] as const
const keys = Object.keys(metrics) as Metric[]
const display = (n: string) =>
  n === '@total'
    ? tr('Alle Container')
    : n.replace('@disk/', tr('Laufwerk ·') + ' ').replace('@gpu/', 'GPU · ')
function options(item: string) {
  return keys.filter((k) =>
    item.startsWith('@disk/')
      ? k === 'latency'
      : item.startsWith('@gpu/')
        ? ['gpu', 'vram', 'temp'].includes(k)
        : item === '@total'
          ? !['gpu', 'vram', 'temp', 'up', 'healthy', 'latency'].includes(k)
          : k !== 'temp',
  )
}
function timeLabel(t: number, range: number) {
  const d = new Date(t)
  if (range <= hour) return clock(t)
  if (range <= day) return clock(t).slice(0, 5)
  return d.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    ...(range > 365 * day ? { year: '2-digit' } : {}),
  })
}
function Graph({
  series,
  metric,
  data,
  other,
  compare,
}: {
  series: Series
  metric: Metric
  data: Point[]
  other: Point[]
  compare: string
}) {
  const [cursor, seek] = useState<number>()
  const id = useId()
  const { from, until, step } = series,
    range = until - from
  const peak = Math.max(1, ...data.concat(other).map((p) => p.stat[3]))
  const max = metric === 'up' || metric === 'healthy' ? 100 : peak * 1.08
  const x = (t: number) => Math.max(0, (1000 * (t - from)) / range)
  const y = (v: number) => 200 - (200 * v) / max
  function line(a: Point[], area = false) {
    let out = ''
    for (const [i, p] of a.entries()) {
      const isolated = !i || p.t - a[i - 1].t > step * 1.5
      const end = !a[i + 1] || a[i + 1].t - p.t > step * 1.5
      out += (isolated ? 'M' : 'L') + x(p.t) + ',' + y(p.v)
      if (area && end) {
        let first = i
        while (first > 0 && a[first].t - a[first - 1].t <= step * 1.5) first--
        out += 'L' + x(p.t) + ',200L' + x(a[first].t) + ',200Z'
      } else if (isolated && end) out += 'l1,0'
    }
    return out
  }
  const time = cursor === undefined ? undefined : from + cursor * range
  const nearest =
    time === undefined ? undefined : data.find((p) => p.t <= time + step / 2 && p.t >= time - step / 2)
  const match = nearest && other.find((p) => p.t === nearest.t)
  const summary = summarize(data)
  return (
    <>
      <div className="graph-summary">
        <span>
          Ø <b>{format(metric, summary.mean)}</b>
        </span>
        <span>
          {tr('Min.')} <b>{format(metric, summary.low)}</b>
        </span>
        <span>
          {tr('Max.')} <b>{format(metric, summary.peak?.[3])}</b>
        </span>
        {compare && (
          <span className="compare-key">
            {display(compare)} · Ø {format(metric, summarize(other).mean)}
          </span>
        )}
      </div>
      <div className="graph">
        <div className="graph-axis">
          {[1, 0.75, 0.5, 0.25, 0].map((f) => (
            <small key={f}>{format(metric, max * f)}</small>
          ))}
        </div>
        <div
          className="plot"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            seek(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)))
          }}
          onPointerLeave={() => seek(undefined)}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            seek((e.clientX - box.left) / box.width)
          }}
          tabIndex={0}
          role="slider"
          aria-label={tr('Messzeitpunkt')}
          aria-valuemin={from}
          aria-valuemax={until}
          aria-valuenow={time ?? until}
          aria-valuetext={
            nearest ? timestamp(nearest.t) + ' · ' + format(metric, nearest.v) : tr('Keine Messung')
          }
          onKeyDown={(e) => {
            if (e.key === 'Escape') seek(undefined)
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              seek(
                Math.max(
                  0,
                  Math.min(1, (cursor ?? 1) + ((e.key === 'ArrowLeft' ? -1 : 1) * step) / range),
                ),
              )
            }
          }}
          onBlur={() => seek(undefined)}
        >
          <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="var(--accent)" stopOpacity=".24" />
                <stop offset="1" stopColor="var(--accent)" stopOpacity=".02" />
              </linearGradient>
            </defs>
            {[0, 50, 100, 150, 200].map((h) => (
              <line key={h} x1={0} y1={h} x2={1000} y2={h} stroke="var(--line)" strokeDasharray="4 4" />
            ))}
            <path d={line(data, true)} fill={'url(#' + id + ')'} />
            <path
              d={data.map((p) => 'M' + x(p.t) + ',' + y(p.stat[2]) + 'V' + y(p.stat[3])).join('')}
              stroke="var(--accent)"
              strokeOpacity=".36"
            />
            <path d={line(data)} fill="none" stroke="var(--accent)" strokeWidth="2.25" />
            <path d={line(other)} fill="none" stroke="var(--blue)" strokeWidth="2" />
            {time !== undefined && (
              <line x1={x(time)} x2={x(time)} y1={0} y2={200} stroke="var(--muted)" />
            )}
          </svg>
          <div className="time-axis">
            {[0, 0.25, 0.5, 0.75, 1].map((f) => (
              <small key={f}>{timeLabel(from + range * f, range)}</small>
            ))}
          </div>
          {time !== undefined && (
            <div
              className="graph-pop panel"
              style={{ left: cursor! > 0.5 ? 'auto' : '4%', right: cursor! > 0.5 ? '4%' : 'auto' }}
            >
              <small>{timestamp(nearest?.t ?? time)}</small>
              {nearest ? (
                <>
                  <strong>{format(metric, nearest.v)}</strong>
                  <small>
                    {tr('Spitze ·')} {format(metric, nearest.stat[3])}
                  </small>
                  {match && (
                    <small>
                      {display(compare)} · {format(metric, match.v)}
                    </small>
                  )}
                </>
              ) : (
                tr('Messlücke')
              )}
            </div>
          )}
        </div>
      </div>
      <small>
        {number(summary.n, 0)} {tr('Messungen · Raster')} {duration(step)}{' '}
        {tr('· Die senkrechten Linien zeigen Minimum und Maximum.')}
      </small>
    </>
  )
}
function Heatmap({ series, k }: { series: Series; k: Metric }) {
  const [selected, pick] = useState<number>()
  const cells = Array.from({ length: 168 }, () => ({ sum: 0, count: 0 }))
  for (const p of points(series, k)) {
    const d = new Date(p.t)
    const cell = cells[((d.getDay() + 6) % 7) * 24 + d.getHours()]
    cell.sum += p.stat[0]
    cell.count += p.stat[1]
  }
  const high = Math.max(0, ...cells.map((c) => c.sum / (c.count || 1)))
  const weekdays = [tr('Mo'), tr('Di'), tr('Mi'), tr('Do'), tr('Fr'), tr('Sa'), tr('So')]
  const label = (index: number) => {
    const c = cells[index]
    return (
      weekdays[Math.floor(index / 24)] +
      ' · ' +
      (index % 24) +
      (language === 'en' ? ':00 · ' : ' Uhr · ') +
      (c.count ? format(k, c.sum / c.count) : tr('Keine Messung'))
    )
  }
  return (
    <section className="panel monitor-panel">
      <h2>
        <CalendarDays />
        {tr('Auslastungs-Heatmap')}
      </h2>
      <p>
        {tr(metrics[k][0])} {tr('· Mittelwerte nach Wochentag und Ortszeit')}
      </p>
      <div className="heatmap">
        <span />
        {Array.from({ length: 24 }, (_, i) => (
          <small key={i}>{i % 3 === 0 ? i : ''}</small>
        ))}
        {cells.map((c, i) => (
          <div className="heat-entry" key={i}>
            {i % 24 === 0 && <small>{weekdays[i / 24]}</small>}
            <button
              title={label(i)}
              aria-label={label(i)}
              onClick={() => pick(i)}
              onPointerEnter={() => pick(i)}
              onFocus={() => pick(i)}
              style={{
                background: c.count
                  ? 'color-mix(in srgb,var(--accent) ' +
                    (15 + (85 * c.sum) / c.count / (high || 1)) +
                    '%, var(--soft))'
                  : 'var(--bg)',
              }}
            />
          </div>
        ))}
      </div>
      <small>
        {selected !== undefined
          ? label(selected)
          : tr('Intensivere Farben markieren höhere Werte. Leerflächen haben keine Daten.')}
      </small>
    </section>
  )
}
function Analysis({
  s,
  k,
  data,
  other,
  compare,
}: {
  s: Series
  k: Metric
  data: Point[]
  other: Point[]
  compare: string
}) {
  const stats = insight(s)
  const prediction = trend(data)
  const anomalies = outliers(data)
  const correlationKey = k === 'ram' ? 'cpu' : 'ram'
  const corr = correlation(data, compare ? other : points(s, correlationKey))
  const peaks = data.toSorted((a, b) => b.stat[3] - a.stat[3]).slice(0, 3)
  const sizes = points(s, 'size')
  const change = sizes.length > 1 ? sizes.at(-1)!.v - sizes[0].v : undefined
  const enough = stats.growth && stats.growth.span >= hour - 2 * s.step
  return (
    <div className="monitor-grid">
      <section className="panel monitor-panel">
        <h2>
          <Zap />
          {tr('Lastspitzen')}
        </h2>
        <p>
          {tr(metrics[k][0])} {tr('· Höchste Werte je Zeitabschnitt')}
        </p>
        {peaks.map((p) => (
          <div key={p.t} className="stat-line">
            <span>{timestamp(p.stat[4])}</span>
            <strong>{format(k, p.stat[3])}</strong>
          </div>
        ))}
        <h3>{tr('Anomalien')}</h3>
        <p>
          {data.length < 31
            ? tr('Mindestens 31 Zeitabschnitte erforderlich.')
            : anomalies.length
              ? anomalies.length +
                ' ' +
                tr('auffällige Mittelwerte. Stärkste Abweichung am') +
                ' ' +
                timestamp(anomalies[0].t) +
                ' ' +
                tr('mit') +
                ' ' +
                format(k, anomalies[0].v) +
                '.'
              : tr('Keine auffälligen Ausschläge im Zeitraum.')}
        </p>
      </section>
      <section className="panel monitor-panel">
        <h2>
          <ChartNoAxesCombined />
          {tr('Zusammenhang')}
        </h2>
        <p>
          {tr(metrics[k][0])} {tr('und')}{' '}
          {compare ? display(compare) + ' · ' + tr(metrics[k][0]) : tr(metrics[correlationKey][0])}
        </p>
        {corr ? (
          <>
            <div className="stat-line">
              <span>
                Pearson · {corr.n} {tr('Wertepaare')}
              </span>
              <strong>{number(corr.r, 3)}</strong>
            </div>
            <p>
              {Math.abs(corr.r) < 0.35
                ? tr('Geringer linearer Zusammenhang')
                : corr.r > 0
                  ? tr('Tendenziell gleichläufig')
                  : tr('Tendenziell gegenläufig')}
              {tr('. Eine Korrelation erklärt keine Ursache.')}
            </p>
          </>
        ) : (
          <p>{tr('Mindestens zehn gemeinsame Zeitpunkte mit schwankenden Werten erforderlich.')}</p>
        )}
        <h3>
          {tr('Prognose ·')} {tr(metrics[k][0])}
        </h3>
        <p>
          {prediction && !['up', 'healthy'].includes(k)
            ? prediction.fit >= 0.5
              ? 'In ' +
                duration(prediction.horizon) +
                ' ' +
                tr('etwa') +
                ' ' +
                format(k, prediction.projected) +
                ' ' +
                tr('bei gleichbleibendem Trend (R²') +
                ' ' +
                number(prediction.fit, 2) +
                ').'
              : tr('Kein verlässlicher linearer Trend.')
            : tr('Ab 20 Werten über mindestens 30 Minuten für Ressourcen verfügbar.')}
        </p>
      </section>
      {points(s, 'ram').length > 0 && (
        <section className="panel monitor-panel">
          <h2>
            <MemoryStick />
            {tr('Speicherentwicklung')}
          </h2>
          <div className="stat-line">
            <span>{tr('Änderung der Schreibschicht')}</span>
            <strong>{change === undefined ? '–' : (change > 0 ? '+' : '') + bytes(change)}</strong>
          </div>
          <p>
            {tr('Docker meldet die Größe alle 15 Minuten. Volumes und Bind-Mounts sind ausgenommen.')}
          </p>
          <h3>{tr('Memory-Leak-Erkennung')}</h3>
          <p>
            {stats.leak
              ? tr(
                  'Verdacht auf Speicherleck. Der aktive RAM steigt anhaltend. Prüfe Last, Cache und Neustarts.',
                )
              : enough
                ? tr('Kein anhaltender Anstieg nach den Prüfkriterien.')
                : tr('Für eine Auswertung mindestens eine Stunde beobachten.')}
          </p>
        </section>
      )}
      {points(s, 'cpu').length > 0 && (
        <section className="panel monitor-panel">
          <h2>
            <Lightbulb />
            {tr('Ressourcenempfehlung')}
          </h2>
          {stats.ramTarget !== undefined ? (
            <>
              <div className="stat-line">
                <span>{tr('RAM mit Reserve')}</span>
                <strong>{bytes(stats.ramTarget)}</strong>
              </div>
              <div className="stat-line">
                <span>{tr('CPU-Kerne mit Reserve')}</span>
                <strong>{stats.cpuTarget === undefined ? '–' : number(stats.cpuTarget, 2)}</strong>
              </div>
              <p>
                {tr(
                  'Richtwerte aus dem 95. Perzentil der Intervallmittel plus 25 %. RAM berücksichtigt zusätzlich die Spitze plus 10 %. Vor Änderungen typische Lastzyklen überprüfen.',
                )}
              </p>
            </>
          ) : (
            <p>
              {tr(
                'Wähle mindestens eine Stunde mit typischer Last. Die Schätzung braucht 20 Messintervalle über mindestens 30 Minuten.',
              )}
            </p>
          )}
        </section>
      )}
    </div>
  )
}
function Breakdown({ s, name, choose }: { s: Series; name: string; choose: (k: Metric) => void }) {
  const sets: [string, Metric[], string][] = [
    [
      tr('Arbeitsspeicher'),
      ['ram', 'memory', 'anon', 'cache', 'shared', 'swap'],
      tr(
        'Aktiver RAM ohne inaktiven Dateicache, soweit gemeldet. Die Teilwerte können sich überschneiden.',
      ),
    ],
    [
      tr('Netzwerkqualität'),
      ['rx', 'tx', 'packets', 'errors', 'drops'],
      tr(
        'Die Summen zählen beobachtete Bytes und Pakete. Fehler und Drops stammen von den Docker-Schnittstellen.',
      ),
    ],
    [
      tr('Festplatten-I/O'),
      ['read', 'write', 'size', 'latency'],
      tr(
        'Latenz aus gemeldeter Servicezeit je Vorgang. Laufwerkswerte findest du in der Quellenauswahl.',
      ),
    ],
    [
      tr('Grafikprozessor'),
      ['gpu', 'vram', 'temp'],
      tr('GPU-Exporter auf dem Host erforderlich. Die Temperatur gilt für das Gerät.'),
    ],
  ]
  const starts = s.starts.map((x) => x.ready - x.start)
  return (
    <div className="monitor-grid">
      {sets.map(([label, group, hint]) => {
        const visible = group.filter((k) => options(name).includes(k))
        if (!visible.length) return null
        return (
          <section className="panel monitor-panel" key={label}>
            <h2>{label}</h2>
            <small>{tr('Ø im Zeitraum · Summe bei Zählern')}</small>
            {visible.map((k) => {
              const stat = summarize(points(s, k)),
                unit = metrics[k][1]
              return (
                <button key={k} className="stat-line" onClick={() => choose(k)}>
                  <span>{tr(metrics[k][0])}</span>
                  <strong>
                    {format(k, stat.mean)}
                    {stat.total !== undefined && unit.endsWith('/s') && (
                      <small>Σ {unit === 'B/s' ? bytes(stat.total) : number(stat.total, 0)}</small>
                    )}
                  </strong>
                </button>
              )
            })}
            <p>{hint}</p>
          </section>
        )
      })}
      {!name.startsWith('@') && (
        <section className="panel monitor-panel">
          <h2>
            <Timer />
            {tr('Laufzeit und Starts')}
          </h2>
          {(['up', 'healthy'] as Metric[]).map((k) => (
            <button key={k} className="stat-line" onClick={() => choose(k)}>
              <span>{tr(metrics[k][0])}</span>
              <strong>{format(k, summarize(points(s, k)).mean)}</strong>
            </button>
          ))}
          <p>{tr('Anteil der beobachteten Zustände. Messlücken bleiben unbewertet.')}</p>
          {starts.length ? (
            <>
              <h3>
                {tr('Bis zum ersten gesunden Status · Ø')}{' '}
                {duration(starts.reduce((a, b) => a + b, 0) / starts.length)}
              </h3>
              {s.starts.slice(0, 5).map((x, i) => (
                <div key={x.start} className="stat-line">
                  <span>{timestamp(x.start)}</span>
                  <strong>{duration(starts[i])}</strong>
                </div>
              ))}
            </>
          ) : (
            <p>
              {tr(
                'Keine beobachtete Startdauer. Erforderlich ist ein Start mit bestandenem Docker-Healthcheck.',
              )}
            </p>
          )}
        </section>
      )}
    </div>
  )
}
function sourceOptions(items: Sample[]) {
  return items.map((r) => (
    <option key={r.name} value={r.name}>
      {display(r.name)}
    </option>
  ))
}
function useSeries(name: string, range: number, until: number, hourly = false) {
  const path =
    'series?name=' +
    encodeURIComponent(name) +
    '&range=' +
    range +
    (until ? '&until=' + until : '') +
    (hourly ? '&hourly=1' : '')
  return usePoll<Series>(
    name ? path : '',
    until ? 600000 : range <= hour ? 2000 : range <= day ? 15000 : 60000,
  )
}
export function Statistics() {
  const live = useLive(),
    all = live.data
  const [name, source] = useState(param() || '@total'),
    [range, period] = useState(300000),
    [until, end] = useState(0)
  const [metric, select] = useState<Metric>('cpu'),
    [compare, second] = useState('')
  const [tab, view] = useState('details')
  const [advanced, setAdvanced] = useState(false)
  const sources = [
    ...(all?.devices ?? []).filter((r) => r.name === '@total'),
    ...(all?.rows ?? []).toSorted((a, b) => a.name.localeCompare(b.name, locale)),
    ...(all?.devices ?? []).filter((r) => r.name !== '@total'),
  ]
  const active = sources.find((r) => r.name === name)
  const k = options(name).includes(metric) ? metric : options(name)[0]
  const series = useSeries(name, range, until),
    otherSeries = useSeries(compare, range, until)
  const heatRange = Math.min(30 * day, Math.max(7 * day, range))
  const heat = useSeries(tab === 'heat' ? name : '', heatRange, until, true)
  const s = series.data
  const data = useMemo(() => points(s, k), [s, k])
  const other = useMemo(() => points(otherSeries.data, k), [otherSeries.data, k])
  function switchMetric(key: Metric) {
    select(key)
    if (compare && !options(compare).includes(key)) second('')
  }
  function choose(key: Metric) {
    switchMetric(key)
    document.querySelector('.stats-controls')?.scrollIntoView({ block: 'start' })
  }
  function dateInput(time: number) {
    const d = new Date(time)
    return new Date(time - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  }
  const tiles = name.startsWith('@disk/')
    ? [['latency', HardDrive] as const]
    : name.startsWith('@gpu/')
      ? ([
          ['gpu', Microchip],
          ['vram', Database],
          ['temp', Activity],
        ] as const)
      : ([
          ['cpu', Cpu],
          ['ram', MemoryStick],
          ['rx', ArrowDown],
          ['tx', ArrowUp],
        ] as const)
  return (
    <>
      <header className="page-title">
        <div>
          <h1>{tr('Statistik')}</h1>
          <p>
            {display(name)}
            {name === '@total' ? ' ' + tr('· Summe der verfügbaren Messwerte') : ''}
          </p>
        </div>
        <Updated data={all} />
      </header>
      <LiveStatus live={live} />
      <div className={'stats-controls' + (advanced ? ' expanded' : '')}>
        <button
          className={'icon chart-options' + (advanced || compare || until ? ' chosen' : '')}
          onClick={() => setAdvanced(!advanced)}
          aria-expanded={advanced}
          aria-label={tr('Vergleich und Zeitpunkt')}
          title={tr('Vergleich und Zeitpunkt')}
        >
          <SlidersHorizontal />
        </button>
        <select
          value={name}
          aria-label={tr('Datenquelle')}
          onChange={(e) => {
            source(e.target.value)
            second('')
            select('cpu')
          }}
        >
          {!active && <option value={name}>{display(name)}</option>}
          {sourceOptions(sources)}
        </select>
        <select
          className="compare-source"
          value={compare}
          aria-label={tr('Vergleich')}
          onChange={(e) => second(e.target.value)}
        >
          <option value="">{tr('Vergleichen mit …')}</option>
          {sourceOptions(sources.filter((r) => r.name !== name && options(r.name).includes(k)))}
        </select>
        <div className="time-controls">
          <button
            className="icon"
            aria-label={tr('Früher')}
            disabled={(until || Date.now()) - 2 * range < Date.now() - 730 * day}
            onClick={() => end((until || Date.now()) - range)}
          >
            <ChevronLeft />
          </button>
          <select
            aria-label={tr('Zeitraum')}
            value={range}
            onChange={(e) => {
              period(+e.target.value)
              if (until && until - Number(e.target.value) < Date.now() - 730 * day) end(0)
            }}
          >
            {ranges.map(([label, v]) => (
              <option value={v} key={v}>
                {tr(label)}
              </option>
            ))}
          </select>
          <button
            className="icon"
            aria-label={tr('Später')}
            disabled={!until}
            onClick={() => end(until + range >= Date.now() - 2000 ? 0 : until + range)}
          >
            <ChevronRight />
          </button>
          <button className={'secondary ' + (!until ? 'chosen' : '')} onClick={() => end(0)}>
            <Radio />
            Live
          </button>
        </div>
      </div>
      <details className="date-jump">
        <summary>{until ? tr('Bis') + ' ' + timestamp(until) : tr('Zeitpunkt auswählen')}</summary>
        <label>
          {tr('Zeitraum bis')}
          <input
            type="datetime-local"
            value={dateInput(until || Date.now())}
            max={dateInput(Date.now())}
            min={dateInput(Date.now() - 730 * day + range)}
            onChange={(e) => {
              const t = Date.parse(e.target.value)
              if (t > 0 && t <= Date.now() && t - range >= Date.now() - 730 * day) end(t)
            }}
          />
        </label>
      </details>
      <div className="reading-grid panel">
        {tiles.map(([key, Icon]) => (
          <button
            className="reading"
            key={key}
            aria-pressed={key === k}
            onClick={() => switchMetric(key)}
          >
            <span>
              <Icon />
              {tr(metrics[key][0])}
            </span>
            <strong>{format(key, until ? summarize(points(s, key)).mean : active?.values[key])}</strong>
            <small>
              {until
                ? tr('Ø im Zeitraum')
                : key === 'ram' && active && 'limit' in active && typeof active.limit === 'number'
                  ? tr('von') + ' ' + bytes(active.limit)
                  : key === 'cpu'
                    ? tr('100 % je Kern')
                    : language === 'en'
                      ? 'Current'
                      : 'Aktuell'}
            </small>
          </button>
        ))}
      </div>
      {series.error && <p className="notice red">{msg(series.error)}</p>}
      {otherSeries.error && <p className="notice red">{msg(otherSeries.error)}</p>}
      <section className="monitor-panel panel graph-panel">
        <div className="graph-top">
          <div>
            <h2>
              <LineChart />
              {tr('Verlauf')}
            </h2>
            {s && (
              <small>
                {timestamp(s.from)} – {timestamp(s.until)}
              </small>
            )}
          </div>
          <select
            aria-label={tr('Messwert')}
            value={k}
            onChange={(e) => switchMetric(e.target.value as Metric)}
          >
            {options(name).map((key) => (
              <option key={key} value={key}>
                {tr(metrics[key][0])}
              </option>
            ))}
          </select>
        </div>
        {s && data.length ? (
          <Graph series={s} metric={k} data={data} other={other} compare={compare} />
        ) : (
          <p className="monitor-empty">
            {s
              ? tr('Für diesen Messwert liegen im Zeitraum keine Daten vor.')
              : tr('Messwerte werden geladen …')}
          </p>
        )}
      </section>
      <div className="segments stats-tabs">
        {Object.entries({
          details: tr('Messwerte'),
          analysis: tr('Analyse'),
          heat: 'Heatmap',
          hardware: 'Hardware',
        }).map(([v, label]) => (
          <button key={v} aria-pressed={tab === v} onClick={() => view(v)}>
            {label}
          </button>
        ))}
      </div>
      {s && tab === 'details' && <Breakdown s={s} name={name} choose={choose} />}
      {s && tab === 'analysis' && <Analysis s={s} k={k} data={data} other={other} compare={compare} />}
      {tab === 'heat' && (
        <>
          {heat.data ? (
            <Heatmap series={heat.data} k={k} />
          ) : (
            <p>{msg(heat.error) || tr('Lade Heatmap …')}</p>
          )}
          <p className="monitor-note">
            {heatRange / day} {tr('Tage bis zum gewählten Endzeitpunkt.')}
          </p>
        </>
      )}
      {tab === 'hardware' && (
        <div className="monitor-grid">
          {(['disk', 'gpu'] as const).map((type) => {
            const list = all?.devices.filter((d) => d.name.startsWith('@' + type + '/')) ?? []
            return (
              <section className="panel monitor-panel" key={type}>
                <h2>
                  {type === 'disk' ? (
                    <>
                      <HardDrive />
                      {tr('I/O-Latenz am Host')}
                    </>
                  ) : (
                    <>
                      <Microchip />
                      {tr('GPU am Host')}
                    </>
                  )}
                </h2>
                {list.map((r) => (
                  <a key={r.name} href={link('statistics', r.name)} className="stat-line">
                    <span>{display(r.name)}</span>
                    <strong>
                      {type === 'disk'
                        ? format('latency', r.values.latency)
                        : format('gpu', r.values.gpu) + ' · ' + format('vram', r.values.vram)}
                    </strong>
                  </a>
                ))}
                <p>
                  {type === 'disk'
                    ? tr(
                        'Mittlere Zeit pro Lese- und Schreibvorgang aus /proc/diskstats. Ohne abgeschlossene Vorgänge bleibt der Wert leer.',
                      )
                    : list.length
                      ? tr('Gerät auswählen, um Verlauf und Temperatur zu sehen.')
                      : tr(
                          'Kein GPU-Export vorhanden. Den mitgelieferten Exporter auf dem Host einrichten und das Verzeichnis unter /run/dockottr einbinden.',
                        )}
                </p>
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}
