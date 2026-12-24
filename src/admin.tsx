import { useState } from 'react'
import {
  Plus,
  Trash2,
  Pencil,
  Send,
  Power,
  CheckCircle2,
  AlertCircle,
  Info,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { services, type Channel, type User } from '../shared.ts'
import { useApp, Modal, Form, Mark, Password } from './ui.tsx'

export function HistoryView() {
  const { data } = useApp()
  return (
    <>
      <header className="page-title">
        <div>
          <h1>Verlauf</h1>
          <p>Die letzten 200 Ereignisse auf deinem Server.</p>
        </div>
      </header>
      <section className="panel">
        {data.events.map((e) => (
          <div className="listrow event" key={e.id}>
            <span
              className={
                'metric-icon ' + (e.level === 'success' ? 'green' : e.level === 'error' ? 'red' : 'blue')
              }
            >
              {e.level === 'error' ? (
                <AlertCircle />
              ) : e.level === 'success' ? (
                <CheckCircle2 />
              ) : (
                <Info />
              )}
            </span>
            <div className="grow">
              <h3>{e.message}</h3>
              <small>{new Date(e.time).toLocaleString('de-DE')}</small>
            </div>
          </div>
        ))}
        {!data.events.length && <p className="placeholder">Noch keine Einträge.</p>}
      </section>
    </>
  )
}
export function Notifications() {
  const { data, open, run, fail } = useApp()
  const [testing, test] = useState('')
  return (
    <>
      <header className="page-title">
        <div>
          <h1>Benachrichtigungen</h1>
          <p>Neue Updates, Installationen und Fehler direkt erhalten.</p>
        </div>
      </header>
      <div className="services">
        {services.map((service) => (
          <button
            key={service}
            className="panel"
            onClick={() =>
              open({
                kind: 'channel',
                channel: { service, name: service, enabled: true, id: '', target: '' },
              })
            }
          >
            <Mark name={service} />
            <strong>{service}</strong>
            <Plus />
          </button>
        ))}
      </div>
      <section className="panel">
        <div className="toolbar">
          <h2>Deine Verbindungen</h2>
        </div>
        {!data.channels.length && (
          <p className="placeholder">Wähle oben einen Dienst aus, um ihn zu verbinden.</p>
        )}
        {data.channels.map((c) => {
          const act = (action: string) =>
            run(
              'channels/' + c.id,
              { action },
              action === 'test' ? 'Testnachricht gesendet.' : 'Verbindung geändert.',
            )
          return (
            <div key={c.id} className="listrow">
              <Mark name={c.service} />
              <div className="grow">
                <h3>{c.name}</h3>
                <small>
                  {c.service} · {c.enabled ? 'Aktiv' : 'Pausiert'}
                </small>
              </div>
              <div className="acts">
                <button
                  className="icon"
                  title="Test senden"
                  disabled={!!testing}
                  onClick={() => {
                    test(c.id)
                    act('test')
                      .catch(fail)
                      .finally(() => test(''))
                  }}
                >
                  <Send />
                </button>
                <button
                  className="icon"
                  title={c.enabled ? 'Pausieren' : 'Aktivieren'}
                  onClick={() => act('toggle').catch(fail)}
                >
                  <Power />
                </button>
                <button
                  className="icon"
                  title="Entfernen"
                  onClick={() =>
                    open({
                      kind: 'confirm',
                      title: 'Verbindung entfernen?',
                      description: 'DockOttr löscht die Zugangsdaten für „' + c.name + '“.',
                      submit: () => act('remove'),
                    })
                  }
                >
                  <Trash2 />
                </button>
              </div>
            </div>
          )
        })}
      </section>
    </>
  )
}
export function ChannelEditor({ service }: { service: Channel['service'] }) {
  const { run } = useApp()
  return (
    <Modal title={service + ' verbinden'}>
      <Form
        label="Verbinden"
        submit={(fields) =>
          run(
            'channels',
            { ...fields, service, enabled: true },
            'Dienst hinzugefügt. Über das Papierflieger-Symbol kannst du ihn testen.',
          )
        }
      >
        <label>
          Name
          <input name="name" defaultValue={service} maxLength={64} required />
        </label>
        {service !== 'Telegram' && (
          <label>
            {service === 'Discord' ? 'Webhook-URL' : 'Server-URL'}
            <input
              name="url"
              type={service === 'Discord' ? 'password' : 'url'}
              autoComplete="off"
              defaultValue={service === 'ntfy' ? 'https://ntfy.sh' : ''}
              placeholder="https://…"
              required
            />
          </label>
        )}
        {(service === 'ntfy' || service === 'Telegram') && (
          <label>
            {service === 'ntfy' ? 'Thema' : 'Chat-ID'}
            <input name="target" required />
          </label>
        )}
        {service !== 'Discord' && (
          <label>
            {service === 'Telegram'
              ? 'Bot-Token'
              : service === 'Gotify'
                ? 'App-Token'
                : 'Zugriffstoken (optional)'}
            <input autoComplete="off" type="password" name="secret" required={service !== 'ntfy'} />
          </label>
        )}
        {service === 'ntfy' && (
          <small>Nutze für private Informationen ein zugriffsgeschütztes Thema.</small>
        )}
        <small>Zugangsdaten werden nach dem Speichern nicht mehr angezeigt.</small>
      </Form>
    </Modal>
  )
}
export function UserView() {
  const { open, user, data, run } = useApp()
  return (
    <>
      <header className="page-title">
        <div>
          <h1>Benutzer</h1>
          <p>Verwalte den Zugriff auf DockOttr.</p>
        </div>
        <button className="primary" onClick={() => open({ kind: 'user' })}>
          <Plus />
          Neues Konto
        </button>
      </header>
      <section className="panel">
        {data.users.map((u) => (
          <div className="listrow" key={u.id}>
            <span className="metric-icon green">
              {u.role === 'admin' ? <ShieldCheck /> : <UserRound />}
            </span>
            <div className="grow">
              <h3>
                {u.name}
                {u.id === user.id ? ' (du)' : ''}
              </h3>
              <small>{u.role === 'admin' ? 'Administrator' : 'Lesezugriff'}</small>
            </div>
            {u.id === user.id ? (
              <button className="textbtn" onClick={() => open({ kind: 'password' })}>
                Passwort ändern
              </button>
            ) : (
              <div className="acts">
                <button
                  className="icon"
                  title="Konto bearbeiten"
                  onClick={() => open({ kind: 'user', user: u })}
                >
                  <Pencil />
                </button>
                <button
                  className="icon"
                  title="Konto löschen"
                  onClick={() =>
                    open({
                      kind: 'confirm',
                      title: 'Konto löschen?',
                      description:
                        'Das Konto „' + u.name + '“ und alle zugehörigen Sitzungen werden entfernt.',
                      submit: () => run('users/' + u.id, { remove: true }, 'Konto gelöscht.'),
                    })
                  }
                >
                  <Trash2 />
                </button>
              </div>
            )}
          </div>
        ))}
      </section>
    </>
  )
}
export function UserEditor({ user }: { user?: User }) {
  const { run } = useApp()
  return (
    <Modal title={user ? user.name + ' bearbeiten' : 'Neues Konto'}>
      <Form
        submit={(fields) =>
          run(
            user ? 'users/' + user.id : 'users',
            { ...fields, password: fields.password || undefined },
            'Konto gespeichert.',
          )
        }
      >
        {!user && (
          <label>
            Benutzername
            <input required name="name" autoComplete="off" minLength={2} maxLength={40} />
          </label>
        )}
        <label>
          Rolle
          <select name="role" defaultValue={user?.role || 'viewer'}>
            <option value="viewer">Lesezugriff</option>
            <option value="admin">Administrator</option>
          </select>
        </label>
        <Password optional={!!user} label={user ? 'Neues Passwort (optional)' : 'Passwort'} />
      </Form>
    </Modal>
  )
}
