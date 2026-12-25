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
  Menu,
  Activity,
  Boxes,
  Store,
  Network,
  ScrollText,
  X,
  Server,
  KeyRound,
  Settings,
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
import './overview.css'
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
  const { run, open, user, admin, fail } = useApp()
  switch (editor.kind) {
    case 'account':
      return (
        <Modal title={tr('Konto und Einstellungen')}>
          <div className="inline account-user">
            <span className="avatar">{user.name[0].toUpperCase()}</span>
            <div className="grow">
              <strong>{user.name}</strong>
              <small>{admin ? 'Administrator' : tr('Lesezugriff')}</small>
            </div>
          </div>
          <Preferences />
          <div className="account-actions">
            <button className="secondary" onClick={() => open({ kind: 'password' })}>
              <KeyRound />
              {tr('Passwort ändern')}
            </button>
            <button className="textbtn" onClick={() => editor.logout().catch(fail)}>
              <LogOut />
              {tr('Abmelden')}
            </button>
          </div>
        </Modal>
      )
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
const sections = ['Arbeitsbereich', 'Überwachung', 'Verwaltung'] as const
const pages = [
  ['overview', 'Übersicht', LayoutDashboard, Overview, false, 'Arbeitsbereich'],
  ['containers', 'Container', Boxes, Containers, false, 'Arbeitsbereich'],
  ['store', 'Store', Store, AppStore, true, 'Arbeitsbereich'],
  ['statistics', 'Statistik', Activity, Statistics, false, 'Überwachung'],
  ['networks', 'Netzwerke', Network, Networks, false, 'Überwachung'],
  ['logs', 'Live-Logs', ScrollText, Logs, true, 'Überwachung'],
  ['history', 'Verlauf', History, HistoryView, false, 'Überwachung'],
  ['rules', 'Prüfregeln', ListFilter, Rules, true, 'Verwaltung'],
  ['notifications', 'Benachrichtigungen', Bell, Notifications, true, 'Verwaltung'],
  ['users', 'Benutzer', Users, UserView, true, 'Verwaltung'],
] as const
function Dashboard({ user, reset }: { user: User; reset: () => Promise<void> }) {
  const [data, setData] = useState<Snapshot>()
  const [page, go] = useState(location.hash.slice(1))
  const [drawer, menu] = useState(false)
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
  function account() {
    menu(false)
    open({ kind: 'account', logout: () => api('logout', {}).then(reset) })
  }
  const offline = data.offline || !!error
  const avatar = <span className="avatar">{user.name[0].toUpperCase()}</span>
  const side = (
    <div className="side">
      <div className="top">
        <Logo />
        <button className="mobile icon" aria-label={tr('Menü schließen')} onClick={() => menu(false)}>
          <X />
        </button>
      </div>
      <nav aria-label={tr('Hauptmenü')}>
        {sections.map((label) => {
          const links = visible.filter((p) => p[5] === label)
          if (!links.length) return null
          return (
            <div key={label} role="group" aria-label={tr(label)}>
              <p>{tr(label)}</p>
              {links.map(([id, title, Icon]) => (
                <a
                  key={id}
                  href={'#' + id}
                  aria-current={current[0] === id ? 'page' : undefined}
                  onClick={() => menu(false)}
                >
                  <Icon />
                  {tr(title)}
                  {id === 'overview' && available > 0 && <b>{available}</b>}
                </a>
              ))}
            </div>
          )
        })}
      </nav>
      <div className="bottom">
        <div className="connection">
          <Server />
          <span>Docker Engine</span>
          <i className={'dot ' + (offline ? 'off' : '')} />
          <small>{offline ? 'Offline' : 'Online'}</small>
        </div>
        <button
          className="profile"
          onClick={account}
          aria-haspopup="dialog"
          aria-label={tr('Konto und Einstellungen')}
        >
          {avatar}
          <span className="grow">
            <strong>{user.name}</strong>
            <small>{admin ? 'Administrator' : tr('Lesezugriff')}</small>
          </span>
          <Settings />
        </button>
      </div>
    </div>
  )
  return (
    <AppContext.Provider value={{ user, data, admin, open, run, fail }}>
      <aside>{side}</aside>
      <header className="mobile top">
        <button
          className="icon menu-trigger"
          aria-label={tr('Menü öffnen')}
          onClick={() => menu(true)}
          aria-expanded={drawer}
          aria-controls="app-drawer"
          aria-haspopup="dialog"
        >
          <Menu />
        </button>
        <a href="#overview" aria-label={tr('Übersicht')}>
          <Logo />
        </a>
        <button
          className="mobile-user"
          aria-label={tr('Konto und Einstellungen')}
          aria-haspopup="dialog"
          onClick={account}
        >
          {avatar}
        </button>
      </header>
      <dialog
        id="app-drawer"
        aria-label={tr('Hauptmenü')}
        className="app-drawer"
        ref={nav}
        onCancel={() => menu(false)}
        onClick={(e) => {
          if (e.target === nav.current) menu(false)
        }}
      >
        {drawer && side}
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
