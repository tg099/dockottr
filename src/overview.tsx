import { tr, locale, msg } from './language.ts'
import { useState } from 'react'
import { Otter } from './otter.tsx'
import {
  Activity,
  ScrollText,
  Boxes,
  ArrowUpCircle,
  Download,
  LoaderCircle,
  ListOrdered,
  Clock3,
  Layers3,
  ChevronRight,
  RefreshCw,
  Search,
  SlidersHorizontal,
  CheckCircle2,
  AlertCircle,
  Filter,
  Folder,
  PauseCircle,
  Pin,
  ArrowUpFromLine,
  PlayCircle,
  Timer,
  History,
  X,
  LockKeyhole,
  Zap,
} from 'lucide-react'
import { parallelUpdates, withFolders, type Container } from '../shared.ts'
import {
  useApp,
  formatTime,
  scheduleLabel,
  ruleLabel,
  ContainerMark,
  newRule,
  Form,
  Modal,
  folderRule,
} from './ui.tsx'

const statuses = {
  current: ['Aktuell', 'green', CheckCircle2],
  available: ['Update verfügbar', 'blue', ArrowUpCircle],
  pending: ['Ausstehend', 'neutral', Clock3],
  error: ['Prüffehler', 'red', AlertCircle],
  fixed: ['Fixiert', 'neutral', Pin],
} as const
const states = {
  running: 'Läuft',
  exited: 'Gestoppt',
  created: 'Erstellt',
  paused: 'Pausiert',
  restarting: 'Wird neu gestartet',
  dead: 'Inaktiv',
  removing: 'Wird entfernt',
} as const
function stateLabel(state: string) {
  return Object.hasOwn(states, state) ? tr(states[state as keyof typeof states]) : state
}
function Status({ c }: { c: Container }) {
  if (c.updatePhase) {
    const waiting = c.updatePhase === 'queued'
    return (
      <span className={'badge ' + (waiting ? 'neutral' : 'blue')}>
        {waiting ? <ListOrdered /> : <LoaderCircle className="spin" />}
        {
          { queued: tr('Vorgemerkt'), checking: tr('Prüfe Image'), installing: tr('Wird aktualisiert') }[
            c.updatePhase
          ]
        }
      </span>
    )
  }
  const [label, color, Icon] = statuses[c.status]
  return (
    <span title={msg(c.detail) || tr(label)} className={'badge ' + color}>
      <Icon />
      {tr(label)}
    </span>
  )
}
const filters = [
  ['all', 'Container', Layers3, ''],
  ['available', 'Updates', ArrowUpCircle, 'blue'],
  ['current', 'Aktuell', CheckCircle2, 'green'],
  ['error', 'Prüffehler', AlertCircle, 'red'],
] as const
const order = { available: 0, error: 1, pending: 2, current: 3, fixed: 4 }
export function Overview() {
  const { data, admin, run, fail, open } = useApp()
  const { containers: all, busy, folderView } = data
  const settings = withFolders(data.settings, folderView)
  const [filter, select] = useState<string>('all')
  const [search, find] = useState('')
  const [extra, setExtra] = useState('')
  const [sort, setSort] = useState('status')
  const [show, setShow] = useState(false)
  const folder = folderView.folders.find((f) => 'folder:' + f.id === extra)
  const targets = all.filter((c) => c.status === 'available' && !c.blocked && !c.updatePhase)
  const noUpdate = data.restarting || data.offline || !!data.store?.active
  const noCheck = data.checking || noUpdate
  const running = all.filter((c) => c.state === 'running').length
  const latest = Math.max(0, ...all.map((c) => c.time))
  const items = all.filter(
    (c) =>
      (filter === 'all' || filter === c.status) &&
      (c.name + ' ' + c.image).toLowerCase().includes(search.trim().toLowerCase()) &&
      (!extra ||
        folder?.members.includes(c.name) ||
        (extra === 'running'
          ? c.state === 'running'
          : extra === 'stopped'
            ? c.state !== 'running'
            : extra === 'auto'
              ? c.auto && !c.blocked
              : extra === 'blocked'
                ? !!c.blocked
                : extra === 'manual'
                  ? !c.minutes
                  : extra === 'fixed'
                    ? c.status === 'fixed'
                    : settings.rules
                        .find((r) => r.kind === 'group' && r.id === extra)
                        ?.members.includes(c.name))),
  )
  if (sort === 'status') items.sort((a, b) => order[a.status] - order[b.status])
  if (sort === 'time') items.sort((a, b) => b.time - a.time)
  return (
    <>
      <header className="page-title overview-title">
        <div>
          <h1>{tr('Updateübersicht')}</h1>
          <p role="status">
            {msg(busy) ||
              (!latest ? (
                tr('Noch keine Prüfung')
              ) : (
                <>
                  {tr('Letzte Prüfung ·')} {formatTime(latest)}
                </>
              ))}
          </p>
        </div>
        {admin && (
          <div className="overview-actions">
            <button
              className="secondary"
              disabled={noCheck}
              onClick={() => run('check', {}).catch(fail)}
            >
              <RefreshCw className={data.checking ? 'spin' : ''} />
              {data.checking ? tr('Prüfe …') : tr('Jetzt prüfen')}
            </button>
            <button
              className="primary"
              disabled={!targets.length || noUpdate}
              onClick={() => open({ kind: 'update-all', targets })}
            >
              <Download />
              {tr('Alle aktualisieren')}
              {targets.length > 0 && <span className="update-count">{targets.length}</span>}
            </button>
          </div>
        )}
      </header>
      <div className="metrics">
        {filters.map(([id, label, Icon, color]) => {
          const total = id === 'all'
          return (
            <button
              key={id}
              aria-pressed={filter === id}
              className={'metric panel ' + (total ? 'ocean' : '')}
              onClick={() => select(filter === id ? 'all' : id)}
            >
              <span className="metric-text">
                <span>{tr(label)}</span>
                <strong>{total ? all.length : all.filter((c) => c.status === id).length}</strong>
                {total && (
                  <small>
                    <i className="dot" />
                    {running} {tr('aktiv')}
                  </small>
                )}
              </span>
              {total ? (
                <>
                  <span className="bubbles" />
                  <Otter
                    mood={
                      data.installing
                        ? 'scooter'
                        : busy
                          ? 'checking'
                          : filter === 'error' && items.length
                            ? 'sad'
                            : 'idle'
                    }
                  />
                </>
              ) : (
                <span className={'metric-icon ' + color}>
                  <Icon />
                </span>
              )}
            </button>
          )
        })}
      </div>
      {folderView.error && (
        <p className="notice warning" role="alert">
          {msg(folderView.error)}{' '}
          {settings.folderError && tr('Updates ohne eigene Container- oder Gruppenregel pausieren.')}
        </p>
      )}
      <section className="panel inventory">
        <div className="toolbar">
          <h2>
            {tr('Container')} <span className="count">{items.length}</span>
          </h2>
          <div className="tools">
            <div className="search">
              <Search />
              <input
                placeholder={tr('Container suchen …')}
                aria-label={tr('Container suchen')}
                value={search}
                onChange={(e) => find(e.target.value)}
              />
              {search && (
                <button className="icon" aria-label={tr('Suche löschen')} onClick={() => find('')}>
                  <X />
                </button>
              )}
            </div>
            <button
              className={'secondary ' + (extra || show || sort !== 'status' ? 'chosen' : '')}
              aria-expanded={show}
              onClick={() => setShow(!show)}
              aria-label="Filter"
            >
              <Filter />
              <span>Filter</span>
            </button>
          </div>
        </div>
        {show && (
          <div className="filters">
            <label>
              {tr('Auswahl')}
              <select value={extra} onChange={(e) => setExtra(e.target.value)}>
                <option value="">{tr('Alle Container')}</option>
                <option value="running">{tr('Aktiv')}</option>
                <option value="stopped">{tr('Inaktiv')}</option>
                <option value="auto">{tr('Auto-Update')}</option>
                <option value="blocked">{tr('Updates gesperrt')}</option>
                <option value="manual">{tr('Nur manuell')}</option>
                <option value="fixed">{tr('Fixiertes Image')}</option>
                {!!folderView.folders.length && (
                  <optgroup label="Unraid · FolderView2">
                    {folderView.folders.map((f) => (
                      <option key={f.id} value={'folder:' + f.id}>
                        {f.name} ({f.members.length})
                      </option>
                    ))}
                  </optgroup>
                )}
                {extra.startsWith('folder:') && !folder && (
                  <option value={extra}>{tr('Ordner nicht verfügbar')}</option>
                )}
                {settings.rules
                  .filter((r) => r.kind === 'group')
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {tr('Gruppe ·')} {r.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {tr('Sortierung')}
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="status">{tr('Update-Status')}</option>
                <option value="name">Name</option>
                <option value="time">{tr('Letzte Prüfung')}</option>
              </select>
            </label>
            <button
              className="textbtn"
              onClick={() => {
                setExtra('')
                setSort('status')
                select('all')
                find('')
              }}
            >
              {tr('Zurücksetzen')}
            </button>
          </div>
        )}
        {folder && (
          <div className="folder-filter">
            <Folder />
            <strong className="grow">{folder.name}</strong>
            {admin && (
              <button
                className="textbtn"
                onClick={() => open({ kind: 'rule', rule: folderRule(data.settings, folder) })}
              >
                <SlidersHorizontal />
                {tr('Ordnerregel')}
              </button>
            )}
            <button
              className="icon"
              aria-label={tr('Ordnerfilter entfernen')}
              onClick={() => setExtra('')}
            >
              <X />
            </button>
          </div>
        )}
        <div className="row heading">
          <span>{tr('Name / Image')}</span>
          <span>{tr('Update-Status')}</span>
          <span>{tr('Prüfintervall')}</span>
          <span>{tr('Zuletzt geprüft')}</span>
          <span>{tr('Aktionen')}</span>
        </div>
        {items.map((c) => {
          const active = c.state === 'running'
          const source = settings.rules.find((r) => r.id === c.source)
          const detail = () => open({ kind: 'details', c })
          const install = admin && c.status === 'available' && !c.blocked
          return (
            <div key={c.id} className="row item">
              <button className="identity" onClick={detail}>
                <span className="symbol">
                  <ContainerMark container={c} />
                  <i className={'dot ' + (active ? '' : 'off')} title={stateLabel(c.state)} />
                </span>
                <span className="names">
                  <strong title={c.name}>{c.name}</strong>
                  <small title={c.image}>{c.image}</small>
                </span>
              </button>
              <button className="status" onClick={detail}>
                <Status c={c} />
              </button>
              <div className="interval" title={msg(c.blocked) || ruleLabel(source)}>
                <span>
                  {c.blocked ? (
                    <LockKeyhole aria-label={tr('Updates gesperrt')} />
                  ) : c.auto ? (
                    <Zap aria-label={tr('Auto-Update')} />
                  ) : (
                    <Clock3 />
                  )}
                  {scheduleLabel(c)}
                </span>
                <small>
                  {c.blocked
                    ? tr('Gesperrt ·') + ' '
                    : c.autoPaused
                      ? tr('Auto pausiert ·') + ' '
                      : c.auto
                        ? 'Auto · '
                        : ''}
                  {ruleLabel(source)}
                </small>
              </div>
              <span className="last" title={c.time ? new Date(c.time).toLocaleString(locale) : ''}>
                {formatTime(c.time)}
              </span>
              <div className="acts">
                {admin && (
                  <>
                    {install ? (
                      <button
                        className="icon update"
                        aria-label={tr('Aktualisieren ·') + ' ' + c.name}
                        title={tr('Aktualisieren')}
                        disabled={!!c.updatePhase || noUpdate}
                        onClick={() => open({ kind: 'update', c })}
                      >
                        <ArrowUpFromLine />
                      </button>
                    ) : (
                      <button
                        className="icon"
                        disabled={!!c.updatePhase || noCheck}
                        aria-label={tr('Prüfen ·') + ' ' + c.name}
                        title={tr('Jetzt prüfen')}
                        onClick={() => run('check', { id: c.id }).catch(fail)}
                      >
                        <RefreshCw />
                      </button>
                    )}
                    <button
                      className="icon"
                      title={tr('Individuelle Regel')}
                      aria-label={tr('Regel ·') + ' ' + c.name}
                      onClick={() =>
                        open({
                          kind: 'rule',
                          rule: source?.kind === 'container' ? source : newRule('container', c.name, c),
                        })
                      }
                    >
                      <SlidersHorizontal />
                    </button>
                  </>
                )}
                <button
                  className="icon more"
                  title="Details"
                  aria-label={'Details · ' + c.name}
                  onClick={detail}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
          )
        })}
        {!items.length && (
          <div className="empty">
            <Layers3 />
            <h3>{all.length ? tr('Keine Treffer') : tr('Keine Container')}</h3>
            {all.length > 0 && (
              <button
                className="textbtn"
                onClick={() => {
                  setExtra('')
                  select('all')
                  find('')
                }}
              >
                {tr('Alle Container anzeigen')}
              </button>
            )}
          </div>
        )}
      </section>
    </>
  )
}
export function Details({ c, update }: { c: Container; update: boolean }) {
  const { data, open, admin, run, fail } = useApp()
  const live = data.containers.find((row) => row.id === c.id)
  const current = live || c
  const source = withFolders(data.settings, data.folderView).rules.find((r) => r.id === current.source)
  const folder = data.folderView.folders.find((f) => f.members.includes(c.name))
  const running = c.state === 'running'
  const unavailable =
    !live || data.restarting || data.offline || !!data.store?.active || !!live.updatePhase
  const allowed = admin && !c.blocked && c.status === 'available'
  const next = current.nextCheck
  return (
    <Modal title={update ? tr('Update installieren') : tr('Containerdetails')}>
      <div className="summary">
        <ContainerMark container={live || c} />
        <div>
          <h3>{c.name}</h3>
          <small>{c.image}</small>
        </div>
      </div>
      <div className="inline">
        <Status c={live || c} />
        <span className="inline">
          {running ? <PlayCircle /> : <PauseCircle />}
          {stateLabel(c.state)}
        </span>
      </div>
      {c.detail && (
        <p
          className={
            c.status === 'error' || c.status === 'available' ? 'notice red companion' : 'notice'
          }
        >
          {(c.status === 'error' || c.status === 'available') && <Otter mood="sad" />}
          {msg(c.detail)}
        </p>
      )}
      {c.blocked && <p className="notice">{msg(c.blocked)}</p>}
      <dl>
        {!update && (
          <>
            {folder && (
              <>
                <dt>
                  <Folder />
                  {tr('Unraid-Ordner')}
                </dt>
                <dd>{folder.name}</dd>
              </>
            )}
            <dt>
              <Timer />
              {tr('Prüfintervall')}
            </dt>
            <dd>
              {scheduleLabel(current)} · {ruleLabel(source)}
            </dd>
            <dt>
              <History />
              {tr('Letzte Prüfung')}
            </dt>
            <dd>{current.time ? new Date(current.time).toLocaleString(locale) : tr('Ausstehend')}</dd>
            <dt>{tr('Nächste Prüfung')}</dt>
            <dd>
              {next == null
                ? tr('Manuell')
                : Date.now() >= next
                  ? tr('In Kürze')
                  : new Date(next).toLocaleString(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: current.start?.timeZone,
                    })}
              {current.start && <small>{current.start.timeZone}</small>}
            </dd>
            <dt>{tr('Auto-Update')}</dt>
            <dd>
              {!current.auto || current.blocked
                ? tr('Aus')
                : current.autoPaused
                  ? tr('Pausiert bis zum Start')
                  : tr('Aktiv')}
            </dd>
          </>
        )}
        {c.local && (
          <>
            <dt>{tr('Lokal')}</dt>
            <dd>
              <code title={c.local}>{c.local.slice(0, 21)}…</code>
            </dd>
          </>
        )}
        {c.digest && (
          <>
            <dt>Registry</dt>
            <dd>
              <code title={c.digest}>{c.digest.slice(0, 21)}…</code>
            </dd>
          </>
        )}
      </dl>
      {!update && (
        <div className="detail-links">
          <a className="secondary" href={'#containers?name=' + encodeURIComponent(c.name)}>
            <Boxes />
            Container
          </a>
          <a className="secondary" href={'#statistics?name=' + encodeURIComponent(c.name)}>
            <Activity />
            {tr('Statistik')}
          </a>
          {admin && (
            <a className="secondary" href={'#logs?name=' + encodeURIComponent(c.name)}>
              <ScrollText />
              Logs
            </a>
          )}
        </div>
      )}
      {update ? (
        <Form
          label={tr('Jetzt aktualisieren')}
          submit={() => run('update', { id: c.id, digest: c.digest })}
        >
          <p className="notice">
            {c.self
              ? tr(
                  'Während des Selbstupdates ist DockOttr kurz nicht erreichbar. Deine Sitzung bleibt erhalten.',
                )
              : running
                ? tr('Der Container wird kurz gestoppt und mit dem neuen Image gestartet.')
                : tr('Der Container bleibt nach dem Austausch gestoppt.')}{' '}
            {tr(
              'Stelle vorher sicher, dass deine Daten gesichert sind. Datenmigrationen lassen sich nicht automatisch zurücksetzen.',
            )}
          </p>
        </Form>
      ) : (
        <footer>
          {admin && (
            <button
              className="secondary"
              onClick={() =>
                open({
                  kind: 'rule',
                  rule: source?.kind === 'container' ? source : newRule('container', c.name, current),
                })
              }
            >
              {tr('Regel ändern')}
            </button>
          )}
          {allowed && (
            <button
              className="primary"
              disabled={unavailable}
              onClick={() => open({ kind: 'update', c })}
            >
              {tr('Aktualisieren')}
            </button>
          )}
          {admin && (
            <button
              className={allowed ? 'secondary' : 'primary'}
              disabled={unavailable || data.checking}
              onClick={() => {
                run('check', { id: c.id }).catch(fail)
                open(null)
              }}
            >
              {tr('Prüfen')}
            </button>
          )}
        </footer>
      )}
    </Modal>
  )
}

export function UpdateAll({ targets }: { targets: Container[] }) {
  const { run } = useApp()
  const stopped = targets.filter((c) => c.state !== 'running').length
  const ordered = targets.toSorted((a, b) => Number(!!a.self) - Number(!!b.self))
  return (
    <Modal title={tr('Alle aktualisieren?')}>
      <Form
        label={tr('Alle aktualisieren')}
        submit={() => run('update-all', { targets: ordered.map(({ id, digest }) => ({ id, digest })) })}
      >
        <p>
          {targets.length === 1
            ? tr('Ein Update ist freigegeben.')
            : targets.length + ' ' + tr('Updates sind freigegeben.')}{' '}
          {tr('Die Liste enthält auch ausgeblendete Container.')}
          {targets.length > 1 &&
            ' ' +
              tr('Bis zu') +
              ' ' +
              Math.min(targets.length, parallelUpdates) +
              ' ' +
              tr('Updates laufen gleichzeitig.')}
        </p>
        <ul className="batch-list">
          {ordered.map((c) => (
            <li key={c.id}>
              <ContainerMark container={c} />
              <span className="grow">
                <strong>{c.name}</strong>
                <small>
                  {c.self
                    ? tr('Selbstupdate zuletzt')
                    : c.state === 'running'
                      ? tr('Kurzer Neustart')
                      : tr('Bleibt gestoppt')}
                </small>
              </span>
            </li>
          ))}
        </ul>
        <p className="notice batch-notice">
          {stopped > 0 && (
            <span>
              {stopped === 1
                ? tr('Ein Container bleibt gestoppt.')
                : stopped + ' ' + tr('Container bleiben gestoppt.')}{' '}
            </span>
          )}
          {tr('Sichere wichtige Daten vorher.')}
          {stopped < targets.length && ' ' + tr('Laufende Dienste können kurz ausfallen.')}
          {targets.some((c) => c.self) &&
            ' ' + tr('Beim Selbstupdate ist DockOttr kurz nicht erreichbar.')}
        </p>
      </Form>
    </Modal>
  )
}
