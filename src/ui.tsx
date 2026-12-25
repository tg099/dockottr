import { tr, locale, language, msg, preference, chooseLanguage } from './language.ts'
import {
  useEffect,
  useRef,
  useState,
  createContext,
  useContext,
  type ReactNode,
  type FormEvent,
} from 'react'
import { Otter } from './otter.tsx'
import { Languages, Sun, Moon, Monitor, X, Eye, EyeOff, Send } from 'lucide-react'
import {
  siDiscord,
  siTelegram,
  siNtfy,
  siDocker,
  siImmich,
  siPortainer,
  siJellyfin,
  siPostgresql,
  siRadarr,
  siSonarr,
  siRedis,
  siPterodactyl,
  siNginxproxymanager,
  siHomeassistant,
  siMariadb,
  siNextcloud,
  siQbittorrent,
  siVaultwarden,
  siUptimekuma,
  siGrafana,
  siPlex,
  siAdguard,
  siMysql,
  siTraefikproxy,
  siNginx,
} from 'simple-icons'
import {
  minPasswordLength,
  type Snapshot,
  type User,
  type Rule,
  type Folder,
  type Policy,
  type Settings,
  type Container,
  type AppId,
  type PublicChannel,
} from '../shared.ts'
export type Editor =
  | { kind: 'account'; logout: () => Promise<void> }
  | { kind: 'install'; app: AppId }
  | { kind: 'update-all'; targets: Container[] }
  | { kind: 'rule'; rule: Rule | 'default' }
  | { kind: 'update' | 'details'; c: Container }
  | { kind: 'user'; user?: User }
  | { kind: 'channel'; channel: PublicChannel | PublicChannel['service'] }
  | { kind: 'password' }
  | { kind: 'confirm'; title: string; label?: string; description: string; submit: () => Promise<void> }
export type Context = {
  user: User
  data: Snapshot
  admin: boolean
  open: (editor: Editor | null) => void
  run: (path: string, body: unknown, success?: string) => Promise<void>
  fail: (e: unknown) => void
}
export const AppContext = createContext<Context>(null!)
export const useApp = () => useContext(AppContext)
export class RequestError extends Error {
  status = 0
}
export async function api<T = unknown>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    '/api/' + path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-DockOttr': '1' },
          body: JSON.stringify(body),
        },
  )
  const data = await response.json().catch(() => ({ error: tr('Server nicht erreichbar.') }))
  if (!response.ok || data.error) {
    const error = new RequestError(data.error || tr('Anfrage fehlgeschlagen.'))
    error.status = response.status
    throw error
  }
  return data
}
export function errorText(e: unknown) {
  return e instanceof RequestError ? e.message : tr('Verbindung fehlgeschlagen. Bitte erneut versuchen.')
}
export function formatTime(t: number) {
  if (!t) return tr('Ausstehend')
  const min = Math.floor((Date.now() - t) / 60000)
  if (min < 1) return tr('Gerade eben')
  if (min < 60) return tr('Vor {} Min.', min)
  if (min < 1440) return tr('Vor {} Std.', Math.floor(min / 60))
  return new Date(t).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: '2-digit' })
}
export function interval(m: number) {
  if (m === 0) return tr('Nur manuell')
  if (m === 1) return tr('Jede Minute')
  if (m === 1440) return tr('Täglich')
  if (m === 10080) return tr('Wöchentlich')
  if (m % 1440 === 0) return tr('Alle') + ' ' + m / 1440 + ' ' + tr('Tage')
  if (m === 60) return tr('Stündlich')
  if (m % 60 === 0) return tr('Alle') + ' ' + m / 60 + ' ' + tr('Std.')
  return tr('Alle') + ' ' + m + ' ' + (language === 'en' ? 'min' : 'Min.')
}
export function scheduleLabel({ minutes, start }: Policy) {
  const label = interval(minutes)
  if (!start) return label
  return label + (minutes % 1440 === 0 ? ' ' + tr('um') + ' ' : ' ' + tr('ab') + ' ') + start.time
}
export const ruleLabel = (r?: Rule) =>
  r
    ? r.kind === 'container'
      ? tr('Individuell')
      : r.kind === 'match'
        ? tr('Enthält „{}“', r.name)
        : r.kind === 'folder'
          ? tr('Ordner ·') + ' ' + r.name
          : r.name
    : tr('Standard')
export const newRule = (kind: Rule['kind'], name = '', schedule?: Policy): Rule => ({
  id:
    crypto.randomUUID?.() ||
    '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
      (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(
        16,
      ),
    ),
  kind,
  name,
  members: [],
  minutes: schedule?.minutes ?? 360,
  start: schedule?.start,
  auto: false,
})
export function folderRule(settings: Settings, folder: Folder): Rule {
  const saved = settings.rules.find((r) => r.kind === 'folder' && r.folderId === folder.id)
  return saved
    ? { ...saved, name: folder.name }
    : { ...newRule('folder', folder.name, settings.defaults), folderId: folder.id }
}
export function Logo() {
  return (
    <span className="brand">
      <img src="/otter.webp" alt="" />
      <span>
        Dock<span>Ottr</span>
      </span>
    </span>
  )
}
export function LanguageOptions() {
  return (
    <>
      <option value="de" lang="de">
        Deutsch
      </option>
      <option value="en" lang="en">
        English
      </option>
    </>
  )
}
export function Preferences() {
  return (
    <div className="preferences">
      <label className="language">
        <Languages aria-hidden="true" size={16} />
        {tr('Sprache')}
        <select
          aria-label={tr('Sprache')}
          value={preference}
          onChange={(event) => chooseLanguage(event.target.value)}
        >
          <option value="system">System</option>
          <LanguageOptions />
        </select>
      </label>
      <Theme />
    </div>
  )
}

function Theme() {
  const [theme, change] = useState(document.documentElement.dataset.theme)
  return (
    <div className="theme" role="group" aria-label={tr('Farbschema')}>
      {(
        [
          ['light', tr('Hell'), Sun],
          ['system', 'System', Monitor],
          ['dark', tr('Dunkel'), Moon],
        ] as const
      ).map(([v, n, Icon]) => (
        <button
          type="button"
          key={v}
          title={n}
          aria-label={n}
          aria-pressed={theme === v}
          onClick={() => {
            localStorage.setItem('theme', v)
            document.documentElement.dataset.theme = v
            change(v)
          }}
        >
          <Icon size={16} />
          <span>{n}</span>
        </button>
      ))}
    </div>
  )
}
const marks: Record<string, typeof siDocker> = {
  discord: siDiscord,
  telegram: siTelegram,
  ntfy: siNtfy,
  postgres: siPostgresql,
  redis: siRedis,
  immich: siImmich,
  portainer: siPortainer,
  jellyfin: siJellyfin,
  radarr: siRadarr,
  sonarr: siSonarr,
  pterodactyl: siPterodactyl,
  'nginx-proxy-manager': siNginxproxymanager,
  homeassistant: siHomeassistant,
  mariadb: siMariadb,
  nextcloud: siNextcloud,
  qbittorrent: siQbittorrent,
  vaultwarden: siVaultwarden,
  'uptime-kuma': siUptimekuma,
  grafana: siGrafana,
  plex: siPlex,
  adguard: siAdguard,
  mysql: siMysql,
  traefik: siTraefikproxy,
  nginx: siNginx,
}
// Transparent logos sometimes assume a white (or dark) surface. Sample a
// small preview so the tile can supply that surface without tinting the logo.
function iconTone(img: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 16
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.drawImage(img, 0, 0, 16, 16)
  const pixels = ctx.getImageData(0, 0, 16, 16).data
  let visible = 0,
    dark = 0,
    light = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255
    const luma = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]
    visible += alpha
    if (luma < 90) dark += alpha
    if (luma > 194) light += alpha
  }
  if (visible > 230) return
  if (dark > visible * 0.6) return 'dark'
  if (light > visible * 0.6) return 'light'
}
export function ContainerMark({ container }: { container?: Pick<Container, 'icon' | 'image'> }) {
  const [failed, setFailed] = useState('')
  const [tone, setTone] = useState<string>()
  if (!container) return null
  const { icon, image } = container
  if (!icon || failed === icon) return <Mark name={image} />
  return (
    <span className="mark container-icon" data-tone={tone}>
      <img
        src={icon}
        alt=""
        decoding="async"
        loading="lazy"
        onError={() => setFailed(icon)}
        onLoad={(e) => setTone(iconTone(e.currentTarget))}
      />
    </span>
  )
}
export function Mark({ name }: { name: string }) {
  const key = Object.keys(marks).find((k) => name.toLowerCase().includes(k))
  const icon = key ? marks[key] : siDocker
  const color = ['vaultwarden', 'ntfy', 'portainer', 'mariadb', 'pterodactyl'].includes(key || '')
    ? 'var(--text)'
    : '#' + icon.hex
  return (
    <span className="mark">
      {name === 'Gotify' ? (
        <Send />
      ) : name.includes('dockottr') ? (
        <img src="/otter.webp" alt="" />
      ) : (
        <svg fill={color} viewBox="0 0 24 24" aria-hidden="true">
          <path d={icon.path} />
        </svg>
      )}
    </span>
  )
}
export function Modal({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { open } = useApp()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={() => open(null)}
      onClick={(e) => {
        if (e.target === ref.current) open(null)
      }}
    >
      <div>
        <header className="modal-title">
          <h2 id="modal-title">{title}</h2>
          <button className="icon" aria-label={tr('Schließen')} onClick={() => open(null)}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Password({
  label = tr('Passwort'),
  name = 'password',
  minimum = minPasswordLength,
  current = false,
  optional = false,
}: {
  label?: string
  name?: string
  minimum?: number
  current?: boolean
  optional?: boolean
}) {
  const [show, toggle] = useState(false)
  return (
    <label>
      {label}
      <span className="pass">
        <input
          name={name}
          type={show ? 'text' : 'password'}
          required={!optional}
          minLength={current ? 1 : minimum}
          maxLength={256}
          placeholder={current ? tr('Passwort eingeben') : tr('Mindestens {} Zeichen', minimum)}
          autoComplete={current ? 'current-password' : 'new-password'}
        />
        <button
          type="button"
          className="icon"
          aria-label={show ? tr('Passwort verbergen') : tr('Passwort zeigen')}
          onClick={() => toggle(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </span>
    </label>
  )
}
export function Form({
  children,
  submit,
  label = tr('Speichern'),
  cancel = true,
  danger = false,
  disabled = false,
}: {
  children: ReactNode
  submit: (form: Record<string, string>) => Promise<unknown>
  label?: string
  cancel?: boolean
  danger?: boolean
  disabled?: boolean
}) {
  const { open } = useApp() || {}
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending || disabled) return
    setPending(true)
    setError('')
    try {
      await submit(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>)
      open?.(null)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setPending(false)
    }
  }
  return (
    <form onSubmit={save}>
      {children}
      {error && (
        <div className="notice red companion" role="alert">
          <Otter mood="sad" />
          {msg(error)}
        </div>
      )}
      <footer>
        {cancel && (
          <button type="button" className="secondary" onClick={() => open(null)}>
            {tr('Abbrechen')}
          </button>
        )}
        <button disabled={pending || disabled} className={danger ? 'danger' : 'primary'}>
          {pending ? tr('Einen Moment …') : label}
        </button>
      </footer>
    </form>
  )
}
