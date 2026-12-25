import { containerCount, tr, msg } from './language.ts'
import { useState } from 'react'
import { ArrowUpRight, Boxes, Check, ChevronRight, LoaderCircle, Server } from 'lucide-react'
import { siNextcloud } from 'simple-icons'
import { privateAddress, storeApps, type AppId } from '../shared.ts'
import { useStorage, StorageFields, AdvancedSettings } from './storage.tsx'
import { link } from './live.tsx'
import { Form, Modal, Password, useApp } from './ui.tsx'

const catalog = () => ({
  nextcloud: {
    description: tr(
      'Synchronisiere Dateien, teile Ordner und verwalte Kalender und Kontakte auf deinen Geräten.',
    ),
    services: ['Nextcloud 35', 'PostgreSQL 17', 'Redis'],
    files: tr('Dateien'),
    docs: tr('https://docs.nextcloud.com/server/latest/user_manual/de/'),
  },
  immich: {
    description: tr(
      'Sichere Fotos und Videos vom Smartphone und finde sie über Personen, Orte und Motive wieder.',
    ),
    services: ['Immich 4', tr('PostgreSQL 19 mit VectorChord'), 'Valkey', 'Machine Learning'],
    files: tr('Fotos und Videos'),
    docs: 'https://docs.immich.app/',
  },
})
function AppIcon({ app }: { app: AppId }) {
  return (
    <span className={'app-icon ' + app} aria-hidden="true">
      {app === 'immich' ? (
        <img src="/immich.svg" alt="" />
      ) : (
        <svg viewBox="0 0 24 24" fill="white">
          <path d={siNextcloud.path} />
        </svg>
      )}
    </span>
  )
}
function Cover({ app }: { app: AppId }) {
  return (
    <div className={'store-cover ' + app} aria-hidden="true">
      <svg viewBox="0 0 560 170" preserveAspectRatio="xMidYMid slice">
        {app === 'nextcloud' ? (
          <>
            <path
              fill="#fff"
              opacity=".52"
              d="M0 80Q11 55 42 61A44 44 0 0 1 124 69Q152 62 165 88Q190 83 198 98H0ZM379 64Q385 50 404 51Q417 23 451 33Q478 12 504 33Q519 48 518 57Q553 41 560 66V73H370Z"
            />
            <path
              fill="#fff"
              opacity=".65"
              d="M0 92Q28 64 66 91A48 48 0 0 1 156 112Q192 94 222 126L348 137Q389 86 439 101Q467 71 506 82Q548 59 560 77V170H0Z"
            />
            <path
              fill="#a4d8f6"
              d="M0 112Q40 99 59 126Q117 91 169 143Q211 122 267 154L326 145Q369 104 415 125Q475 87 516 121Q537 103 560 102V170H0Z"
            />
            <path
              fill="#c6ebff"
              d="M0 142Q45 125 71 151Q107 126 148 156Q204 126 265 170H0ZM329 170Q360 136 425 149Q446 124 480 143Q524 120 560 143V170Z"
            />
            <path
              fill="#fff"
              opacity=".75"
              d="M130 42q5-7 12-6q10-19 25 0q8-2 14 6ZM389 93q5-6 10-5q9-15 20-1q8-1 13 6Z"
            />
          </>
        ) : (
          <>
            <circle cx="416" cy="68" r="52" fill="#ffe1aa" opacity=".45" />
            <circle cx="416" cy="68" r="34" fill="#fff3cd" />
            <path
              fill="#fff1d2"
              opacity=".72"
              d="M64 49h121l-33-4-10-5-18-1-11 5ZM314 66h89l-19-3-7-5-13-1-18 6Z"
            />
            <path
              fill="#ef9b9d"
              d="M0 110L103 64 138 77 179 56 230 100 354 111 389 91 423 95 478 53 531 86 560 79V170H0Z"
            />
            <path
              fill="#b281a9"
              d="M0 76L54 95 101 87 145 116 208 92 254 117 333 122 390 99 412 108 498 78 560 104V170H0Z"
            />
            <path
              fill="#836aa2"
              d="M0 93L77 121 115 119 198 145 251 143 337 150 377 142 449 112 478 117 560 86V170H0Z"
            />
            <path
              fill="#634e89"
              d="M0 105Q41 110 91 139L160 150 210 170H0ZM350 170L450 140Q517 106 560 119V170Z"
            />
            <path
              stroke="#895074"
              fill="none"
              strokeLinecap="round"
              strokeWidth="1.7"
              d="M156 33q5 0 8 4 3-5 8-5M148 43q3 0 5 3 2-4 5-4M354 46q4 0 6 3 2-4 6-4"
            />
          </>
        )}
      </svg>
      <AppIcon app={app} />
    </div>
  )
}
function AppCard({ app }: { app: AppId }) {
  const { data, open } = useApp()
  const { name } = storeApps[app]
  const item = catalog()[app]
  const store = data.store!
  const found = store.existing[app]
  const active = store.active === app
  const failure = store.failure?.app === app && store.failure.message
  const canOpen = found?.url && !data.offline
  return (
    <article className="panel store-card">
      <Cover app={app} />
      <div className="store-copy">
        <h2>
          {name}
          {found && !active && (
            <span className="badge green">
              <Check />
              {found.managed ? tr('Installiert') : tr('Vorhanden')}
            </span>
          )}
        </h2>
        <p>{item.description}</p>
        <a className="store-docs" href={item.docs} target="_blank" rel="noreferrer">
          {tr('Dokumentation')} <ArrowUpRight />
        </a>
        {!!found?.mounts?.length && (
          <details className="store-storage store-mounted">
            <summary>{tr('Speicherorte')}</summary>
            {found.mounts.map((mount) => (
              <div key={mount.service + ':' + mount.destination}>
                <small>
                  {mount.service} · {mount.destination}
                </small>
                <code>{mount.source}</code>
              </div>
            ))}
          </details>
        )}
      </div>
      {failure && (
        <div role="alert" className="notice red">
          {msg(failure)}
        </div>
      )}
      <footer>
        {active ? (
          <strong role="status">
            <LoaderCircle className="spin" />
            {msg(data.busy)}
          </strong>
        ) : found ? (
          <>
            <a
              className={canOpen ? 'textbtn' : 'secondary'}
              href={link('containers', found.managed ? app : found.name)}
            >
              <Boxes />
              {tr('Container anzeigen')}
            </a>
            {canOpen && (
              <a className="primary" href={found.url} target="_blank" rel="noreferrer">
                {tr('Öffnen')} <ArrowUpRight />
              </a>
            )}
          </>
        ) : (
          <>
            <span>
              <Boxes />
              {containerCount(item.services.length)}
            </span>
            <button
              className="primary"
              onClick={() => open({ kind: 'install', app })}
              aria-label={tr('{} einrichten', name)}
            >
              {tr('Einrichten')} <ChevronRight />
            </button>
          </>
        )}
      </footer>
    </article>
  )
}
export function AppStore() {
  const { data } = useApp()
  return (
    <>
      <header className="page-title">
        <div>
          <h1>Store</h1>
          <p>{tr('Installiere Apps mit allen benötigten Diensten auf deinem Docker-Host.')}</p>
        </div>
      </header>
      {data.store && (
        <section className="store-catalog" aria-label="Apps">
          {(Object.keys(storeApps) as AppId[]).map((app) => (
            <AppCard key={app} app={app} />
          ))}
        </section>
      )}
    </>
  )
}
export function InstallApp({ app }: { app: AppId }) {
  const { data, run } = useApp()
  const store = data.store!
  const item = catalog()[app]
  const { name } = storeApps[app]
  const [address, setAddress] = useState(() => {
    const host = location.hostname === 'localhost' ? '127.0.0.1' : location.hostname
    return privateAddress(host) ? host : ''
  })
  const [port, setPort] = useState(() => {
    let candidate = storeApps[app].port
    while (store.ports.includes(candidate) && candidate < 65535) candidate++
    return String(candidate)
  })
  const problem = data.offline
    ? tr('Docker ist nicht erreichbar.')
    : store.active || data.busy
      ? tr('Bitte warte, bis der laufende Auftrag abgeschlossen ist.')
      : store.existing[app]
        ? tr('{} ist bereits vorhanden.', name)
        : store.ports.includes(Number(port))
          ? tr('Port {} ist bereits belegt.', port)
          : address && !privateAddress(address)
            ? tr('Gib eine private IPv4-Adresse oder 127.0.0.1 ein.')
            : ''
  const options = useStorage(store)
  return (
    <Modal title={tr('{} einrichten', name)}>
      <div className="summary store-summary">
        <AppIcon app={app} />
        <div>
          <strong>{containerCount(item.services.length)}</strong>
          <small>{item.services.join(' · ')}</small>
        </div>
      </div>
      <Form
        label={tr('Installieren')}
        disabled={!!problem || options.scanning || options.invalid}
        submit={({ account, password, restart, timeZone, cpu, memory }) =>
          run('store/install', {
            app,
            address,
            port: Number(port),
            account,
            password,
            storage: options.storage,
            restart,
            timeZone: timeZone || undefined,
            cpu: cpu ? Number(cpu) : undefined,
            memory: memory ? Number(memory) : undefined,
          })
        }
      >
        <div className="store-setup">
          <section className="store-access">
            <h3>
              <Server />
              {tr('Zugang und Netzwerk')}
            </h3>
            {app === 'immich' ? (
              <label>
                {tr('E-Mail für das Admin-Konto')}
                <input
                  name="account"
                  type="email"
                  placeholder={tr('name@beispiel.de')}
                  required
                  autoComplete="username"
                  maxLength={254}
                />
              </label>
            ) : (
              <label>
                {tr('Admin-Benutzername')}
                <input
                  name="account"
                  defaultValue="admin"
                  required
                  autoComplete="username"
                  maxLength={64}
                />
              </label>
            )}
            <Password label={tr('Passwort für') + ' ' + name} />
            <div className="store-binding">
              <label>
                {tr('IP des Docker-Hosts')}
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value.trim())}
                  required
                  placeholder="192.168.1.10"
                  inputMode="decimal"
                  maxLength={15}
                />
              </label>
              <label>
                Port
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  required
                />
              </label>
              <small>
                {address === '127.0.0.1'
                  ? tr('Lokaler HTTP-Zugriff auf dem Docker-Host.')
                  : tr('HTTP im Heimnetz. Für externen Zugriff brauchst du einen HTTPS-Reverse-Proxy.')}
              </small>
            </div>
            <small className="store-explain">
              {tr(
                'Jede Installation erhält einen eigenen Ordner oder eigene Volumes, ein privates Netzwerk und ein zufälliges Datenbankpasswort.',
              )}
            </small>
            {app === 'immich' && (
              <small>{tr('Plane mindestens 6 GB RAM und zwei CPU-Kerne ein.')}</small>
            )}
          </section>
          <StorageFields app={app} files={item.files} options={options} />
        </div>
        <AdvancedSettings />
        {problem && (
          <div className="notice warning" role="alert">
            {problem}
          </div>
        )}
      </Form>
    </Modal>
  )
}
