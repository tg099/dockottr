import { useEffect, useRef, useState } from 'react'
import {
  Activity,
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
const signals: Record<string, string> = {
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
}
function Health({ row }: { row: Runtime }) {
  const state = row.state === 'running' && row.health ? row.health : row.state
  const bad = ['unhealthy', 'restarting', 'dead'].includes(state) || (state === 'exited' && row.exit)
  return (
    <div>
      <span
        className={
          'badge ' + (bad ? 'red' : state === 'healthy' || state === 'running' ? 'green' : 'neutral')
        }
      >
        {signals[state] || state}
      </span>
      <small>
        {row.error ||
          (row.state === 'running' && !row.health
            ? 'Ohne Healthcheck'
            : row.oom
              ? 'RAM erschöpft'
              : row.state === 'exited'
                ? 'Exit ' + (row.exit ?? '–')
                : row.restarts !== undefined
                  ? row.restarts + ' Neustarts'
                  : '')}
      </small>
    </div>
  )
}
const actionIcons = { start: Play, stop: Square, pause: Pause, unpause: Play, restart: RotateCw }
function Control({ row }: { row: Runtime }) {
  const { data, admin, open, run } = useApp()
  const c = data.containers.find((c) => c.id === row.id)
  const disabled = !c || data.offline || !!data.busy
  const confirm = (action: Operation) =>
    open({
      kind: 'confirm',
      title: operations[action] + '?',
      label: operations[action],
      description:
        'Container „' +
        row.name +
        '“' +
        (action === 'start' || action === 'unpause'
          ? ' wird ausgeführt.'
          : ' ist während der Unterbrechung nicht erreichbar.'),
      submit: () => run('control', { id: row.id, action }, row.name + ' · ' + operations[action]),
    })
  return (
    <div className="runtime-actions">
      <a
        className="icon"
        title="Statistik"
        aria-label={'Statistik · ' + row.name}
        href={link('statistics', row.name)}
      >
        <Activity />
      </a>
      {admin && (
        <a
          className="icon"
          title="Live-Logs"
          aria-label={'Live-Logs · ' + row.name}
          href={link('logs', row.name)}
        >
          <ScrollText />
        </a>
      )}
      {admin &&
        row.control &&
        allowedActions(row.state).map((a) => {
          const Icon = actionIcons[a]
          return (
            <button
              key={a}
              className="icon"
              title={operations[a]}
              aria-label={operations[a] + ' · ' + row.name}
              disabled={disabled}
              onClick={() => confirm(a)}
            >
              <Icon />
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
  rows.sort((a, b) => value(b) - value(a) || a.name.localeCompare(b.name, 'de'))
  const primary = sort === 'name' ? 'cpu' : sort
  const secondary = primary === 'ram' ? 'cpu' : 'ram'
  const max = Math.max(1, ...rows.map((r) => r.values[primary] ?? 0))
  return (
    <>
      <header className="page-title">
        <div>
          <h1>Container</h1>
          <p>
            {all.filter((r) => r.state === 'running').length} von {all.length} aktiv ·{' '}
            {all.filter(bad).length} gestört
          </p>
        </div>
        <Updated data={live.data} />
      </header>
      <LiveStatus live={live} />
      <section className="panel runtimes">
        <div className="observability-tools">
          <div className="search grow">
            <Search />
            <input
              value={query}
              type="search"
              aria-label="Container suchen"
              placeholder="Container suchen …"
              onChange={(e) => filter(e.target.value)}
            />
          </div>
          <select
            value={scope}
            aria-label="Status und Ordner"
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="">Alle Container</option>
            <option value="running">Aktiv</option>
            <option value="off">Inaktiv</option>
            <option value="bad">Gestört</option>
            {data.folderView.folders.map((f) => (
              <option key={f.id} value={'folder:' + f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Ressourcen-Ranking"
            value={sort}
            onChange={(e) => rank(e.target.value as typeof sort)}
          >
            <option value="name">Name · A bis Z</option>
            {ranks.map((k) => (
              <option key={k} value={k}>
                Top · {metrics[k][0]}
              </option>
            ))}
          </select>
        </div>
        <div className="runtime-row runtime-title">
          <span>Name / Laufzeit</span>
          <span>Status</span>
          <span>{metrics[primary][0]}</span>
          <span>{metrics[secondary][0]}</span>
          <span>Netzwerk</span>
          <span>Aktionen</span>
        </div>
        {rows.map((r, i) => {
          const c = lookup.get(r.id)
          return (
            <div className="runtime-row" key={r.id}>
              <a className="runtime-identity" href={link('statistics', r.name)}>
                {sort !== 'name' && <small>{i + 1}</small>}
                <ContainerMark container={c ?? { image: r.name }} />
                <span className="grow">
                  <strong title={r.name}>{r.name}</strong>
                  <small title={r.started ? timestamp(r.started) : ''}>
                    {r.state === 'running' && r.started
                      ? 'Seit ' + duration((live.data?.time || Date.now()) - r.started)
                      : signals[r.state]}
                  </small>
                </span>
              </a>
              <Health row={r} />
              <div className="rank-value">
                <small>{metrics[primary][0]}</small>
                {format(primary, r.values[primary])}
                <div>
                  <i style={{ width: (100 * (r.values[primary] ?? 0)) / max + '%' }} />
                </div>
              </div>
              <div className="rank-value">
                <small>{metrics[secondary][0]}</small>
                {format(secondary, r.values[secondary])}
              </div>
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
          )
        })}
        {!rows.length && <p className="monitor-empty">Keine passenden Container.</p>}
      </section>
      <p className="monitor-note">
        100 % CPU entsprechen einem Kern. Der Balken zeigt den Anteil am höchsten Wert der Auswahl. Die
        Laufzeit beginnt beim letzten Start.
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
  const filtered = published.filter(({ p, r }) =>
    matches([r.name, p.IP, p.PublicPort, p.PrivatePort, p.Type].join(' ')),
  )
  return (
    <>
      <header className="page-title">
        <div>
          <h1>Netzwerke</h1>
          <p>
            {names.size} {names.size === 1 ? 'Netz oder Modus' : 'Netze und Modi'} ·{' '}
            {published.filter((x) => x.p.PublicPort).length} Portbindungen
          </p>
        </div>
        <Updated data={live.data} />
      </header>
      <LiveStatus live={live} />
      <div className="observability-tools network-tools">
        <div className="segments">
          <button aria-pressed={!ports} onClick={() => show(false)}>
            <Network />
            Netzwerke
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
            aria-label="Netze und Ports durchsuchen"
            placeholder="Name, IP oder Port …"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </div>
      </div>
      {ports ? (
        <section className="panel">
          <div className="port-row runtime-title">
            <span>Container</span>
            <span>Host-IP</span>
            <span>Host-Port</span>
            <span>Container-Port</span>
          </div>
          {filtered.map(({ p, r }, i) => (
            <div className="port-row" key={i}>
              <a href={link('containers', r.name)}>
                <Boxes />
                {r.name}
              </a>
              <code>{p.IP || '–'}</code>
              <span>{p.PublicPort ?? 'Intern'}</span>
              <strong>
                {p.PrivatePort}/{p.Type}
              </strong>
            </div>
          ))}
          {!filtered.length && <p className="monitor-empty">Keine passenden Ports gemeldet.</p>}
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
                {[net?.driver, ...(net?.subnets ?? []), net?.internal ? 'Intern' : '']
                  .filter(Boolean)
                  .join(' · ') || 'Netzwerkmodus'}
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
              {!members.length && <small>Keine Container verbunden</small>}
            </section>
          ))}
          {!nets.length && <p>Keine passenden Netzwerke.</p>}
        </div>
      )}
      <p className="monitor-note">
        Docker meldet veröffentlichte und interne Ports. Dienste im Host-Netz können weitere Ports
        verwenden.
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
          <h1>Live-Logs</h1>
          <p>
            {lines.length} Zeilen · {pause ? 'Angehalten' : 'Aktualisierung jede Sekunde'}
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
              Fortsetzen
            </>
          ) : (
            <>
              <Pause />
              Anhalten
            </>
          )}
        </button>
      </header>
      <section className="panel">
        <div className="observability-tools log-tools">
          <select
            aria-label="Log-Container"
            value={name}
            onChange={(e) => {
              select(e.target.value)
              hold(false)
              setStream('')
            }}
          >
            {!id && name && <option value={name}>{name} · Nicht verfügbar</option>}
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
              placeholder="Suche …"
              aria-label="Logs durchsuchen"
              value={search}
              onChange={(e) => query(e.target.value)}
            />
          </div>
          <select aria-label="Ausgabe" value={stream} onChange={(e) => setStream(e.target.value)}>
            <option value="">Alle Ausgaben</option>
            <option>stdout</option>
            <option>stderr</option>
            <option>tty</option>
          </select>
          <select
            aria-label="Zeilen"
            value={tail}
            onChange={(e) => {
              setTail(+e.target.value)
              hold(false)
            }}
          >
            {[20, 50, 200, 500, 1000].map((n) => (
              <option value={n} key={n}>
                {n} Zeilen
              </option>
            ))}
          </select>
        </div>
        {poll.error && (
          <div className="notice red">
            <CircleAlert />
            {poll.error}
          </div>
        )}
        <div className="log-lines" ref={ref} tabIndex={0} aria-label="Docker-Logausgabe">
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
              ? 'Container nicht verfügbar'
              : poll.data || pause
                ? 'Keine passenden Zeilen.'
                : 'Lade Logs …')}
        </div>
        <div className="log-bottom">
          <small>Nur für Administratoren · Keine Archivierung</small>
          <label className="inline">
            <input type="checkbox" checked={follow} onChange={(e) => scroll(e.target.checked)} />
            Automatisch scrollen
          </label>
        </div>
      </section>
    </>
  )
}
