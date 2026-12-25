import { tr, language } from './language.ts'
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
import { useApp, Modal, Form, Mark, Password, LanguageOptions } from './ui.tsx'

export function Notifications() {
  const { data, open, run, fail } = useApp()
  const [testing, test] = useState('')
  return (
    <>
      <header className="page-title">
        <div>
          <h1>{tr('Benachrichtigungen')}</h1>
          <p>{tr('Wähle für jede Verbindung, welche Meldungen du erhalten möchtest.')}</p>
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
          <h2>{tr('Deine Verbindungen')}</h2>
        </div>
        {!data.channels.length && (
          <p className="placeholder">{tr('Wähle oben einen Dienst aus, um ihn zu verbinden.')}</p>
        )}
        {data.channels.map((c) => {
          const act = (action: string) =>
            run(
              'channels/' + c.id,
              { action },
              action === 'test' ? tr('Testnachricht gesendet.') : tr('Verbindung geändert.'),
            )
          return (
            <div key={c.id} className="listrow">
              <Mark name={c.service} />
              <div className="grow">
                <h3>{c.name}</h3>
                <small>
                  {c.service} · {c.enabled ? tr('Aktiv') : tr('Pausiert')} ·{' '}
                  {c.events.length === notificationEvents.length
                    ? tr('Alle Ereignisse')
                    : c.events.length === 0
                      ? tr('Nur Testnachrichten')
                      : tr('{} von {} Ereignissen', c.events.length, notificationEvents.length)}
                </small>
              </div>
              <div className="acts">
                <button
                  className="icon"
                  title={tr('Ereignisse auswählen')}
                  aria-label={tr('Ereignisse auswählen ·') + ' ' + c.name}
                  onClick={() => open({ kind: 'channel', channel: c })}
                >
                  <Pencil />
                </button>
                <button
                  className="icon"
                  title={tr('Test senden')}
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
                  title={c.enabled ? tr('Pausieren') : tr('Aktivieren')}
                  onClick={() => act('toggle').catch(fail)}
                >
                  <Power />
                </button>
                <button
                  className="icon"
                  title={tr('Entfernen')}
                  onClick={() =>
                    open({
                      kind: 'confirm',
                      title: tr('Verbindung entfernen?'),
                      description: tr('DockOttr löscht die Zugangsdaten für „{}“.', c.name),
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
    <Modal title={isNew ? tr('{} verbinden', channel) : tr('Ereignisse ·') + ' ' + channel.name}>
      <Form
        label={isNew ? tr('Verbinden') : tr('Speichern')}
        submit={(fields) =>
          isNew
            ? run(
                'channels',
                { ...fields, service: channel, enabled: true, events },
                tr('Dienst hinzugefügt. Über das Papierflieger-Symbol kannst du ihn testen.'),
              )
            : run(
                'channels/' + channel.id,
                { action: 'events', events, language: fields.language },
                tr('Benachrichtigungen gespeichert.'),
              )
        }
      >
        {isNew && <ConnectionFields service={channel} />}
        <label>
          {tr('Sprache der Nachrichten')}
          <select name="language" defaultValue={isNew ? language : (channel.language ?? 'de')}>
            <LanguageOptions />
          </select>
        </label>
        <fieldset className="notification-events">
          <legend>
            {tr('Ereignisse ·')} {events.length} {tr('von')} {notificationEvents.length}{' '}
            {tr('ausgewählt')}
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
              <span className="grow">{tr(eventLabels[event])}</span>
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
          {service === 'Discord' ? tr('Webhook-URL') : tr('Server-URL')}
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
          {service === 'ntfy' ? tr('Thema') : tr('Chat-ID')}
          <input name="target" required />
        </label>
      )}
      {service !== 'Discord' && (
        <label>
          {service === 'Telegram'
            ? tr('Bot-Token')
            : service === 'Gotify'
              ? tr('App-Token')
              : tr('Zugriffstoken (optional)')}
          <input autoComplete="off" type="password" name="secret" required={service !== 'ntfy'} />
        </label>
      )}
      {service === 'ntfy' && (
        <small>{tr('Nutze für private Informationen ein zugriffsgeschütztes Thema.')}</small>
      )}
      <small>{tr('Zugangsdaten werden nach dem Speichern nicht mehr angezeigt.')}</small>
    </>
  )
}
export function UserView() {
  const { open, user, data, run } = useApp()
  return (
    <>
      <header className="page-title">
        <div>
          <h1>{tr('Benutzer')}</h1>
          <p>{tr('Verwalte den Zugriff auf DockOttr.')}</p>
        </div>
        <button className="primary" onClick={() => open({ kind: 'user' })}>
          <Plus />
          {tr('Neues Konto')}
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
                {u.id === user.id ? ' ' + tr('(du)') : ''}
              </h3>
              <small>{u.role === 'admin' ? 'Administrator' : tr('Lesezugriff')}</small>
            </div>
            {u.id === user.id ? (
              <button className="textbtn" onClick={() => open({ kind: 'password' })}>
                {tr('Passwort ändern')}
              </button>
            ) : (
              <div className="acts">
                <button
                  className="icon"
                  title={tr('Konto bearbeiten')}
                  onClick={() => open({ kind: 'user', user: u })}
                >
                  <Pencil />
                </button>
                <button
                  className="icon"
                  title={tr('Konto löschen')}
                  onClick={() =>
                    open({
                      kind: 'confirm',
                      title: tr('Konto löschen?'),
                      description: tr(
                        'Das Konto „{}“ und alle zugehörigen Sitzungen werden entfernt.',
                        u.name,
                      ),
                      submit: () => run('users/' + u.id, { remove: true }, tr('Konto gelöscht.')),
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
    <Modal title={user ? tr('{} bearbeiten', user.name) : tr('Neues Konto')}>
      <Form
        submit={(fields) =>
          run(
            user ? 'users/' + user.id : 'users',
            { ...fields, password: fields.password || undefined },
            tr('Konto gespeichert.'),
          )
        }
      >
        {!user && (
          <label>
            {tr('Benutzername')}
            <input required name="name" autoComplete="off" minLength={2} maxLength={40} />
          </label>
        )}
        <label>
          {tr('Rolle')}
          <select name="role" defaultValue={user?.role || 'viewer'}>
            <option value="viewer">{tr('Lesezugriff')}</option>
            <option value="admin">Administrator</option>
          </select>
        </label>
        <Password optional={!!user} label={user ? tr('Neues Passwort (optional)') : tr('Passwort')} />
      </Form>
    </Modal>
  )
}
