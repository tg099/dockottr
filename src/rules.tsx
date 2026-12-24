import { useState } from 'react'
import {
  Plus,
  Timer,
  X,
  TextSearch,
  Layers3,
  Box,
  ChevronUp,
  ChevronDown,
  Trash2,
  Pencil,
  Info,
  Search,
  Zap,
  LockKeyhole,
  CirclePlay,
  Folder,
  Folders,
} from 'lucide-react'
import {
  applies,
  autoEnabled,
  resolve,
  restriction,
  withFolders,
  type Policy,
  type Rule,
  type Settings,
} from '../shared.ts'
import {
  useApp,
  interval,
  scheduleLabel,
  Modal,
  Form,
  newRule,
  folderRule,
  ContainerMark,
} from './ui.tsx'

const kinds = [
  ['container', 'Container', Box],
  ['group', 'Gruppe', Layers3],
  ['folder', 'Ordner', Folders],
  ['match', 'Namensregel', TextSearch],
] as const
function replace(settings: Settings, rule: Rule, remove = false) {
  const exists = settings.rules.some((r) => r.id === rule.id)
  return {
    ...settings,
    rules: remove
      ? settings.rules.filter((r) => r.id !== rule.id)
      : exists
        ? settings.rules.map((r) => (r.id === rule.id ? rule : r))
        : [...settings.rules, rule],
  }
}
function useSave() {
  const { run, data } = useApp()
  return (settings: Settings) =>
    run('settings', { ...settings, previous: JSON.stringify(data.settings) }, 'Prüfregeln gespeichert.')
}
function UpdateMode({ policy }: { policy: Policy & Pick<Rule, 'updates'> }) {
  if (policy.updates === 'blocked')
    return (
      <span className="badge neutral">
        <LockKeyhole />
        Updates gesperrt
      </span>
    )
  if (!policy.minutes) return null
  if (!policy.auto) return <span className="badge neutral">Nur prüfen</span>
  return (
    <span className="badge blue">
      <Zap />
      {policy.updates === 'running' ? 'Auto nur im Betrieb' : 'Auto-Updates'}
    </span>
  )
}
function Members({ names }: { names: string[] }) {
  const { data } = useApp()
  const containers = new Map(data.containers.map((c) => [c.name, c]))
  if (!names.length) return <p>Keine passenden Container.</p>
  return (
    <ul className="folder-members">
      {names.map((name) => (
        <li key={name}>
          <ContainerMark container={containers.get(name)} />
          <span>{name}</span>
        </li>
      ))}
    </ul>
  )
}
function FolderRules() {
  const { data, open } = useApp()
  const save = useSave()
  const {
    settings,
    containers,
    folderView: { folders, error },
  } = data
  const rules = settings.rules.filter((r) => r.kind === 'folder')
  if (!folders.length && !rules.length && !error) return null
  const missing = rules.filter((r) => !folders.some((f) => f.id === r.folderId))
  const rows = [
    ...folders.map((folder) => ({ folder, rule: rules.find((r) => r.folderId === folder.id) })),
    ...missing.map((rule) => ({ rule, folder: undefined })),
  ]
  return (
    <section className="panel rulelist folder-list">
      <header className="toolbar">
        <div>
          <h2>
            <Folders />
            Unraid-Ordner <span className="count">{folders.length}</span>
          </h2>
          <small>FolderView2 bestimmt die Zuordnung. Änderungen übernimmt DockOttr automatisch.</small>
        </div>
      </header>
      {error && (
        <p className="placeholder" role="alert">
          {error} {rules.length > 0 && 'Updates ohne eigene Container- oder Gruppenregel pausieren.'}
        </p>
      )}
      {rows.map(({ folder, rule }) => {
        const name = folder?.name ?? rule!.name
        const active = rule ? containers.filter((c) => c.source === rule.id).length : 0
        return (
          <div className="listrow" key={folder?.id ?? rule!.id}>
            <Folder className="folder-icon" />
            <div className="grow">
              <h3>{name}</h3>
              {folder ? (
                <>
                  <details>
                    <summary>
                      {folder.members.length} Container{rule && ' · Regel für ' + active + ' aktiv'}
                    </summary>
                    <Members names={folder.members} />
                  </details>
                  {rule && <small>{scheduleLabel(rule)}</small>}
                </>
              ) : (
                <small>{error ? 'Zuordnung unbekannt' : 'Ordner entfernt · Regel inaktiv'}</small>
              )}
            </div>
            {folder && rule && <UpdateMode policy={rule} />}
            <div className="acts">
              {folder &&
                (rule ? (
                  <button
                    className="icon"
                    title="Bearbeiten"
                    aria-label={'Ordnerregel bearbeiten · ' + name}
                    onClick={() => open({ kind: 'rule', rule: { ...rule, name } })}
                  >
                    <Pencil />
                  </button>
                ) : (
                  <button
                    className="textbtn"
                    aria-label={'Ordnerregel anlegen · ' + name}
                    onClick={() =>
                      open({
                        kind: 'rule',
                        rule: folderRule(settings, folder),
                      })
                    }
                  >
                    <Plus />
                    Regel
                  </button>
                ))}
              {rule && (
                <button
                  className="icon"
                  title="Löschen"
                  aria-label={'Ordnerregel entfernen · ' + name}
                  onClick={() =>
                    open({
                      kind: 'confirm',
                      title: 'Ordnerregel entfernen?',
                      description:
                        'Die Regel für „' +
                        name +
                        '“ wird entfernt. Der Ordner in Unraid bleibt erhalten.',
                      submit: () => save(replace(settings, rule, true)),
                    })
                  }
                >
                  <Trash2 />
                </button>
              )}
            </div>
          </div>
        )
      })}
    </section>
  )
}
export function Rules() {
  const { data, open, fail } = useApp()
  const save = useSave()
  const { settings, containers } = data
  function move(r: Rule, other: Rule) {
    const rules = settings.rules.slice()
    const i = rules.indexOf(r),
      j = rules.indexOf(other)
    rules[i] = other
    rules[j] = r
    save({ ...settings, rules }).catch(fail)
  }
  return (
    <>
      <header className="page-title">
        <div>
          <h1>Prüfregeln</h1>
          <p>Wähle Prüfzeiten und automatische Updates für deine Container.</p>
        </div>
        <button
          className="primary"
          onClick={() => open({ kind: 'rule', rule: newRule('group', '', settings.defaults) })}
        >
          <Plus />
          Neue Regel
        </button>
      </header>
      <div className="panel listrow default-rule">
        <span className="metric-icon green">
          <Timer />
        </span>
        <div className="grow">
          <h3>Standardintervall</h3>
          <p>{scheduleLabel(settings.defaults)} · Für Container ohne passende Regel</p>
        </div>
        <UpdateMode policy={settings.defaults} />
        <button
          className="icon"
          aria-label="Standardintervall ändern"
          onClick={() => open({ kind: 'rule', rule: 'default' })}
        >
          <Pencil />
        </button>
      </div>
      <label className="panel listrow switch running">
        <span className="metric-icon blue">
          <CirclePlay />
        </span>
        <span className="grow">
          Auto-Updates nur für laufende Container
          <small>
            Gestoppte Container kannst du weiterhin manuell aktualisieren. Sie bleiben dabei gestoppt.
          </small>
        </span>
        <input
          type="checkbox"
          checked={settings.runningOnly}
          onChange={(e) => {
            const runningOnly = e.target.checked
            save({ ...settings, runningOnly }).catch(fail)
          }}
        />
      </label>
      <p className="help">
        <Info />
        Vorrang haben einzelne Container, danach Gruppen
        {data.folderView.folders.length > 0 && ', Unraid-Ordner'} und zuletzt Namensregeln. Innerhalb
        einer Kategorie gilt der erste Treffer.
      </p>
      {kinds.map(([kind, title, Icon]) => {
        if (kind === 'folder') return <FolderRules key={kind} />
        const list = settings.rules.filter((r) => r.kind === kind)
        return (
          <section className="panel rulelist" key={kind}>
            <header className="toolbar">
              <h2>
                <Icon />
                {kind === 'group' ? 'Gruppen' : kind === 'match' ? 'Namensregeln' : 'Einzelne Container'}
              </h2>
              <button
                className="textbtn"
                onClick={() => open({ kind: 'rule', rule: newRule(kind, '', settings.defaults) })}
              >
                <Plus />
                {title}
              </button>
            </header>
            {!list.length && (
              <p className="placeholder">
                {kind === 'group'
                  ? 'Fasse mehrere Container für ein gemeinsames Intervall zusammen.'
                  : kind === 'match'
                    ? 'Automatisch zuordnen, wenn der Name z. B. „nextcloud“ enthält.'
                    : 'Überschreibe den Zeitplan für einen bestimmten Container.'}
              </p>
            )}
            {list.map((r, i) => (
              <div className="listrow" key={r.id}>
                {kind === 'container' && (
                  <ContainerMark container={containers.find((c) => c.name === r.name)} />
                )}
                <div className="grow">
                  <h3>{kind === 'match' ? 'Enthält „' + r.name + '“' : r.name}</h3>
                  <p>
                    {scheduleLabel(r)} · {containers.filter((c) => c.source === r.id).length} von{' '}
                    {containers.filter((c) => applies(r, c.name)).length} Treffern aktiv
                  </p>
                </div>
                <UpdateMode policy={r} />
                <div className="acts">
                  {kind !== 'container' && list.length > 1 && (
                    <>
                      <button
                        className="icon"
                        title="Nach oben"
                        disabled={!i}
                        onClick={() => move(r, list[i - 1])}
                      >
                        <ChevronUp />
                      </button>
                      <button
                        className="icon"
                        title="Nach unten"
                        disabled={i === list.length - 1}
                        onClick={() => move(r, list[i + 1])}
                      >
                        <ChevronDown />
                      </button>
                    </>
                  )}
                  <button
                    className="icon"
                    title="Bearbeiten"
                    onClick={() => open({ kind: 'rule', rule: r })}
                  >
                    <Pencil />
                  </button>
                  <button
                    className="icon"
                    title="Löschen"
                    onClick={() =>
                      open({
                        kind: 'confirm',
                        title: 'Regel entfernen?',
                        description:
                          '„' +
                          r.name +
                          '“ wird entfernt. Danach gilt die nächste passende Regel oder das Standardintervall.',
                        submit: () => save(replace(settings, r, true)),
                      })
                    }
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
            ))}
          </section>
        )
      })}
    </>
  )
}
function firstStart(time: string) {
  const day = new Date()
  if (time < day.toTimeString().slice(0, 5)) day.setDate(day.getDate() + 1)
  const date = new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()))
    .toISOString()
    .slice(0, 10)
  return { time, date, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }
}
function Schedule({ policy, onChange }: { policy: Policy; onChange: (p: Partial<Policy>) => void }) {
  const { minutes: value, start } = policy
  const presets = [15, 30, 60, 180, 360, 720, 1440, 10080, 0]
  const [custom, setCustom] = useState(!presets.includes(value))
  return (
    <>
      <label>
        Prüfintervall
        <select
          value={custom ? -1 : value}
          onChange={(e) => {
            const n = Number(e.target.value)
            setCustom(n === -1)
            if (!n) onChange({ minutes: 0, auto: false, start: undefined })
            else {
              const minutes = n === -1 ? value || 60 : n
              onChange({
                minutes,
                start: start && value > 1440 && minutes <= 1440 ? firstStart(start.time) : start,
              })
            }
          }}
        >
          {presets.map((m) => (
            <option key={m} value={m}>
              {interval(m)}
            </option>
          ))}
          <option value={-1}>Benutzerdefiniert</option>
        </select>
      </label>
      {custom && (
        <label>
          Minuten (5 bis 43.200)
          <input
            required
            type="number"
            min={5}
            max={43200}
            step="1"
            value={value || ''}
            onChange={(e) => onChange({ minutes: Number(e.target.value) })}
          />
        </label>
      )}
      {(value > 0 || custom) && (
        <div className="schedule-time">
          <label>
            Uhrzeit (optional)
            <input
              type="time"
              step={60}
              value={start?.time ?? ''}
              onChange={(e) => {
                const time = e.target.value.slice(0, 5)
                onChange({
                  start: !time
                    ? undefined
                    : start && value > 1440
                      ? { ...start, time }
                      : firstStart(time),
                })
              }}
            />
          </label>
          {start && (
            <button
              type="button"
              className="icon"
              aria-label="Uhrzeit entfernen"
              title="Uhrzeit entfernen"
              onClick={() => onChange({ start: undefined })}
            >
              <X />
            </button>
          )}
          {start && value > 1440 && (
            <label>
              Startdatum
              <input
                type="date"
                required
                value={start.date}
                onChange={(e) => onChange({ start: { ...start, date: e.target.value } })}
              />
            </label>
          )}
          <small>
            {start
              ? `${scheduleLabel(policy)} Uhr · ${start.timeZone}. Manuelle Prüfungen verschieben den Zeitplan nicht.`
              : 'Ohne Uhrzeit beginnt das Intervall nach jeder Prüfung neu.'}
          </small>
        </div>
      )}
    </>
  )
}
export function RuleEditor({ rule }: { rule: Rule | 'default' }) {
  const { data } = useApp()
  const saveCurrent = useSave()
  const [save] = useState(() => saveCurrent)
  const [settings] = useState(data.settings)
  const isDefault = rule === 'default'
  const existing = !isDefault && settings.rules.some((r) => r.id === rule.id)
  const [r, setRule] = useState<Rule>(() =>
    isDefault ? { ...newRule('group'), ...settings.defaults } : rule,
  )
  const patch = (p: Partial<Rule>) => setRule({ ...r, ...p })
  const [query, search] = useState('')
  const all = Array.from(new Set([...data.containers.map((c) => c.name), ...r.members]))
  const byName = new Map(data.containers.map((c) => [c.name, c]))
  const candidate = { ...r, name: r.name.trim(), members: r.kind === 'group' ? r.members : [] }
  const updated = isDefault
    ? { ...settings, defaults: { minutes: r.minutes, auto: r.auto, start: r.start } }
    : replace(settings, candidate)
  const preview = withFolders(updated, data.folderView)
  const active = data.containers.filter(
    (c) => resolve(preview, c.name).source === (isDefault ? '' : r.id),
  )
  const folders = data.folderView.folders.filter(
    (f) => !settings.rules.some((row) => row.id !== r.id && row.folderId === f.id),
  )
  const folder = folders.find((f) => f.id === r.folderId)
  const auto = active.filter(
    (c) =>
      !c.technicalBlock &&
      c.status !== 'fixed' &&
      autoEnabled(preview, c) &&
      !restriction(preview, c.name, c.state, true),
  )
  const title = isDefault ? 'Standardintervall' : existing ? 'Regel bearbeiten' : 'Neue Regel'
  return (
    <Modal title={title}>
      <Form submit={() => save(updated)}>
        {!isDefault && (
          <>
            {!existing && (
              <div className={'segments' + (folders.length ? ' four' : '')}>
                {kinds
                  .filter(([k]) => k !== 'folder' || folders.length)
                  .map(([k, n]) => (
                    <button
                      type="button"
                      aria-pressed={k === r.kind}
                      key={k}
                      onClick={() => patch({ kind: k, name: '', members: [], folderId: undefined })}
                    >
                      {n}
                    </button>
                  ))}
              </div>
            )}
            {r.kind === 'folder' ? (
              <>
                <label>
                  Unraid-Ordner
                  <select
                    required
                    disabled={existing}
                    value={r.folderId || ''}
                    onChange={(e) => {
                      const selected = folders.find((f) => f.id === e.target.value)
                      patch({ folderId: selected?.id, name: selected?.name || '' })
                    }}
                  >
                    <option value="">Auswählen …</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.members.length})
                      </option>
                    ))}
                  </select>
                </label>
                <small>
                  Die Regel gilt auch für Container, die später in diesen Ordner kommen. Einzelne
                  Container und Gruppen haben Vorrang.
                </small>
              </>
            ) : r.kind === 'container' ? (
              <label>
                Container
                <select
                  required
                  disabled={existing}
                  value={r.name}
                  onChange={(e) => patch({ name: e.target.value })}
                >
                  <option value="">Auswählen …</option>
                  {Array.from(new Set([...all, ...(r.name ? [r.name] : [])])).map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            ) : (
              <label>
                {r.kind === 'group' ? 'Gruppenname' : 'Containername enthält'}
                <input
                  value={r.name}
                  placeholder={r.kind === 'group' ? 'z. B. Medienserver' : 'z. B. nextcloud'}
                  maxLength={100}
                  onChange={(e) => patch({ name: e.target.value })}
                  required
                />
              </label>
            )}
            {r.kind === 'group' && (
              <div className="picker">
                <div className="search">
                  <Search />
                  <input
                    aria-label="Container filtern"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    placeholder={'Container auswählen (' + r.members.length + ')'}
                  />
                </div>
                <div>
                  {all
                    .filter((name) => name.toLowerCase().includes(query.toLowerCase()))
                    .map((name) => (
                      <label key={name}>
                        <input
                          type="checkbox"
                          checked={r.members.includes(name)}
                          onChange={(e) =>
                            patch({
                              members: e.target.checked
                                ? [...r.members, name]
                                : r.members.filter((m) => m !== name),
                            })
                          }
                        />
                        <ContainerMark container={byName.get(name)} />
                        <span>{name}</span>
                      </label>
                    ))}
                </div>
              </div>
            )}
          </>
        )}
        {(isDefault || (r.kind !== 'container' && r.name.trim())) && (
          <details open={r.kind === 'folder'}>
            <summary>
              {isDefault
                ? `${active.length} Container ohne passende Regel`
                : `Wirksam für ${active.length} Container`}
            </summary>
            <Members names={active.map((c) => c.name)} />
            {folder && folder.members.length > active.length && (
              <small>{folder.members.length - active.length} durch andere Regeln festgelegt</small>
            )}
          </details>
        )}
        <Schedule policy={r} onChange={patch} />
        {!isDefault && (
          <label>
            Updates
            <select
              value={r.updates || 'allowed'}
              onChange={(e) =>
                patch({
                  updates: e.target.value as Rule['updates'],
                  auto: e.target.value === 'blocked' ? false : r.auto,
                })
              }
            >
              <option value="allowed">
                {settings.runningOnly
                  ? 'Standard · Auto nur im Betrieb'
                  : 'Standard · Auto auch gestoppt'}
              </option>
              <option value="running">Auto nur im Betrieb</option>
              <option value="blocked">Updates deaktivieren</option>
            </select>
          </label>
        )}
        {r.updates === 'blocked' ? (
          <small>
            Manuelle und automatische Installationen sind gesperrt. Wähle „Nur manuell“ als
            Prüfintervall, um auch geplante Prüfungen auszuschalten.
          </small>
        ) : (
          <label className="switch">
            <span>
              Automatisch aktualisieren
              <small>
                {!r.minutes ? 'Wähle dafür ein Prüfintervall.' : 'Nur bei geplanten Prüfungen.'}
                {!!r.minutes &&
                  r.kind !== 'container' &&
                  ' DockOttr selbst braucht eine eigene Containerregel.'}
              </small>
            </span>
            <input
              type="checkbox"
              disabled={!r.minutes}
              checked={r.auto}
              onChange={(e) => patch({ auto: e.target.checked })}
            />
          </label>
        )}
        {r.auto && (
          <label className="notice warning">
            <input type="checkbox" required />
            <span>
              Ich erlaube den automatischen Austausch passender Container (derzeit {auto.length}).
              Dienste können kurz ausfallen. Backups der Daten sind wichtig.
            </span>
          </label>
        )}
      </Form>
    </Modal>
  )
}
