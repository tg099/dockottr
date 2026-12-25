import { tr, language, useLanguage, msg } from './language.ts'
import { useState, useEffect, useCallback, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  Bell,
  Users,
  History,
  ListFilter,
  LogOut,
  Ellipsis,
  Activity,
  Boxes,
  Store,
  Network,
  ScrollText,
  X,
  Server,
  KeyRound,
  ChevronDown,
} from 'lucide-react'
import { isInstalledUpdate, type EventItem, type Session, type Snapshot, type User } from '../shared.ts'
import {
  api,
  RequestError,
  errorText,
  AppContext,
  Form,
  Logo,
  Modal,
  Preferences,
  Password,
  type Editor,
  useApp,
} from './ui.tsx'
import { Details, Overview, UpdateAll } from './overview.tsx'
import { RuleEditor, Rules } from './rules.tsx'
import { EventContent, HistoryView } from './history.tsx'
import { Notifications, UserView, UserEditor, ChannelEditor } from './admin.tsx'
import { Otter } from './otter.tsx'
import { Containers, Networks, Logs } from './containers.tsx'
import { Statistics } from './statistics.tsx'
import { AppStore, InstallApp } from './apps.tsx'
import './styles.css'
import './monitoring.css'
import './apps.css'

function Login({ setup, ready }: { setup: boolean; ready: () => Promise<void> }) {
  return (
    <main className="login">
      <article className="panel">
        <img className="mascot" src="/otter.webp" alt="DockOttr" />
        <h1>{setup ? tr('Willkommen bei DockOttr') : tr('Schön, dich zu sehen!')}</h1>
        <p>
          {setup ? tr('Richte dein erstes Administratorkonto ein.') : tr('Melde dich bei DockOttr an.')}
        </p>
        <Form
          submit={async (form) => {
            await api(setup ? 'setup' : 'login', form)
            await ready()
          }}
          cancel={false}
          label={setup ? tr('Konto einrichten') : tr('Anmelden')}
        >
          <label>
            {tr('Benutzername')}
            <input name="name" minLength={2} maxLength={40} autoComplete="username" required />
          </label>
          <Password current={!setup} />
        </Form>
      </article>
      <Preferences />
    </main>
  )
}
function EditorView({ editor }: { editor: Editor }) {
  const { run } = useApp()
  switch (editor.kind) {
    case 'install':
      return <InstallApp app={editor.app} />
    case 'update-all':
      return <UpdateAll targets={editor.targets} />
    case 'details':
    case 'update':
      return <Details c={editor.c} update={editor.kind === 'update'} />
    case 'rule':
      return <RuleEditor rule={editor.rule} />
    case 'channel':
      return <ChannelEditor channel={editor.channel} />
    case 'user':
      return <UserEditor user={editor.user} />
    case 'password':
      return (
        <Modal title={tr('Passwort ändern')}>
          <Form
            submit={(fields) =>
              run('password', fields, tr('Passwort geändert. Andere Sitzungen wurden abgemeldet.'))
            }
          >
            <Password current name="current" label={tr('Aktuelles Passwort')} />
            <Password label={tr('Neues Passwort')} />
          </Form>
        </Modal>
      )
    case 'confirm':
      return (
        <Modal title={editor.title}>
          <Form danger label={editor.label || tr('Entfernen')} submit={editor.submit}>
            <p>{editor.description}</p>
          </Form>
        </Modal>
      )
  }
}
const pages = [
  ['overview', 'Übersicht', LayoutDashboard, Overview, false],
  ['containers', 'Container', Boxes, Containers, false],
  ['statistics', 'Statistik', Activity, Statistics, false],
  ['networks', 'Netzwerke', Network, Networks, false],
  ['store', 'Store', Store, AppStore, true],
  ['logs', 'Live-Logs', ScrollText, Logs, true],
  ['rules', 'Prüfregeln', ListFilter, Rules, true],
  ['history', 'Verlauf', History, HistoryView, false],
  ['notifications', 'Benachrichtigungen', Bell, Notifications, true],
  ['users', 'Benutzer', Users, UserView, true],
] as const
function Dashboard({ user, reset }: { user: User; reset: () => Promise<void> }) {
  const [data, setData] = useState<Snapshot>()
  const [page, go] = useState(location.hash.slice(1))
  const [drawer, menu] = useState(false)
  const [profile, toggle] = useState(false)
  const [editor, open] = useState<Editor | null>(null)
  const [toast, tell] = useState<{ message: string; error?: boolean; event?: EventItem }>()
  const [error, setError] = useState('')
  const nav = useRef<HTMLDialogElement>(null)
  const counter = useRef(0)
  const currentImage = useRef('')
  const lastEvent = useRef<number | null>(null)
  const [tileVisible, showTile] = useState(false)
  const admin = user.role === 'admin'
  const visible = pages.filter((p) => admin || !p[4])
  const current = visible.find((p) => p[0] === page.split('?')[0]) || visible[0]
  const View = current[3]
  const fail = (e: unknown) => tell({ message: errorText(e), error: true })
  const refresh = useCallback(async () => {
    const index = ++counter.current
    try {
      const latest = await api<Snapshot>('state')
      if (index === counter.current) {
        const self = latest.containers.find((c) => c.self)
        if (self && currentImage.current && currentImage.current !== self.imageId && !latest.busy) {
          // Load the bundled UI of the replacement after its health check.
          window.location.reload()
          return
        }
        if (self && !currentImage.current) currentImage.current = self.imageId
        if (lastEvent.current !== null) {
          const fresh = latest.events.filter((event) => event.id > lastEvent.current!)
          const outcome = fresh.find((e) => e.level === 'error' || isInstalledUpdate(e))
          if (outcome)
            tell({ message: outcome.message, error: outcome.level === 'error', event: outcome })
        }
        lastEvent.current = latest.events[0]?.id || 0
        setData(latest)
        setError('')
      }
    } catch (e) {
      if (e instanceof RequestError && e.status === 401) await reset()
      else setError(errorText(e))
    }
  }, [reset])
  useEffect(() => {
    void refresh()
  }, [refresh])
  useEffect(() => {
    const timer = setInterval(refresh, data?.busy ? 1500 : 15000)
    const update = () => {
      go(location.hash.slice(1))
      menu(false)
      toggle(false)
      open(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('hashchange', update)
      window.removeEventListener('focus', refresh)
    }
  }, [refresh, !!data?.busy])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => tell(undefined), 5500)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    if (drawer) nav.current?.showModal()
    else nav.current?.close()
  }, [drawer])
  useEffect(() => {
    const desktop = window.matchMedia('(min-width:1081px)')
    const close = () => {
      if (desktop.matches) menu(false)
    }
    desktop.addEventListener('change', close)
    return () => desktop.removeEventListener('change', close)
  }, [])
  useEffect(() => {
    document.title = tr(current[1]) + ' · DockOttr'
    return () => {
      document.title = 'DockOttr'
    }
  }, [current, language])
  async function run(path: string, body: unknown, success?: string) {
    const result = await api<{ accepted?: number; skipped?: number }>(path, body)
    if (path === 'update-all')
      tell({
        message:
          (result.accepted === 1
            ? tr('1 Update gestartet')
            : result.accepted + ' ' + tr('Updates angefordert')) +
          (result.skipped ? ' · ' + result.skipped + ' ' + tr('übersprungen') : ''),
      })
    else if (success) tell({ message: success })
    await refresh()
  }
  useEffect(() => {
    const tile = document.querySelector('.ocean')
    if (!tile) {
      showTile(false)
      return
    }
    const observer = new IntersectionObserver(([entry]) => showTile(entry.intersectionRatio > 0.55), {
      threshold: [0, 0.55, 1],
    })
    observer.observe(tile)
    return () => observer.disconnect()
  }, [current, !!data])
  if (!data)
    return (
      <main className="login">
        <Logo />
        <Preferences />
        {error && (
          <>
            <p>{msg(error)}</p>
            <button className="secondary" onClick={refresh}>
              {tr('Erneut versuchen')}
            </button>
          </>
        )}
      </main>
    )
  const available = data.containers.filter((c) => c.status === 'available').length
  const shortcuts = visible.slice(0, 4)
  const moreActive = !shortcuts.some(([id]) => id === current[0])
  const side = (
    <div className="side">
      <div className="top">
        <Logo />
      </div>
      <nav>
        {visible.map(([id, label, Icon]) => (
          <div key={id}>
            {(id === 'overview' || id === 'notifications') && (
              <p>{id === 'overview' ? 'Docker' : tr('Verwaltung')}</p>
            )}
            <a
              href={'#' + id}
              aria-current={current[0] === id ? 'page' : undefined}
              onClick={() => {
                toggle(false)
                menu(false)
              }}
            >
              <Icon />
              {tr(label)}
              {id === 'overview' && available > 0 && <b>{available}</b>}
            </a>
          </div>
        ))}
      </nav>
      <div className="bottom">
        <div className="connection">
          <Server />
          <span>Docker Engine</span>
          <i className={'dot ' + (data.offline || error ? 'off' : '')} />
          <small>{data.offline || error ? 'Offline' : 'Online'}</small>
        </div>
        <Preferences />
        <div className="profile">
          {profile && (
            <div className="account panel">
              <button
                onClick={() => {
                  menu(false)
                  toggle(false)
                  open({ kind: 'password' })
                }}
              >
                <KeyRound />
                {tr('Passwort ändern')}
              </button>
              <button onClick={() => api('logout', {}).then(reset).catch(fail)}>
                <LogOut />
                {tr('Abmelden')}
              </button>
            </div>
          )}
          <button onClick={() => toggle(!profile)} aria-expanded={profile}>
            <span className="avatar">{user.name[0].toUpperCase()}</span>
            <span className="grow">
              <strong>{user.name}</strong>
              <small>{admin ? 'Administrator' : tr('Lesezugriff')}</small>
            </span>
            <ChevronDown />
          </button>
        </div>
      </div>
    </div>
  )
  return (
    <AppContext.Provider value={{ user, data, admin, open, run, fail }}>
      <aside>{side}</aside>
      <div className="mobile top">
        <Logo />
        <button className="mobile-user" aria-label={tr('Konto und Menü')} onClick={() => menu(true)}>
          <i className={'dot ' + (data.offline || error ? 'off' : '')} />
          {user.name}
          <span className="avatar">{user.name[0].toUpperCase()}</span>
        </button>
      </div>
      <nav className="dock mobile" aria-label={tr('Hauptmenü')}>
        {shortcuts.map(([id, label, Icon]) => (
          <a href={'#' + id} key={id} aria-current={current[0] === id ? 'page' : undefined}>
            <Icon />
            <span>{tr(label)}</span>
            {id === 'overview' && available > 0 && <b>{available}</b>}
          </a>
        ))}
        <button
          onClick={() => menu(true)}
          aria-expanded={drawer}
          aria-current={moreActive ? 'page' : undefined}
        >
          <Ellipsis />
          <span>{tr('Mehr')}</span>
        </button>
      </nav>
      <dialog
        aria-label={tr('Weitere Seiten und Konto')}
        className="more-menu"
        ref={nav}
        onCancel={() => menu(false)}
        onClick={(e) => {
          if (e.target === nav.current) menu(false)
        }}
      >
        {drawer && (
          <div>
            <header>
              <h2>{tr('Mehr')}</h2>
              <button className="icon" onClick={() => menu(false)} aria-label={tr('Menü schließen')}>
                <X />
              </button>
            </header>
            <nav aria-label={tr('Weitere Seiten')}>
              {visible.slice(4).map(([id, label, Icon]) => (
                <a
                  href={'#' + id}
                  key={id}
                  onClick={() => menu(false)}
                  aria-current={current[0] === id ? 'page' : undefined}
                >
                  <Icon />
                  {tr(label)}
                </a>
              ))}
            </nav>
            <Preferences />
            <div className="inline">
              <span className="avatar">{user.name[0].toUpperCase()}</span>
              <strong className="grow">
                {user.name}
                <small>{admin ? 'Administrator' : tr('Lesezugriff')}</small>
              </strong>
              <button
                className="icon"
                aria-label={tr('Passwort ändern')}
                onClick={() => {
                  menu(false)
                  open({ kind: 'password' })
                }}
              >
                <KeyRound />
              </button>
              <button
                className="icon"
                aria-label={tr('Abmelden')}
                onClick={() => api('logout', {}).then(reset).catch(fail)}
              >
                <LogOut />
              </button>
            </div>
          </div>
        )}
      </dialog>
      <main className="workspace">
        <div>
          {(error || data.offline) && !data.installing && (
            <div className="notice red companion">
              <Otter mood="sad" />
              {msg(error) || tr('Docker ist nicht erreichbar. Die Anzeige kann veraltet sein.')}
            </div>
          )}
          {data.busy &&
            !data.installing &&
            current[0] !== 'overview' &&
            !(current[0] === 'store' && data.store?.active) && (
              <div className="notice">{msg(data.busy)}</div>
            )}
          <View key={page} />
        </div>
      </main>
      {editor && <EditorView editor={editor} />}
      {data.installing && !tileVisible && (
        <div className="toast progress" role="status">
          <Otter mood="scooter" />
          {error ? tr('Verbindung wird wiederhergestellt …') : msg(data.busy)}
        </div>
      )}
      {toast && (!data.installing || tileVisible) && (
        <button
          role="status"
          className={'toast ' + (toast.error ? 'red' : 'green')}
          onClick={() => tell(undefined)}
        >
          {toast.event?.containerName ? (
            <EventContent event={toast.event} />
          ) : (
            <>
              <Otter mood={toast.error ? 'sad' : 'done'} />
              {toast.event || toast.error ? msg(toast.message) : toast.message}
            </>
          )}
          <X />
        </button>
      )}
    </AppContext.Provider>
  )
}
function App() {
  useLanguage()
  const [session, set] = useState<Session>()
  const [failed, fail] = useState(false)
  const load = useCallback(async () => {
    try {
      set(await api<Session>('session'))
      fail(false)
    } catch {
      fail(true)
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  if (failed)
    return (
      <main className="login">
        <Logo />
        <Preferences />
        <button className="secondary" onClick={load}>
          {tr('Verbindung erneut versuchen')}
        </button>
      </main>
    )
  if (!session) return null
  if (session.restricted)
    return (
      <main className="login">
        <Logo />
        <Preferences />
        <p>{tr('Öffne DockOttr für die erste Einrichtung in deinem Heimnetz.')}</p>
        <button className="secondary" onClick={load}>
          {tr('Erneut versuchen')}
        </button>
      </main>
    )
  return session.user ? (
    <Dashboard user={session.user} reset={load} />
  ) : (
    <Login setup={session.setup} ready={load} />
  )
}
createRoot(document.getElementById('root')!).render(<App />)
