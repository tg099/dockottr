import { useState } from 'react'
import {
  Plus,
  Trash2,
  Pencil,
  Send,
  Power,
  ShieldCheck,
  UserRound,
  PackageOpen,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react'
import {
  eventLabels,
  notificationEvents,
  services,
  type NotificationEvent,
  type PublicChannel,
  type User,
} from '../shared.ts'
import { useApp, Modal, Form, Mark, Password } from './ui.tsx'

export function Notifications() {
  const { data, open, run, fail } = useApp()
  const [testing, test] = useState('')
  return (
    <>
      <header className="page-title">
        <div>
          <h1>Benachrichtigungen</h1>
          <p>Wähle für jede Verbindung, welche Meldungen du erhalten möchtest.</p>
        </div>
      </header>
      <div className="services">
        {services.map((service) => (
          <button
            key={service}
            className="panel"
            onClick={() => open({ kind: 'channel', channel: service })}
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
                  {c.service} · {c.enabled ? 'Aktiv' : 'Pausiert'} ·{' '}
                  {c.events.length === notificationEvents.length
                    ? 'Alle Ereignisse'
                    : c.events.length === 0
                      ? 'Nur Testnachrichten'
                      : `${c.events.length} von ${notificationEvents.length} Ereignissen`}
                </small>
              </div>
              <div className="acts">
                <button
                  className="icon"
                  title="Ereignisse auswählen"
                  aria-label={'Ereignisse auswählen · ' + c.name}
                  onClick={() => open({ kind: 'channel', channel: c })}
                >
                  <Pencil />
                </button>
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
export function ChannelEditor({ channel }: { channel: PublicChannel | PublicChannel['service'] }) {
  const { run } = useApp()
  const isNew = typeof channel === 'string'
  const [events, setEvents] = useState<NotificationEvent[]>(() =>
    isNew ? [...notificationEvents] : channel.events,
  )
  return (
    <Modal title={isNew ? channel + ' verbinden' : 'Ereignisse · ' + channel.name}>
      <Form
        label={isNew ? 'Verbinden' : 'Speichern'}
        submit={(fields) =>
          isNew
            ? run(
                'channels',
                { ...fields, service: channel, enabled: true, events },
                'Dienst hinzugefügt. Über das Papierflieger-Symbol kannst du ihn testen.',
              )
            : run(
                'channels/' + channel.id,
                { action: 'events', events },
                'Benachrichtigungen gespeichert.',
              )
        }
      >
        {isNew && <ConnectionFields service={channel} />}
        <fieldset className="notification-events">
          <legend>
            Ereignisse · {events.length} von {notificationEvents.length} ausgewählt
          </legend>
          {notificationEvents.map((event) => (
            <label key={event} className="switch">
              {event === 'available' ? (
                <PackageOpen className="blue" />
              ) : event.endsWith('Failed') ? (
                <AlertCircle className="red" />
              ) : (
                <CheckCircle2 className="green" />
              )}
              <span className="grow">{eventLabels[event]}</span>
              <input
                type="checkbox"
                checked={events.includes(event)}
                onChange={(e) =>
                  setEvents(
                    e.target.checked ? [...events, event] : events.filter((item) => item !== event),
                  )
                }
              />
            </label>
          ))}
        </fieldset>
        {!events.length && <small>Ohne Auswahl erhältst du nur Testnachrichten.</small>}
      </Form>
    </Modal>
  )
}
function ConnectionFields({ service }: { service: PublicChannel['service'] }) {
  return (
    <>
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
    </>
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
