import { tr, locale, language, msg } from './language.ts'
import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  ChevronDown,
  SlidersHorizontal,
  Play,
  Square,
  RotateCw,
  Pause,
  ScrollText,
  ArrowDown,
  ArrowUp,
  Search,
  Network,
  Boxes,
  Radio,
  CircleAlert,
} from 'lucide-react'
import {
  allowedActions,
  operations,
  metrics,
  type Metric,
  type Operation,
  type Runtime,
  type LogLine,
} from '../shared.ts'
import { useApp, ContainerMark } from './ui.tsx'
import { link, param, useLive, usePoll, Updated, LiveStatus } from './live.tsx'
import { clock, duration, format, timestamp } from './measurements.ts'
const signals = {
  running: 'Läuft',
  paused: 'Pausiert',
  exited: 'Gestoppt',
  restarting: 'Neustart',
  dead: 'Inaktiv',
  created: 'Erstellt',
  removing: 'Entfernung',
  healthy: 'Gesund',
  unhealthy: 'Gestört',
  starting: 'Startet',
} as const
function signal(state: string) {
  return Object.hasOwn(signals, state) ? tr(signals[state as keyof typeof signals]) : state
}
function Health({ row }: { row: Runtime }) {
  const state = row.state === 'running' && row.health ? row.health : row.state
  const bad = ['unhealthy', 'restarting', 'dead'].includes(state) || (state === 'exited' && row.exit)
  const color = bad ? 'red' : state === 'healthy' || state === 'running' ? 'green' : 'neutral'
  return <span className={'badge ' + color}>{signal(state)}</span>
}

function healthDetail(row: Runtime) {
  if (row.error) return msg(row.error)
  if (row.oom) return tr('RAM erschöpft')
  if (row.state === 'exited') return 'Exit ' + (row.exit ?? '–')
  if (row.state === 'running' && !row.health) return tr('Ohne Healthcheck')
  return row.restarts !== undefined
    ? row.restarts +
        ' ' +
        (row.restarts === 1 ? (language === 'en' ? 'restart' : 'Neustart') : tr('Neustarts'))
    : ''
}
const actionIcons = { start: Play, stop: Square, pause: Pause, unpause: Play, restart: RotateCw }
function Control({ row }: { row: Runtime }) {
  const { data, admin, open, run } = useApp()
  const c = data.containers.find((c) => c.id === row.id)
  const disabled = !c || data.offline || !!data.busy
  const confirm = (action: Operation) =>
    open({
      kind: 'confirm',
      title: tr(operations[action]) + '?',
      label: tr(operations[action]),
      description:
        action === 'start' || action === 'unpause'
          ? tr('Container „{}“ wird ausgeführt.', row.name)
          : tr('Container „{}“ ist während der Unterbrechung nicht erreichbar.', row.name),
      submit: () => run('control', { id: row.id, action }, row.name + ' · ' + tr(operations[action])),
    })
  return (
    <div className="runtime-actions">
      <a className="secondary" href={link('statistics', row.name)}>
        <Activity />
        {tr('Statistik')}
      </a>
      {admin && (
        <a className="secondary" href={link('logs', row.name)}>
          <ScrollText />
          {tr('Live-Logs')}
        </a>
      )}
      {admin &&
        row.control &&
        allowedActions(row.state).map((a) => {
          const Icon = actionIcons[a]
          return (
            <button key={a} className={'secondary ' + a} disabled={disabled} onClick={() => confirm(a)}>
              <Icon />
              {tr(operations[a])}
            </button>
          )
        })}
    </div>
  )
}
const ranks: Metric[] = [
  'cpu',
  'ram',
  'rx',
  'tx',
  'read',
  'write',
  'size',
  'gpu',
  'vram',
  'errors',
  'drops',
]
export function Containers() {
  const { data } = useApp()
  const live = useLive(),
    all = live.data?.rows ?? []
  const [query, filter] = useState(param()),
    [sort, rank] = useState<Metric | 'name'>('name')
  const [scope, setScope] = useState('')
  const [expanded, expand] = useState('')
  const [filtering, setFiltering] = useState(false)
  const lookup = new Map(data.containers.map((c) => [c.id, c]))
  const bad = (r: Runtime) =>
    (r.state === 'running' && r.health === 'unhealthy') ||
    r.state === 'restarting' ||
    r.state === 'dead' ||
    (r.state === 'exited' && (!!r.exit || r.oom))
  const rows = all.filter(
    (r) =>
      (r.name + ' ' + lookup.get(r.id)?.image).toLowerCase().includes(query.trim().toLowerCase()) &&
      (!scope ||
        (scope === 'bad'
          ? bad(r)
          : scope === 'running'
            ? r.state === 'running'
            : scope === 'off'
              ? r.state !== 'running'
              : data.folderView.folders
                  .find((f) => 'folder:' + f.id === scope)
                  ?.members.includes(r.name))),
  )
  const value = (r: Runtime) => (sort === 'name' ? 0 : (r.values[sort] ?? -1))
  rows.sort((a, b) => value(b) - value(a) || a.name.localeCompare(b.name, locale))
  const primary = sort === 'name' ? 'cpu' : sort
  const secondary = primary === 'ram' ? 'cpu' : 'ram'
  const max = Math.max(1, ...rows.map((r) => r.values[primary] ?? 0))
  return (
    <>
      <header className="page-title">
        <div>
          <h1>{tr('Container')}</h1>
          <p>
            {all.filter((r) => r.state === 'running').length} {tr('von')} {all.length} {tr('aktiv ·')}{' '}
            {all.filter(bad).length} {tr('gestört')}
          </p>
        </div>
        <Updated data={live.data} />
      </header>
      <LiveStatus live={live} />
      <section className="panel runtimes">
        <div className={'observability-tools' + (filtering ? ' filtering' : '')}>
          <div className="search grow">
            <Search />
            <input
              value={query}
              type="search"
              aria-label={tr('Container suchen')}
              placeholder={tr('Container suchen …')}
              onChange={(e) => filter(e.target.value)}
            />
          </div>
          <button
            className={
              'secondary runtime-filter ' + (scope || sort !== 'name' || filtering ? 'chosen' : '')
            }
            aria-expanded={filtering}
            onClick={() => setFiltering(!filtering)}
          >
            <SlidersHorizontal />
            Filter
          </button>
          <select
            value={scope}
            aria-label={tr('Status und Ordner')}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="">{tr('Alle Container')}</option>
            <option value="running">{tr('Aktiv')}</option>
            <option value="off">{tr('Inaktiv')}</option>
            <option value="bad">{tr('Gestört')}</option>
            {data.folderView.folders.map((f) => (
              <option key={f.id} value={'folder:' + f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <select
            aria-label={tr('Ressourcen-Ranking')}
            value={sort}
            onChange={(e) => rank(e.target.value as typeof sort)}
          >
            <option value="name">{tr('Name · A bis Z')}</option>
            {ranks.map((k) => (
              <option key={k} value={k}>
                Top · {tr(metrics[k][0])}
              </option>
            ))}
          </select>
        </div>
        <div className="runtime-row runtime-title">
          <span>{tr('Name / Laufzeit')}</span>
          <span>Status</span>
          <span>{tr(metrics[primary][0])}</span>
          <span>{tr(metrics[secondary][0])}</span>
          <span>{tr('Netzwerk')}</span>
        </div>
        {rows.map((r, i) => {
          const c = lookup.get(r.id)
          const selected = expanded === r.id
          const uptime =
            r.state === 'running' && r.started
              ? tr('Seit') + ' ' + duration((live.data?.time || Date.now()) - r.started)
              : signal(r.state)
          return (
            <div key={r.id} className="runtime-entry">
              <button
                type="button"
                className="runtime-row"
                aria-expanded={selected}
                onClick={() => expand(selected ? '' : r.id)}
              >
                <span className="runtime-identity">
                  {sort !== 'name' && <small>{i + 1}</small>}
                  <ContainerMark container={c ?? { image: r.name }} />
                  <span className="grow">
                    <strong title={r.name}>{r.name}</strong>
                    <small title={r.started ? timestamp(r.started) : ''}>{uptime}</small>
                  </span>
                </span>
                <Health row={r} />
                <span className="rank-value">
                  <small>{tr(metrics[primary][0])}</small>
                  {format(primary, r.values[primary])}
                  <span className="rank-bar">
                    <i style={{ width: (100 * (r.values[primary] ?? 0)) / max + '%' }} />
                  </span>
                </span>
                <span className="rank-value">
                  <small>{tr(metrics[secondary][0])}</small>
                  {format(secondary, r.values[secondary])}
                </span>
                <span className="net-rates">
                  <small>
                    <ArrowDown />
                    {format('rx', r.values.rx)}
                  </small>
                  <small>
                    <ArrowUp />
                    {format('tx', r.values.tx)}
                  </small>
                </span>
                <ChevronDown className="runtime-chevron" />
              </button>
              {selected && (
                <div className="runtime-details">
                  <strong>{c?.image || r.name}</strong>
                  <p>{[uptime, healthDetail(r)].filter(Boolean).join(' · ')}</p>
                  <div className="net-rates">
                    <small>
                      <ArrowDown />
                      {format('rx', r.values.rx)}
                    </small>
                    <small>
                      <ArrowUp />
                      {format('tx', r.values.tx)}
                    </small>
                  </div>
                  <Control row={r} />
                </div>
              )}
            </div>
          )
        })}
        {!rows.length && <p className="monitor-empty">{tr('Keine passenden Container.')}</p>}
      </section>
      <p className="monitor-note">
        {tr(
          '100 % CPU entsprechen einem Kern. Der Balken zeigt den Anteil am höchsten Wert der Auswahl. Die Laufzeit beginnt beim letzten Start.',
        )}
      </p>
    </>
  )
}
export function Networks() {
  const live = useLive(3000)
  const { data } = useApp()
  const [ports, show] = useState(param('view') === 'ports'),
    [query, filter] = useState('')
  const matches = (s: string) => s.toLowerCase().includes(query.toLowerCase().trim())
  const rows = live.data?.rows ?? []
  const published = rows
    .flatMap((r) => r.ports.map((p) => ({ p, r })))
    .sort((a, b) => (a.p.PublicPort ?? Infinity) - (b.p.PublicPort ?? Infinity))
  const names = new Set([
    ...(live.data?.networks.map((n) => n.name) ?? []),
    ...rows.flatMap((r) => (r.addresses.length ? r.addresses.map((n) => n.name) : [r.mode])),
  ])
  const nets = [...names]
    .map((name) => {
      const net = live.data?.networks.find((n) => n.name === name)
      const members = rows
        .filter(
          (r) => r.addresses.some((a) => a.name === name) || (!r.addresses.length && r.mode === name),
        )
        .map((r) => ({ r, ip: r.addresses.find((a) => a.name === name) }))
      return { name, net, members }
    })
    .filter(
      (n) =>
        matches(n.name + ' ' + (n.net?.subnets.join(' ') ?? '')) ||
        n.members.some((m) => matches(m.r.name + ' ' + m.ip?.ip + ' ' + m.ip?.v6)),
    )
  const bindingCount = published.filter((x) => x.p.PublicPort).length
  const filtered = published.filter(({ p, r }) =>
    matches([r.name, p.IP, p.PublicPort, p.PrivatePort, p.Type].join(' ')),
  )
  return (
    <>
      <header className="page-title">
        <div>
          <h1>{tr('Netzwerke')}</h1>
          <p>
            {names.size} {names.size === 1 ? tr('Netz oder Modus') : tr('Netze und Modi')} ·{' '}
            {bindingCount} {bindingCount === 1 ? tr('Portbindung') : tr('Portbindungen')}
          </p>
        </div>
        <Updated data={live.data} />
      </header>
      <LiveStatus live={live} />
      <div className="observability-tools network-tools">
        <div className="segments">
          <button aria-pressed={!ports} onClick={() => show(false)}>
            <Network />
            {tr('Netzwerke')}
          </button>
          <button aria-pressed={ports} onClick={() => show(true)}>
            <Radio />
            Ports
          </button>
        </div>
        <div className="search">
          <Search />
          <input
            type="search"
            aria-label={tr('Netze und Ports durchsuchen')}
            placeholder={tr('Name, IP oder Port …')}
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </div>
      </div>
      {ports ? (
        <section className="panel">
          <div className="port-row runtime-title">
            <span>Container</span>
            <span>{tr('Host-IP')}</span>
            <span>{tr('Host-Port')}</span>
            <span>{tr('Container-Port')}</span>
          </div>
          {filtered.map(({ p, r }, i) => (
            <div className="port-row" key={i}>
              <a href={link('containers', r.name)}>
                <Boxes />
                {r.name}
              </a>
              <code>{p.IP || '–'}</code>
              <span>{p.PublicPort ?? tr('Intern')}</span>
              <strong>
                {p.PrivatePort}/{p.Type}
              </strong>
            </div>
          ))}
          {!filtered.length && <p className="monitor-empty">{tr('Keine passenden Ports gemeldet.')}</p>}
        </section>
      ) : (
        <div className="network-grid">
          {nets.map(({ name, members, net }) => (
            <section key={name} className="panel monitor-panel">
              <h2>
                <Network />
                {name}
                <span className="count">{members.length}</span>
              </h2>
              <p>
                {[net?.driver, ...(net?.subnets ?? []), net?.internal ? tr('Intern') : '']
                  .filter(Boolean)
                  .join(' · ') || tr('Netzwerkmodus')}
              </p>
              {members.map(({ r, ip }) => (
                <a className="network-member" key={r.name} href={link('containers', r.name)}>
                  <ContainerMark
                    container={data.containers.find((c) => c.id === r.id) ?? { image: r.name }}
                  />
                  <strong className="grow">{r.name}</strong>
                  <span>
                    {ip?.ip || '–'}
                    {ip?.v6 && <small>{ip.v6}</small>}
                  </span>
                </a>
              ))}
              {!members.length && <small>{tr('Keine Container verbunden')}</small>}
            </section>
          ))}
          {!nets.length && <p>{tr('Keine passenden Netzwerke.')}</p>}
        </div>
      )}
      <p className="monitor-note">
        {tr(
          'Docker meldet veröffentlichte und interne Ports. Dienste im Host-Netz können weitere Ports verwenden.',
        )}
      </p>
    </>
  )
}
export function Logs() {
  const { data } = useApp()
  const [selection, select] = useState(param())
  const name = selection || data.containers[0]?.name || ''
  const [tail, setTail] = useState(200),
    [pause, hold] = useState(false),
    [follow, scroll] = useState(true)
  const [search, query] = useState(''),
    [stream, setStream] = useState('')
  const id = data.containers.find((c) => c.name === name)?.id
  const path = id ? 'logs/' + id + '?tail=' + tail : ''
  const [frozen, freeze] = useState<LogLine[]>([])
  const poll = usePoll<{ lines: LogLine[] }>(pause ? '' : path, 1000)
  const lines = (pause ? frozen : (poll.data?.lines ?? [])).filter(
    (l) => (!stream || stream === l.stream) && l.text.toLowerCase().includes(search.toLowerCase()),
  )
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (follow && ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [poll.data, follow, stream, search])
  return (
    <>
      <header className="page-title">
        <div>
          <h1>{tr('Live-Logs')}</h1>
          <p>
            {lines.length} {lines.length === 1 ? tr('Zeile ·') : tr('Zeilen ·')}{' '}
            {pause ? tr('Angehalten') : tr('Aktualisierung jede Sekunde')}
          </p>
        </div>
        <button
          className="secondary"
          disabled={!pause && !poll.data}
          onClick={() => {
            freeze(poll.data?.lines ?? [])
            hold(!pause)
          }}
        >
          {pause ? (
            <>
              <Play />
              {tr('Fortsetzen')}
            </>
          ) : (
            <>
              <Pause />
              {tr('Anhalten')}
            </>
          )}
        </button>
      </header>
      <section className="panel">
        <div className="observability-tools log-tools">
          <select
            aria-label={tr('Log-Container')}
            value={name}
            onChange={(e) => {
              select(e.target.value)
              hold(false)
              setStream('')
            }}
          >
            {!id && name && (
              <option value={name}>
                {name} {tr('· Nicht verfügbar')}
              </option>
            )}
            {data.containers.map((c) => (
              <option value={c.name} key={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="search grow">
            <Search />
            <input
              type="search"
              placeholder={tr('Suche …')}
              aria-label={tr('Logs durchsuchen')}
              value={search}
              onChange={(e) => query(e.target.value)}
            />
          </div>
          <select aria-label={tr('Ausgabe')} value={stream} onChange={(e) => setStream(e.target.value)}>
            <option value="">{tr('Alle Ausgaben')}</option>
            <option>stdout</option>
            <option>stderr</option>
            <option>tty</option>
          </select>
          <select
            aria-label={tr('Zeilen')}
            value={tail}
            onChange={(e) => {
              setTail(+e.target.value)
              hold(false)
            }}
          >
            {[20, 50, 200, 500, 1000].map((n) => (
              <option value={n} key={n}>
                {n} {language === 'en' ? 'lines' : 'Zeilen'}
              </option>
            ))}
          </select>
        </div>
        {poll.error && (
          <div className="notice red">
            <CircleAlert />
            {msg(poll.error)}
          </div>
        )}
        <div className="log-lines" ref={ref} tabIndex={0} aria-label={tr('Docker-Logausgabe')}>
          {lines.map(({ stream, text }, i) => {
            const t = Date.parse(text.split(' ')[0])
            return (
              <div className={stream} key={i}>
                <span title={Number.isFinite(t) ? timestamp(t) : ''}>
                  {Number.isFinite(t) ? clock(t) + '.' + String(t % 1000).padStart(3, '0') : '–'}{' '}
                  {stream}
                </span>
                {Number.isFinite(t) ? text.slice(text.indexOf(' ') + 1) : text}
              </div>
            )
          })}
          {!lines.length &&
            !poll.error &&
            (!id
              ? tr('Container nicht verfügbar')
              : poll.data || pause
                ? tr('Keine passenden Zeilen.')
                : tr('Lade Logs …'))}
        </div>
        <div className="log-bottom">
          <small>{tr('Nur für Administratoren · Keine Archivierung')}</small>
          <label className="inline">
            <input type="checkbox" checked={follow} onChange={(e) => scroll(e.target.checked)} />
            {tr('Automatisch scrollen')}
          </label>
        </div>
      </section>
    </>
  )
}
