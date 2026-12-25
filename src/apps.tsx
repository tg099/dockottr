import { Illustration } from './covers.tsx'
import { containerCount, tr, msg, language } from './language.ts'
import { useState } from 'react'
import {
  ArrowUpRight,
  Boxes,
  Check,
  ChevronRight,
  LoaderCircle,
  Search,
  X,
  Server,
  Gauge,
  Globe,
  Network,
} from 'lucide-react'
import { siNextcloud, siNginxproxymanager, siHomeassistant, siVaultwarden } from 'simple-icons'
import { DdnsFields, ddnsValues } from './ddns.tsx'
import {
  vaultUrl,
  validHostname,
  validIPv4,
  type AppPorts,
  portConflict,
  privateAddress,
  storeApps,
  type AppId,
} from '../shared.ts'
import { useStorage, StorageFields, AdvancedSettings } from './storage.tsx'
import { link } from './live.tsx'
import { RequestError, Form, Modal, Password, useApp } from './ui.tsx'

const catalog = () => ({
  nextcloud: {
    description: tr(
      'Synchronisiere Dateien, teile Ordner und verwalte Kalender und Kontakte auf deinen Geräten.',
    ),
    services: ['Nextcloud 35', 'PostgreSQL 17', 'Redis'],
    docs: tr('https://docs.nextcloud.com/server/latest/user_manual/de/'),
  },
  immich: {
    description: tr(
      'Sichere Fotos und Videos vom Smartphone und finde sie über Personen, Orte und Motive wieder.',
    ),
    services: ['Immich 4', tr('PostgreSQL 19 mit VectorChord'), 'Valkey', 'Machine Learning'],
    docs: 'https://docs.immich.app/',
  },
  'nginx-proxy-manager': {
    description: tr('Leite Domains an deine Dienste weiter und verwalte HTTPS-Zertifikate im Browser.'),
    services: ['Nginx Proxy Manager', 'SQLite'],
    docs: 'https://nginxproxymanager.com/setup/',
  },
  vaultwarden: {
    description: tr('Verwalte Passwörter und sichere Notizen mit deinen Bitwarden-Apps.'),
    services: ['Vaultwarden', 'SQLite'],
    docs: 'https://github.com/dani-garcia/vaultwarden/wiki',
  },
  homeassistant: {
    description: tr('Verbinde Smart-Home-Geräte und erstelle Automationen für dein Zuhause.'),
    services: ['Home Assistant Container'],
    docs: 'https://www.home-assistant.io/installation/linux/',
  },
  openspeedtest: {
    description: tr(
      'Miss im Browser, wie schnell die Verbindung zwischen deinem Gerät und dem Server ist.',
    ),
    services: ['OpenSpeedTest'],
    docs: 'https://openspeedtest.com/selfhosted-speedtest',
  },
  'ddns-updater': {
    description: tr('Halte DNS-Einträge aktuell, wenn sich deine öffentliche IP-Adresse ändert.'),
    services: ['DDNS Updater'],
    docs: 'https://github.com/qdm12/ddns-updater#configuration',
  },
  technitium: {
    description: tr(
      'Betreibe einen DNS-Server für dein Heimnetz und verwalte lokale Domains und Filter.',
    ),
    services: ['Technitium DNS Server'],
    docs: 'https://technitium.com/dns/',
  },
})
function AppIcon({ app }: { app: AppId }) {
  const mark = {
    nextcloud: siNextcloud,
    'nginx-proxy-manager': siNginxproxymanager,
    vaultwarden: siVaultwarden,
    homeassistant: siHomeassistant,
    'ddns-updater': Globe,
    openspeedtest: Gauge,
    technitium: Network,
    immich: null,
  }[app]
  const Icon = mark && !('path' in mark) ? mark : null
  return (
    <span className={'app-icon ' + app} aria-hidden="true">
      {!mark ? (
        <img src="/immich.svg" alt="" />
      ) : 'path' in mark ? (
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d={mark.path} />
        </svg>
      ) : (
        Icon && <Icon strokeWidth={1.7} />
      )}
    </span>
  )
}
function Cover({ app }: { app: AppId }) {
  return (
    <div className={'store-cover ' + app} aria-hidden="true">
      <Illustration app={app} />
      <AppIcon app={app} />
    </div>
  )
}
function containerTotal(app: AppId) {
  return app === 'immich' ? 4 : app === 'nextcloud' ? 3 : 1
}
function AppCard({ app, description }: { app: AppId; description: string }) {
  const { data, open } = useApp()
  const { name } = storeApps[app]
  const found = data.store!.existing[app]
  const active = data.store!.active === app
  return (
    <article className="panel store-card">
      <Cover app={app} />
      {found && !active && (
        <span className="badge green">
          <Check />
          {found.managed ? tr('Installiert') : tr('Vorhanden')}
        </span>
      )}
      <div className="store-copy">
        <h2>{name}</h2>
        <p>{description}</p>
        <footer>
          {active ? (
            <strong role="status">
              <LoaderCircle className="spin" />
              {msg(data.busy)}
            </strong>
          ) : (
            <>
              <button
                className="store-choice"
                onClick={() => open({ kind: 'install', app })}
                aria-haspopup="dialog"
                aria-label={found ? 'Details · ' + name : tr('{} einrichten', name)}
              >
                {found ? 'Details' : tr('Einrichten')} <ChevronRight />
              </button>
              {found?.url && !data.offline && (
                <a href={found.url} target="_blank" rel="noreferrer">
                  {tr('Öffnen')}
                  <ArrowUpRight />
                </a>
              )}
            </>
          )}
        </footer>
      </div>
    </article>
  )
}
export function AppStore() {
  const { data } = useApp()
  const [query, search] = useState('')
  const store = data.store!
  const items = catalog()
  const matches = (Object.keys(storeApps) as AppId[]).filter((app) => {
    const item = items[app]
    return (
      store.active === app ||
      [storeApps[app].name, app, ...item.services, item.description]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
  })
  return (
    <>
      <header className="page-title store-title">
        <div>
          <h1>Store</h1>
          <p>{tr('Installiere Apps mit allen benötigten Diensten auf deinem Docker-Host.')}</p>
        </div>
        <div className="search">
          <Search />
          <input
            aria-label={tr('Apps suchen')}
            placeholder={tr('Apps suchen …')}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && (
            <button className="icon" aria-label={tr('Suche löschen')} onClick={() => search('')}>
              <X />
            </button>
          )}
        </div>
      </header>
      {store.failure && (
        <div role="alert" className="notice red">
          {storeApps[store.failure.app].name} · {msg(store.failure.message)}
        </div>
      )}
      <section className="store-catalog" aria-label="Apps">
        {matches.map((app) => (
          <AppCard key={app} app={app} description={items[app].description} />
        ))}
      </section>
      {!matches.length && (
        <div className="empty panel">
          <Search />
          <h3>{tr('Keine Treffer')}</h3>
          <button className="textbtn" onClick={() => search('')}>
            {tr('Suche löschen')}
          </button>
        </div>
      )}
    </>
  )
}

function AppSummary({ app }: { app: AppId }) {
  const item = catalog()[app]
  return (
    <div className="summary store-summary">
      <AppIcon app={app} />
      <div>
        <strong>{containerCount(containerTotal(app))}</strong>
        <small>{item.services.join(' · ')}</small>
        <small className="app-description">{item.description}</small>
        <a className="store-docs" href={item.docs} target="_blank" rel="noreferrer">
          {tr('Dokumentation')} <ArrowUpRight />
        </a>
      </div>
    </div>
  )
}
function credentials(app: AppId, form: Record<string, string>) {
  const { account, password, domain } = form
  switch (app) {
    case 'openspeedtest':
      return {}
    case 'ddns-updater':
      return { ddns: ddnsValues(form) }
    case 'homeassistant':
      return { account, password, language }
    case 'vaultwarden':
      if (!vaultUrl(domain)) throw new RequestError(tr('Bitte eine HTTPS-Adresse ohne Pfad angeben.'))
      return { domain, password }
    case 'technitium': {
      const forwarders = form.forwarders.split(/[,\s]+/).filter(Boolean)
      if (!validHostname(domain)) throw new RequestError(tr('Gib einen vollständigen Servernamen ein.'))
      if (forwarders.length > 4 || forwarders.some((ip) => !validIPv4(ip)))
        throw new RequestError(tr('Gib bis zu vier IPv4-Adressen ein.'))
      return { domain, password, forwarders }
    }
    default:
      return { account, password }
  }
}

function AccessFields({ app }: { app: AppId }) {
  if (app === 'openspeedtest') return null
  if (app === 'ddns-updater') return <DdnsFields />
  if (app === 'vaultwarden')
    return (
      <>
        <label>
          {tr('HTTPS-Adresse des Tresors')}
          <input
            type="url"
            required
            name="domain"
            placeholder="https://vault.example.com"
            maxLength={300}
          />
        </label>
        <Password label={tr('Admin-Token für /admin')} minimum={12} />
        <small className="store-explain">
          {tr(
            'Richte HTTPS über einen Reverse Proxy ein. Öffne dann /admin mit deinem Token und lade dein erstes Konto ein. Öffentliche Registrierungen sind gesperrt.',
          )}
        </small>
      </>
    )
  if (app === 'technitium')
    return (
      <>
        <Password label={tr('Passwort für den Benutzer admin')} />
        <label>
          {tr('DNS-Servername')}
          <input required name="domain" defaultValue="dns.home.arpa" maxLength={253} />
        </label>
        <label>
          {tr('DNS-Weiterleitungen (optional)')}
          <input name="forwarders" placeholder="1.1.1.1, 9.9.9.9" autoComplete="off" />
        </label>
      </>
    )
  const email = app === 'immich' || app === 'nginx-proxy-manager'
  return (
    <>
      <label>
        {email ? tr('E-Mail für das Admin-Konto') : tr('Admin-Benutzername')}
        <input
          name="account"
          type={email ? 'email' : 'text'}
          placeholder={email ? tr('name@beispiel.de') : undefined}
          defaultValue={email ? undefined : 'admin'}
          required
          autoComplete="username"
          maxLength={email ? 254 : 64}
          pattern={app === 'homeassistant' ? '[a-z0-9][a-z0-9._\\-]{0,63}' : undefined}
        />
      </label>
      <Password label={tr('Passwort für') + ' ' + storeApps[app].name} />
      {app === 'homeassistant' && (
        <small className="store-explain">
          {tr(
            'Melde dich anschließend an und schließe die Einrichtung ab. Im privaten Docker-Netzwerk ist die automatische Geräteerkennung eingeschränkt. USB und Bluetooth sind nicht freigegeben.',
          )}
        </small>
      )}
    </>
  )
}

export function InstallApp({ app }: { app: AppId }) {
  const { data, run } = useApp()
  const store = data.store!
  const { name } = storeApps[app]
  const [address, setAddress] = useState(() => {
    const host = location.hostname === 'localhost' ? '127.0.0.1' : location.hostname
    return privateAddress(host) ? host : ''
  })
  const [ports, setPorts] = useState(() => {
    let candidate = storeApps[app].port
    while (store.ports.includes(candidate) && candidate < 65535) candidate++
    return { port: String(candidate), httpPort: '80', httpsPort: '443', dnsPort: '53' }
  })
  const port = Number(ports.port)
  const requested: AppPorts =
    app === 'nginx-proxy-manager'
      ? { app, port, httpPort: Number(ports.httpPort), httpsPort: Number(ports.httpsPort) }
      : app === 'technitium'
        ? { app, port, dnsPort: Number(ports.dnsPort) }
        : { app, port }
  function portInput(key: keyof typeof ports, label: string, min = 1024) {
    return (
      <label>
        {label}
        <input
          type="number"
          required
          name={key}
          min={min}
          max="65535"
          value={ports[key]}
          onChange={(e) => setPorts({ ...ports, [key]: e.target.value })}
        />
      </label>
    )
  }
  const conflict = portConflict(store, requested)
  const invalidPort = (
    [
      ['httpPort', 80],
      ['httpsPort', 443],
      ['dnsPort', 53],
    ] as const
  ).some(([field, standard]) => {
    const value = Number(ports[field])
    return value > 0 && value < 1024 && value !== standard
  })
  const problem = data.offline
    ? tr('Docker ist nicht erreichbar.')
    : store.active || data.busy
      ? tr('Bitte warte, bis der laufende Auftrag abgeschlossen ist.')
      : conflict
        ? tr('Port {} ist bereits belegt.', String(conflict))
        : invalidPort
          ? tr('Wähle den Standardport oder einen Port ab 1024.')
          : address && !privateAddress(address)
            ? tr('Gib eine private IPv4-Adresse oder 127.0.0.1 ein.')
            : ''
  const options = useStorage(store, app)
  const simple = app === 'openspeedtest'
  const ddns = app === 'ddns-updater'
  const found = store.existing[app]
  if (found)
    return (
      <Modal title={name}>
        <AppSummary app={app} />
        {!!found.mounts?.length && (
          <section className="store-mounted">
            <h3>{tr('Speicherorte')}</h3>
            {found.mounts.map((mount) => (
              <div key={mount.service + ':' + mount.destination}>
                <small>
                  {mount.service} · {mount.destination}
                </small>
                <code>{mount.source}</code>
              </div>
            ))}
          </section>
        )}
        <footer>
          <a className="secondary" href={link('containers', found.managed ? app : found.name)}>
            <Boxes />
            {tr('Container anzeigen')}
          </a>
          {found.url && !data.offline && (
            <a className="primary" href={found.url} target="_blank" rel="noreferrer">
              {tr('Öffnen')} <ArrowUpRight />
            </a>
          )}
        </footer>
      </Modal>
    )
  const network = (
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
      {portInput(
        'port',
        app === 'nginx-proxy-manager' || app === 'technitium' ? tr('Admin-Port') : 'Port',
      )}
      <small>
        {address === '127.0.0.1'
          ? tr('Lokaler HTTP-Zugriff auf dem Docker-Host.')
          : tr('HTTP im Heimnetz. Für externen Zugriff brauchst du einen HTTPS-Reverse-Proxy.')}
      </small>
    </div>
  )
  return (
    <Modal title={tr('{} einrichten', name)}>
      <AppSummary app={app} />
      <Form
        label={tr('Installieren')}
        disabled={!!problem || options.scanning || options.invalid}
        submit={(form) =>
          run('store/install', {
            address,
            ...requested,
            ...credentials(app, form),
            storage: options.storage,
            restart: form.restart,
            timeZone: form.timeZone || undefined,
            cpu: form.cpu ? Number(form.cpu) : undefined,
            memory: form.memory ? Number(form.memory) : undefined,
          })
        }
      >
        <div className={'store-setup' + (simple ? ' compact' : '')}>
          <section className="store-access">
            <h3>
              <Server />
              {tr('Zugang und Netzwerk')}
            </h3>
            <AccessFields app={app} />
            {!ddns && network}
            {(app === 'nextcloud' || app === 'immich') && (
              <small className="store-explain">
                {tr(
                  'Jede Installation erhält einen eigenen Ordner oder eigene Volumes, ein privates Netzwerk und ein zufälliges Datenbankpasswort.',
                )}
              </small>
            )}
            {app === 'immich' && (
              <small>{tr('Plane mindestens 6 GB RAM und zwei CPU-Kerne ein.')}</small>
            )}
            {simple && (
              <small className="store-explain">
                {tr('Der Geschwindigkeitstest benötigt weder ein Konto noch dauerhaften Speicher.')}
              </small>
            )}
          </section>
          {!simple && (
            <div className="store-access">
              {app === 'nginx-proxy-manager' && (
                <>
                  <div className="store-pair">
                    {portInput('httpPort', 'HTTP', 80)}
                    {portInput('httpsPort', 'HTTPS', 443)}
                  </div>
                  <small>
                    {tr(
                      'Für eingehende Anfragen sind 80 und 443 vorgesehen. DockOttr ändert keine Routerfreigaben.',
                    )}
                  </small>
                </>
              )}
              {app === 'technitium' && (
                <>
                  {portInput('dnsPort', tr('DNS-Port (TCP und UDP)'), 53)}
                  <small>
                    {tr(
                      'Die meisten Geräte verwenden Port 53. Die DNS-Einstellungen im Heimnetz bleiben unverändert.',
                    )}
                  </small>
                </>
              )}
              {ddns && (
                <>
                  {network}
                  <small className="store-explain">
                    {tr(
                      'Zugangsdaten liegen in config.json im gewählten Speicher. Prüfe den ersten DNS-Abgleich in der App.',
                    )}
                  </small>
                </>
              )}
              <StorageFields app={app} options={options} />
            </div>
          )}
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
