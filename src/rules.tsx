import { useState } from 'react'
import {
  Plus,
  Timer,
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
} from 'lucide-react'
import { applies, resolve, type Rule, type Settings } from '../shared.ts'
import { useApp, interval, Modal, Form, newRule } from './ui.tsx'

const kinds = [
  ['container', 'Container', Box],
  ['group', 'Gruppe', Layers3],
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
          <p>Lege fest, wann DockOttr nach Updates sucht.</p>
        </div>
        <button className="primary" onClick={() => open({ kind: 'rule', rule: newRule('group') })}>
          <Plus />
          Neue Regel
        </button>
      </header>
      <div className="panel listrow">
        <span className="metric-icon green">
          <Timer />
        </span>
        <div className="grow">
          <h3>Standardintervall</h3>
          <p>Gilt für alle Container ohne eigene Regel.</p>
        </div>
        <strong>{interval(settings.defaults.minutes)}</strong>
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
        Vorrang haben einzelne Container, danach Gruppen und zuletzt Namensregeln. Innerhalb einer
        Kategorie gilt der erste Treffer.
      </p>
      {kinds.map(([kind, title, Icon]) => {
        const list = settings.rules.filter((r) => r.kind === kind)
        return (
          <section className="panel rulelist" key={kind}>
            <header className="toolbar">
              <h2>
                <Icon />
                {kind === 'group' ? 'Gruppen' : kind === 'match' ? 'Namensregeln' : 'Einzelne Container'}
              </h2>
              <button className="textbtn" onClick={() => open({ kind: 'rule', rule: newRule(kind) })}>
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
                <div className="grow">
                  <h3>{kind === 'match' ? 'Enthält „' + r.name + '“' : r.name}</h3>
                  <p>
                    {interval(r.minutes)} · {containers.filter((c) => c.source === r.id).length} von{' '}
                    {containers.filter((c) => applies(r, c.name)).length} Treffern aktiv
                  </p>
                </div>
                {r.updates === 'blocked' && (
                  <span className="badge neutral">
                    <LockKeyhole />
                    Gesperrt
                  </span>
                )}
                {r.updates === 'running' && (
                  <span className="badge neutral">
                    <CirclePlay />
                    Auto nur im Betrieb
                  </span>
                )}
                {r.auto && (
                  <span className="badge blue">
                    <Zap />
                    Auto
                  </span>
                )}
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
function Schedule({ value, onChange }: { value: number; onChange: (m: number) => void }) {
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
            onChange(n === -1 ? value || 60 : n)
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
            onChange={(e) => onChange(Number(e.target.value))}
          />
        </label>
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
  const candidate = { ...r, name: r.name.trim(), members: r.kind === 'group' ? r.members : [] }
  const updated = isDefault
    ? { ...settings, defaults: { minutes: r.minutes, auto: false } }
    : replace(settings, candidate)
  const active = data.containers.filter((c) => resolve(updated, c.name).source === r.id)
  const auto = active.filter(
    (c) =>
      !c.technicalBlock &&
      (!c.self || r.kind === 'container') &&
      (!(settings.runningOnly || r.updates === 'running') || c.state === 'running'),
  )
  const title = isDefault ? 'Standardintervall' : existing ? 'Regel bearbeiten' : 'Neue Regel'
  return (
    <Modal title={title}>
      <Form submit={() => save(updated)}>
        {!isDefault && (
          <>
            {!existing && (
              <div className="segments">
                {kinds.map(([k, n]) => (
                  <button
                    type="button"
                    aria-pressed={k === r.kind}
                    key={k}
                    onClick={() => patch({ kind: k, name: '', members: [] })}
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}
            {r.kind === 'container' ? (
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
                        {name}
                      </label>
                    ))}
                </div>
              </div>
            )}
            {r.kind !== 'container' && r.name.trim() && (
              <details>
                <summary>Wirksam für {active.length} Container</summary>
                <p>{active.map((c) => c.name).join(', ') || 'Noch keine aktiven Treffer.'}</p>
              </details>
            )}
          </>
        )}
        <Schedule
          value={r.minutes}
          onChange={(minutes) => patch({ minutes, auto: !!minutes && r.auto })}
        />
        {!isDefault && (
          <>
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
                    {r.kind === 'container'
                      ? 'Nur bei geplanten Prüfungen'
                      : 'Nur bei geplanten Prüfungen. DockOttr selbst braucht eine eigene Containerregel.'}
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
          </>
        )}
      </Form>
    </Modal>
  )
}
