import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'
import {
  appBindings,
  databaseDrive,
  portConflict,
  storageKinds,
  validHostname,
  vaultUrl,
  minPasswordLength,
  privateAddress,
  storageTargets,
  storeApps,
  validFolder,
  type AppId,
  type StoreState,
} from '../shared.ts'
import type { Engine, Listed } from './docker.ts'
import { checkDnsWeb, ddnsSchema, ddnsConfig, writeDnsConfig } from './ddns.ts'
import { services, type Service, createOwner } from './templates.ts'
import { isSelf } from './docker.ts'
import { scanDrives } from './drives.ts'
import { get, log, Problem, set } from './store.ts'

const address = z
  .string()
  .trim()
  .refine(privateAddress, 'Bitte die private IPv4-Adresse des Docker-Hosts eingeben.')
const target = z
  .strictObject({
    root: z
      .string()
      .max(512)
      .refine((path) => !path || validRoot(path)),
    folder: z.string().refine(validFolder).optional(),
  })
  .refine(({ root, folder }) => !!root || !folder)
function validRoot(path: string) {
  return (
    path.startsWith('/') &&
    path !== '/' &&
    !/[:\\\x00-\x1f\x7f]/.test(path) &&
    path
      .slice(1)
      .split('/')
      .every((part) => part && part !== '.' && part !== '..')
  )
}
const options = {
  storage: z
    .strictObject({ media: target.optional(), config: target.optional(), postgres: target.optional() })
    .optional(),
  restart: z.enum(['unless-stopped', 'always', 'on-failure', 'no']).optional(),
  cpu: z.number().min(0.25).max(256).multipleOf(0.25).optional(),
  memory: z.int().min(512).max(1048576).optional(),
  timeZone: z
    .string()
    .max(100)
    .refine((zone) => zone === 'UTC' || Intl.supportedValuesOf('timeZone').includes(zone))
    .optional(),
  address,
  port: z.int().min(1024).max(65535),
}
const password = z
  .string()
  .min(minPasswordLength)
  .max(256)
  .regex(/^[^\0\r\n]+$/)
const email = z.email('Bitte eine gültige E-Mail-Adresse eingeben.').max(254)
const single = { ...options, storage: z.strictObject({ config: target.optional() }).optional() }
const listener = z.int().min(1024).max(65535)
export const installSchema = z.discriminatedUnion('app', [
  z.strictObject({
    ...options,
    app: z.literal('nextcloud'),
    // The image passes the password as a separate argument to occ maintenance:install.
    password: password.refine(
      (value) => !value.startsWith('-'),
      'Bitte für Nextcloud ein Passwort wählen, das nicht mit einem Bindestrich beginnt.',
    ),
    account: z
      .string()
      .trim()
      .regex(
        /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/,
        'Benutzername mit bis zu 64 Zeichen wählen. Erlaubt sind Buchstaben, Zahlen, Punkt, Unterstrich und Bindestrich.',
      ),
  }),
  z.strictObject({
    ...options,
    app: z.literal('immich'),
    account: email,
    password,
  }),
  z.strictObject({
    ...single,
    app: z.literal('nginx-proxy-manager'),
    account: email,
    password: password.refine(
      (value) => Buffer.byteLength(value) <= 72,
      'Bitte maximal 72 Bytes für das Proxy-Passwort verwenden.',
    ),
    httpPort: z.union([z.literal(80), listener]),
    httpsPort: z.union([z.literal(443), listener]),
  }),
  z.strictObject({
    ...single,
    app: z.literal('vaultwarden'),
    domain: z.string().max(300).refine(vaultUrl, 'Bitte eine HTTPS-Adresse ohne Pfad angeben.'),
    password: password.refine(
      (value) => value.length >= 12 && value.trim() === value,
      'Bitte mindestens 12 Zeichen ohne äußere Leerzeichen verwenden.',
    ),
  }),
  z.strictObject({
    ...single,
    app: z.literal('homeassistant'),
    account: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/),
    password,
    language: z.enum(['de', 'en']).default('en'),
  }),
  z.strictObject({
    ...options,
    app: z.literal('openspeedtest'),
    storage: z.strictObject({}).optional(),
  }),
  z.strictObject({
    ...single,
    app: z.literal('ddns-updater'),
    ddns: ddnsSchema,
  }),
  z.strictObject({
    ...single,
    app: z.literal('technitium'),
    password,
    domain: z.string().trim().toLowerCase().refine(validHostname),
    dnsPort: z.union([z.literal(53), listener]),
    forwarders: z.array(z.ipv4()).max(4).optional(),
  }),
])
export type AppInstall = z.infer<typeof installSchema>
const appLabel = 'io.dockottr.app'
const vaultLabel = 'io.dockottr.vault-url'
const installLabel = 'io.dockottr.install'
const repositories: Record<AppId, RegExp> = {
  'nginx-proxy-manager': /^(?:jc21|nginxproxymanager)\/nginx-proxy-manager$/,
  vaultwarden: /^(?:vaultwarden\/server|dani-garcia\/vaultwarden)$/,
  homeassistant: /^(?:home-assistant|homeassistant|linuxserver)\/home-?assistant$/,
  openspeedtest: /^openspeedtest\/latest$/,
  'ddns-updater': /^(?:qdm12|qmcgaw)\/ddns-updater$/,
  technitium: /^technitium\/dns-server$/,
  nextcloud: /^(?:nextcloud|nextcloud\/(?:all-in-one|aio-nextcloud)|linuxserver\/nextcloud)$/,
  immich: /^(?:immich-app\/immich-server|imagegenius\/immich)$/,
}
function matches(c: Listed, app: AppId) {
  const repository = c.Image.toLowerCase()
    .split(/[:@]/)[0]
    .replace(/^(?:docker.io\/|ghcr.io\/|lscr.io\/)/, '')
    .replace(/^library\//, '')
  return repositories[app].test(repository) || c.Names.includes('/' + app)
}
export function inventory(all: Listed[]): StoreState {
  const unraid = all.some((c) => c.Labels?.['net.unraid.docker.managed'] === 'dockerman')
  const normalize = (path: string) => path.replace(/\/+$/, '') || (path ? '/' : '')
  const root = normalize(process.env.STORE_ROOT ?? (unraid ? '/mnt/user/docker' : ''))
  const media = normalize(process.env.STORE_MEDIA_ROOT ?? root)
  const extra = (process.env.STORE_DRIVES ?? '').split(':').map((path) => normalize(path.trim()))
  const roots = [...new Set([root, media, ...extra].filter(validRoot))]
  const ports = new Set<number>()
  const udpPorts = new Set<number>()
  for (const c of all)
    for (const p of c.Ports ?? []) {
      if (p.PublicPort && p.Type === 'tcp') ports.add(p.PublicPort)
      if (p.PublicPort && p.Type === 'udp') udpPorts.add(p.PublicPort)
    }
  const existing: StoreState['existing'] = {}
  for (const app of Object.keys(storeApps) as AppId[]) {
    const managed = all.filter((c) => c.Labels?.[appLabel] === app)
    const main = managed.find((c) => c.Names.includes('/' + app))
    const found = main || managed[0] || all.find((c) => matches(c, app))
    if (!found) continue
    const port = main?.Ports?.find((p) => p.Type === 'tcp' && p.PrivatePort === storeApps[app].internal)
    const vault = main?.Labels?.[vaultLabel]
    const url =
      main?.State === 'running' && port?.IP && privateAddress(port.IP) && port.PublicPort
        ? app === 'vaultwarden'
          ? vault && vaultUrl(vault)
            ? vault
            : undefined
          : 'http://' + port.IP + ':' + port.PublicPort
        : undefined
    existing[app] = { name: found.Names[0].slice(1), managed: !!main, url }
    // Report the actual generated directories and volume names for this installation only.
    const key = main?.Labels?.[installLabel]
    if (key) {
      existing[app].mounts = managed
        .filter((c) => c.Labels?.[installLabel] === key && c.Labels['io.dockottr.helper'] !== 'true')
        .flatMap((c) =>
          (c.Mounts ?? []).flatMap((mount) => {
            const source =
              mount.Type === 'volume' ? mount.Name : mount.Type === 'bind' ? mount.Source : undefined
            return source
              ? [{ service: c.Names[0].slice(1), source, destination: mount.Destination }]
              : []
          }),
        )
    }
  }
  return { root, media, roots, ports: [...ports], udpPorts: [...udpPorts], existing }
}
export function checkInstall(state: StoreState, input: AppInstall) {
  if (state.existing[input.app])
    throw new Problem(storeApps[input.app].name + ' ist bereits vorhanden.', 409)
  const conflict = portConflict(state, input)
  if (conflict) throw new Problem('Port ' + conflict + ' ist bereits belegt.', 409)
  const defaults = storageTargets(state)
  for (const dir of storageKinds(input.app).map((kind) => defaults[kind].root))
    if (dir && !validRoot(dir))
      throw new Problem('Bitte STORE_ROOT und STORE_MEDIA_ROOT auf dem Server prüfen.')
  for (const [kind, target] of selectedStorage(state, input)) {
    if (!target.root) continue
    const drive = state.drives?.find((d) => d.path === target.root)
    if (kind === 'postgres' && (!drive || !databaseDrive(drive)))
      throw new Problem('Wähle für PostgreSQL ein lokales Laufwerk oder ein Docker-Volume.')
    if (!drive && !state.roots.includes(target.root))
      throw new Problem('Speicherort nicht verfügbar. Bitte die Laufwerke erneut erkennen.', 409)
    if (drive && !drive.free)
      throw new Problem('Auf dem gewählten Laufwerk ist kein Speicherplatz frei.')
  }
}

function selectedStorage(state: StoreState, input: AppInstall) {
  const targets = storageTargets(state, input.storage)
  return storageKinds(input.app).map((kind) => [kind, targets[kind]] as const)
}

// A browser can select an approved base, never a Docker bind specification.
// Recheck live mounts after image downloads before creating any app resources.
async function installStorage(api: Engine, rows: Listed[], input: AppInstall) {
  const state = inventory(rows)
  const selected = selectedStorage(state, input)
    .filter(([kind, value]) => value.root && (kind === 'postgres' || !state.roots.includes(value.root)))
    .map(([, { root, folder }]) => ({ root, folder: folder ? folder + '/' + input.app : input.app }))
  if (selected.length) state.drives = await scanDrives(api, rows, selected)
  checkInstall(state, input)
  return state
}

type Installation = { app: AppId; key: string; network: string; ids: string[]; creating?: string }
const pending = () => get<Installation | null>('appInstall', null)

// Only discard resources created by this installation. Never prune images,
// named volumes or host directories, including after an interrupted request.
async function rollback(api: Engine, job: Installation) {
  const live = await api.list()
  // Docker may have created a container even when we lost the POST response.
  const unfinished = live.find(
    (c) =>
      job.creating &&
      c.Names.includes('/' + job.creating) &&
      c.Labels?.[installLabel] === job.key &&
      c.Labels?.[appLabel] === job.app,
  )
  const ids = unfinished ? [...job.ids, unfinished.Id] : [...job.ids]
  for (const id of ids.reverse()) {
    const current = live.find((c) => c.Id === id)
    if (!current) continue
    if (current.Labels?.[installLabel] !== job.key) throw new Problem('Containerkennung geändert.')
    if (current.State === 'running') await api.stop(id)
    await api.discard(id)
  }
  try {
    await api.removeNetwork(job.network)
  } catch (e) {
    if (!(e instanceof Problem && e.status === 404)) throw e
  }
  set('appInstall', null)
}
export async function recoverInstall(api: Engine) {
  const job = pending()
  if (!job) return
  await rollback(api, job)
  log(
    'info',
    storeApps[job.app].name + ' · Unterbrochene Installation zurückgesetzt. Speicher bleibt erhalten.',
  )
}

async function ready(api: Engine, id: string, name: string, once = false) {
  const limit = Date.now() + 300000
  do {
    const { State, RestartCount } = await api.inspect(id)
    if (once && State.Status === 'exited' && State.ExitCode === 0) return
    if (!State.Running || RestartCount || State.Health?.Status === 'unhealthy')
      throw new Problem(name + ' · Start fehlgeschlagen.')
    if (!once && State.Health?.Status === 'healthy') return
    await wait(1500)
  } while (Date.now() < limit)
  throw new Problem(name + ' · Zeitüberschreitung beim Start.')
}

export async function installApp(api: Engine, input: AppInstall, progress: (step: string) => void) {
  if (pending()) throw new Problem('Unterbrochene Installation prüfen. DockOttr neu starten.')
  const { app, address } = input
  const key = randomBytes(10).toString('hex')
  const initial = await api.list()
  const state = await installStorage(api, initial, input)
  const { dependencies, web } = await services(input, state, key)
  const all = [...dependencies, web]
  function checkNames(rows: Listed[]) {
    for (const service of all)
      if (rows.some((c) => c.Names.includes('/' + service.name)))
        throw new Problem('Containername „' + service.name + '“ ist bereits belegt.')
  }
  checkNames(initial)
  for (const [index, service] of all.entries()) {
    progress('Lade Image ' + (index + 1) + ' von ' + all.length + ' · ' + service.name)
    await api.pull(service.image)
  }
  const helperImage = initial.find(isSelf)?.ImageID
  if (app === 'ddns-updater' && !helperImage) {
    progress('Lade Einrichtungshilfe')
    await api.pull('node:24-alpine')
  }
  progress('Prüfe Netzwerk und Port')
  const current = await api.list()
  const refreshed = await installStorage(api, current, input)
  if (refreshed.root !== state.root || refreshed.media !== state.media)
    throw new Problem('Speicherort nicht verfügbar. Bitte die Laufwerke erneut erkennen.', 409)
  checkNames(current)
  const network = 'dockottr-' + app + '-' + key
  const labels = { [appLabel]: app, [installLabel]: key }
  const { Id } = await api.createNetwork(
    network,
    labels,
    input.app === 'ddns-updater' && input.ddns.family !== 'ipv4',
  )
  const job: Installation = { app, key, network: Id, ids: [] }
  async function start(name: string, config: object) {
    job.creating = name
    set('appInstall', job)
    const { Id } = await api.create(name, config)
    delete job.creating
    job.ids.push(Id)
    set('appInstall', job)
    await api.start(Id)
    return Id
  }
  async function dnsHelper(task: 'config' | 'probe', container?: string) {
    if (input.app !== 'ddns-updater') return
    const helper = await start(network + '-' + task, {
      Image: helperImage || 'node:24-alpine',
      User: container ? '1000:1000' : '0:0',
      Entrypoint: ['node', '--input-type=module', '-e', container ? checkDnsWeb : writeDnsConfig],
      Env: container ? [] : ['SETTINGS=' + ddnsConfig(input.ddns)],
      Labels: { ...labels, 'io.dockottr.helper': 'true', 'io.dockottr.self': 'false' },
      Healthcheck: { Test: ['NONE'] },
      HostConfig: {
        NetworkMode: container ? 'container:' + container : 'none',
        LogConfig: { Type: 'none' },
        ReadonlyRootfs: true,
        CapDrop: ['ALL'],
        CapAdd: container ? [] : ['CHOWN'],
        SecurityOpt: ['no-new-privileges:true'],
        Binds: container ? [] : [web.binds![0].split(':')[0] + ':/seed'],
      },
    })
    await ready(api, helper, 'DDNS Updater', true)
    await api.discard(helper)
  }
  async function launch(service: Service, setup = false) {
    const publish = !setup && service === web
    const bindings = publish ? appBindings(input) : []
    const ports = bindings.map(
      ({ internal, protocol, port }) =>
        [internal + '/' + protocol, [{ HostIp: address, HostPort: String(port) }]] as const,
    )
    const env = [...(service.env || [])]
    if (input.timeZone) env.push('TZ=' + input.timeZone)
    if (setup && input.app === 'technitium') env.push('DNS_SERVER_ADMIN_PASSWORD=' + input.password)
    if (setup && input.app === 'nextcloud')
      env.push(
        'NEXTCLOUD_ADMIN_USER=' + input.account,
        'NEXTCLOUD_ADMIN_PASSWORD=' + input.password,
        'NEXTCLOUD_TRUSTED_DOMAINS=' + address,
      )
    const id = await start(setup ? network + '-setup' : service.name, {
      Image: service.image,
      Env: env,
      Labels: setup
        ? { ...labels, 'io.dockottr.helper': 'true' }
        : input.app === 'vaultwarden'
          ? { ...labels, [vaultLabel]: new URL(input.domain).origin }
          : labels,
      Healthcheck: {
        Test: service.probe ? ['CMD', ...service.probe] : undefined,
        Interval: 30e9,
        StartInterval: 3e9,
        StartPeriod: 180e9,
        Timeout: 10e9,
        Retries: 3,
      },
      ExposedPorts: publish ? Object.fromEntries(ports.map(([key]) => [key, {}])) : undefined,
      HostConfig: {
        NetworkMode: network,
        Binds: service.binds,
        ShmSize: service.shm,
        RestartPolicy: { Name: setup ? 'no' : (input.restart ?? 'unless-stopped') },
        NanoCpus: service === web && input.cpu ? input.cpu * 1e9 : undefined,
        Memory: service === web && input.memory ? input.memory * 1024 ** 2 : undefined,
        LogConfig: setup ? { Type: 'none' } : undefined,
        PortBindings: publish ? Object.fromEntries(ports) : undefined,
      },
    })
    if (app === 'ddns-updater') {
      await dnsHelper('probe', id)
      const current = await api.inspect(id)
      if (!current.State.Running || current.RestartCount)
        throw new Problem('DDNS Updater · Start fehlgeschlagen.')
    } else await ready(api, id, service.name)
    return id
  }
  try {
    set('appInstall', job)
    for (const service of dependencies) {
      progress('Starte ' + service.name)
      await launch(service)
    }
    if (input.app === 'ddns-updater') {
      progress('Schreibe DNS-Konfiguration')
      await dnsHelper('config')
    }
    const owner = createOwner(input)
    if (owner || app === 'nextcloud' || app === 'technitium') {
      progress('Richte Admin-Konto ein')
      const setup = await launch(web, true)
      if (owner) {
        const helper = await start(network + '-admin', {
          Image: web.image,
          Entrypoint: owner.entrypoint,
          Env: ['ACCOUNT=' + JSON.stringify(owner.account)],
          Labels: { ...labels, 'io.dockottr.helper': 'true' },
          HostConfig: { NetworkMode: 'container:' + setup, LogConfig: { Type: 'none' } },
        })
        await ready(api, helper, storeApps[app].name, true)
        await api.discard(helper)
      }
      await api.stop(setup)
      await api.discard(setup)
    }
    progress('Prüfe Weboberfläche')
    await launch(web)
    set('appInstall', null)
  } catch (e) {
    try {
      await rollback(api, job)
    } catch {
      throw new Problem(
        'Aufräumen fehlgeschlagen. ' + network + ' in Docker prüfen und DockOttr neu starten.',
      )
    }
    throw e
  }
}
