export const minPasswordLength = 8

export type Start = { time: string; date: string; timeZone: string }
export type Policy = { minutes: number; auto: boolean; start?: Start }
export type Rule = Policy & {
  id: string
  kind: 'container' | 'group' | 'folder' | 'match'
  folderId?: string
  name: string
  members: string[]
  updates?: 'allowed' | 'running' | 'blocked'
}
export type Folder = { id: string; name: string; members: string[] }
export type FolderView = { folders: Folder[]; error: string }
export type Settings = { defaults: Policy; rules: Rule[]; runningOnly: boolean }
export const defaults: Settings = {
  defaults: { minutes: 360, auto: false },
  rules: [],
  runningOnly: true,
}
// Persist only the reference. Resolve names and membership from the current
// inventory, including for the preview of an unsaved rule.
export function withFolders(config: Settings, view: FolderView) {
  const folders = new Map(view.folders.map((f) => [f.id, f]))
  const rules = config.rules.map((r) => {
    if (r.kind !== 'folder') return r
    const folder = folders.get(r.folderId || '')
    return { ...r, name: folder?.name ?? r.name, members: folder?.members ?? [] }
  })
  return { ...config, rules, folderError: rules.some((r) => r.kind === 'folder') && !!view.error }
}
export function applies(rule: Rule, name: string) {
  switch (rule.kind) {
    case 'container':
      return rule.name === name
    case 'folder':
    case 'group':
      return rule.members.includes(name)
    case 'match':
      return name.toLowerCase().includes(rule.name.toLowerCase())
  }
}
export function matchingRule(settings: Settings, name: string) {
  for (const kind of ['container', 'group', 'folder', 'match']) {
    const rule = settings.rules.find((r) => r.kind === kind && applies(r, name))
    if (rule) return rule
  }
}
export function restriction(
  settings: Settings & { folderError?: boolean },
  name: string,
  state: string,
  automatic: boolean,
) {
  const rule = matchingRule(settings, name)
  if (settings.folderError && rule?.kind !== 'container' && rule?.kind !== 'group')
    return 'FolderView2 ist nicht lesbar. Updates pausieren, bis die Ordnerregeln geprüft werden können.'
  if (rule?.updates === 'blocked')
    return 'Updates sind durch die Prüfregel gesperrt. Die Prüfung bleibt unabhängig davon möglich.'
  if (
    automatic &&
    state !== 'running' &&
    (settings.runningOnly !== false || rule?.updates === 'running')
  )
    return 'Auto-Updates sind auf laufende Container beschränkt.'
  return ''
}
export function resolve(settings: Settings, name: string, self = false) {
  const rule = matchingRule(settings, name)
  const { minutes, auto, start } = rule ?? settings.defaults
  return {
    minutes,
    start,
    auto: auto && minutes > 0 && rule?.updates !== 'blocked' && (!self || rule?.kind === 'container'),
    source: rule?.id ?? '',
  }
}
export function autoEnabled(config: Settings, c: { name: string; self?: boolean }) {
  return resolve(config, c.name, c.self).auto
}
// A queued installation belongs to the schedule that initiated its check.
export function autoStillAllowed(config: Settings, c: Container) {
  const current = resolve(config, c.name, c.self)
  return (
    c.auto &&
    current.auto &&
    current.source === c.source &&
    current.minutes === c.minutes &&
    current.start?.time === c.start?.time &&
    current.start?.date === c.start?.date &&
    current.start?.timeZone === c.start?.timeZone &&
    !restriction(config, c.name, c.state, true)
  )
}
export const services = ['Discord', 'ntfy', 'Gotify', 'Telegram'] as const
export const notificationEvents = [
  'available',
  'checkFailed',
  'autoUpdated',
  'autoFailed',
  'manualUpdated',
  'manualFailed',
  'healthFailed',
  'healthRestored',
] as const
export type NotificationEvent = (typeof notificationEvents)[number]
export const eventLabels = {
  healthFailed: 'Container gestört',
  healthRestored: 'Container wieder bereit',
  available: 'Update verfügbar',
  checkFailed: 'Prüfung fehlgeschlagen',
  autoUpdated: 'Automatisch aktualisiert',
  autoFailed: 'Automatisches Update fehlgeschlagen',
  manualUpdated: 'Manuell aktualisiert',
  manualFailed: 'Manuelles Update fehlgeschlagen',
} as const satisfies Record<NotificationEvent, string>
export type Channel = {
  id: string
  service: (typeof services)[number]
  name: string
  enabled: boolean
  language?: 'en' | 'de'
  events: NotificationEvent[]
  url: string
  target: string
  secret: string
}
export type PublicChannel = Omit<Channel, 'secret' | 'url'>
export type User = { id: number; name: string; role: 'admin' | 'viewer' }
export type Session = { setup: boolean; restricted: boolean; user: User | null }
export type Check = {
  status: 'current' | 'available' | 'error' | 'fixed' | 'pending'
  time: number
  digest: string
  detail: string
}
export const parallelUpdates = 3
export type UpdatePhase = 'queued' | 'checking' | 'installing'
export type UpdateTarget = { id: string; digest: string }
export type Container = Check &
  ReturnType<typeof resolve> & {
    nextCheck?: number | null
    id: string
    name: string
    folderLabel?: string
    icon?: string
    image: string
    imageId: string
    state: string
    blocked: string
    self?: boolean
    technicalBlock?: string
    updatePhase?: UpdatePhase
    autoPaused?: boolean
    local: string
  }
export type EventItem = {
  id: number
  time: number
  level: 'error' | 'success' | 'info'
  kind: NotificationEvent | 'updated' | 'updateFailed' | 'checked' | 'other'
  message: string
  containerName?: string | null
  image?: string | null
}
export function isInstalledUpdate(e: EventItem) {
  return e.kind === 'autoUpdated' || e.kind === 'manualUpdated' || e.kind === 'updated'
}
export const historyFilters = {
  all: 'Alle Ereignisse',
  installed: 'Ausgeführte Updates',
  autoUpdated: 'Automatisch aktualisiert',
  manualUpdated: 'Manuell aktualisiert',
  updateFailed: 'Fehlgeschlagene Updates',
  available: 'Neue Updates gefunden',
  checked: 'Prüfungen',
  error: 'Alle Fehler',
  success: 'Alle Erfolge',
  info: 'Alle Hinweise',
} as const
export type HistoryFilter = keyof typeof historyFilters
export const historyLimit = 10000
export type HistoryPage = {
  entries: EventItem[]
  total: number
  matches: number
  page: number
  pages: number
}
export const storeApps = {
  nextcloud: { name: 'Nextcloud', port: 8081, internal: 80 },
  immich: { name: 'Immich', port: 2283, internal: 2283 },
  'nginx-proxy-manager': { name: 'Nginx Proxy Manager', port: 8181, internal: 81 },
  vaultwarden: { name: 'Vaultwarden', port: 8082, internal: 80 },
  homeassistant: { name: 'Home Assistant', port: 8123, internal: 8123 },
  openspeedtest: { name: 'OpenSpeedTest', port: 3000, internal: 3000 },
  'ddns-updater': { name: 'DDNS Updater', port: 8000, internal: 8000 },
  technitium: { name: 'Technitium DNS Server', port: 5380, internal: 5380 },
}
export type AppId = keyof typeof storeApps
export const dnsProviders = {
  cloudflare: 'Cloudflare',
  duckdns: 'DuckDNS',
  strato: 'STRATO',
  ionos: 'IONOS',
  hetznercloud: 'Hetzner Cloud',
  netcup: 'netcup',
  noip: 'No-IP',
  ipv64: 'IPv64',
  desec: 'deSEC',
}
export type DnsProvider = keyof typeof dnsProviders
export function validHostname(name: string) {
  return (
    name.length <= 253 &&
    name.includes('.') &&
    !/^([0-9]+\.)+[0-9]+$/.test(name) &&
    name.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
  )
}
export function vaultUrl(value: string) {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      validHostname(url.hostname) &&
      !url.username &&
      !url.password &&
      (value === url.origin || value === url.origin + '/')
    )
  } catch {
    return false
  }
}
export function storageKinds(app: AppId): (keyof AppStorage)[] {
  if (app === 'openspeedtest') return []
  return app === 'immich' || app === 'nextcloud' ? ['media', 'config', 'postgres'] : ['config']
}
export type AppPorts = { port: number } & (
  | { app: 'nginx-proxy-manager'; httpPort: number; httpsPort: number }
  | { app: 'technitium'; dnsPort: number }
  | { app: Exclude<AppId, 'nginx-proxy-manager' | 'technitium'> }
)
export function appBindings(ports: AppPorts) {
  const { app } = ports
  const bindings = [{ internal: storeApps[app].internal, port: ports.port, protocol: 'tcp' }]
  if (app === 'nginx-proxy-manager') {
    bindings.push({ internal: 80, port: ports.httpPort, protocol: 'tcp' })
    bindings.push({ internal: 443, port: ports.httpsPort, protocol: 'tcp' })
  }
  if (app === 'technitium') {
    for (const protocol of ['tcp', 'udp']) bindings.push({ internal: 53, port: ports.dnsPort, protocol })
  }
  return bindings
}
export function portConflict(store: StoreState, ports: AppPorts) {
  const seen = new Set<string>()
  for (const { port, protocol } of appBindings(ports)) {
    const key = port + '/' + protocol
    const used = protocol === 'tcp' ? store.ports : store.udpPorts
    if (seen.has(key) || used.includes(port)) return port
    seen.add(key)
  }
}
export type StoreDrive = {
  path: string
  filesystem: string
  free: number
  total: number
}
export type StorageTarget = { root: string; folder?: string }
export type AppStorage = Partial<Record<'media' | 'config' | 'postgres', StorageTarget>>
export function storageTargets(store: StoreState, storage?: AppStorage): Required<AppStorage> {
  return {
    media: storage?.media ?? { root: store.media },
    config: storage?.config ?? { root: store.root },
    postgres: storage?.postgres ?? { root: '' },
  }
}
export function validFolder(folder: string) {
  return (
    folder.length <= 160 &&
    folder
      .split('/')
      .every(
        (part) =>
          !!part && part === part.trim() && !part.startsWith('.') && !/[:\\\x00-\x1f\x7f]/.test(part),
      )
  )
}
export function storageBase({ root, folder }: StorageTarget) {
  return root.replace(/\/+$/, '') + (folder ? '/' + folder : '')
}
export function databaseDrive(drive: StoreDrive) {
  return (
    ['ext4', 'xfs', 'btrfs', 'zfs'].includes(drive.filesystem) &&
    !/^\/mnt\/user0?(\/|$)/.test(drive.path)
  )
}
export type StoreState = {
  ports: number[]
  udpPorts: number[]
  root: string
  media: string
  roots: string[]
  drives?: StoreDrive[]
  existing: Partial<
    Record<
      AppId,
      {
        name: string
        managed: boolean
        url?: string
        mounts?: { service: string; source: string; destination: string }[]
      }
    >
  >
  active?: AppId
  failure?: { app: AppId; message: string }
}
export function validIPv4(ip: string) {
  const octets = ip.split('.')
  return octets.length === 4 && octets.every((s) => /^(0|[1-9]\d{0,2})$/.test(s) && +s <= 255)
}
export function privateAddress(ip: string) {
  if (!validIPv4(ip)) return false
  const [a, b] = ip.split('.').map(Number)
  return ip === '127.0.0.1' || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}
export type Snapshot = {
  store?: StoreState
  folderView: FolderView
  containers: Container[]
  settings: Settings
  events: EventItem[]
  busy: string
  installing: boolean
  checking: boolean
  restarting: boolean
  offline: boolean
  channels: PublicChannel[]
  users: User[]
}

export const operations = {
  start: 'Starten',
  stop: 'Stoppen',
  restart: 'Neu starten',
  pause: 'Pausieren',
  unpause: 'Fortsetzen',
} as const
export type Operation = keyof typeof operations
export function allowedActions(state: string): Operation[] {
  if (state === 'running') return ['pause', 'restart', 'stop']
  if (state === 'paused') return ['unpause']
  if (state === 'created' || state === 'exited') return ['start']
  if (state === 'restarting') return ['stop']
  return []
}
export type LogLine = { stream: 'stdout' | 'stderr' | 'tty'; text: string }
export const metrics = {
  cpu: ['CPU', '%'],
  ram: ['RAM aktiv', 'B'],
  rx: ['Download', 'B/s'],
  tx: ['Upload', 'B/s'],
  read: ['Lesen', 'B/s'],
  write: ['Schreiben', 'B/s'],
  size: ['Beschreibbare Schicht', 'B'],
  memory: ['RAM gesamt', 'B'],
  cache: ['Dateicache', 'B'],
  anon: ['Anonymer RAM', 'B'],
  shared: ['Shared Memory', 'B'],
  swap: ['Swap', 'B'],
  drops: ['Verworfene Pakete', '/s'],
  errors: ['Netzwerkfehler', '/s'],
  packets: ['Pakete', '/s'],
  latency: ['I/O-Latenz', 'ms'],
  gpu: ['GPU', '%'],
  vram: ['Grafikspeicher', 'B'],
  temp: ['GPU-Temperatur', '°C'],
  up: ['Laufzeitanteil', '%'],
  healthy: ['Healthcheck bestanden', '%'],
} as const
export type Metric = keyof typeof metrics
export type Values = Partial<Record<Metric, number>>
// [sum, observations, minimum, maximum, time of maximum, integrated counter delta]
export type Stat = [number, number, number, number, number, number]
export type Bucket = { t: number; values: Partial<Record<Metric, Stat>> }
export type Sample = { name: string; values: Values; totals?: Values }
export type Port = { IP?: string; PrivatePort: number; PublicPort?: number; Type: string }
export type Network = { name: string; driver: string; subnets: string[]; internal: boolean }
export type Runtime = Sample & {
  id: string
  state: string
  health?: string
  started?: number
  restarts?: number
  exit?: number
  oom?: boolean
  mode: string
  addresses: { name: string; ip: string; v6: string }[]
  ports: Port[]
  control: boolean
  error?: string
  limit?: number
  sampled?: number
}
export type Live = {
  time: number
  interval: number
  rows: Runtime[]
  networks: Network[]
  devices: Sample[]
  warnings: string[]
}
export type StartRecord = { start: number; ready: number }
export type Series = {
  from: number
  until: number
  step: number
  points: Bucket[]
  starts: StartRecord[]
}
