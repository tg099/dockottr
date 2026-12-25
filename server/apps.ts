import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'
import {
  databaseDrive,
  minPasswordLength,
  privateAddress,
  storageBase,
  storageTargets,
  storeApps,
  validFolder,
  type AppId,
  type StoreState,
} from '../shared.ts'
import type { Engine, Listed } from './docker.ts'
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
  password: z
    .string()
    .min(minPasswordLength)
    .max(256)
    .regex(/^[^\0\r\n]+$/),
}
export const installSchema = z.discriminatedUnion('app', [
  z.strictObject({
    ...options,
    app: z.literal('nextcloud'),
    // The image passes the password as a separate argument to occ maintenance:install.
    password: options.password.refine(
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
    account: z.email('Bitte eine gültige E-Mail-Adresse eingeben.').max(254),
  }),
])
export type AppInstall = z.infer<typeof installSchema>
const appLabel = 'io.dockottr.app'
const installLabel = 'io.dockottr.install'
const repositories = {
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
  for (const c of all)
    for (const p of c.Ports ?? []) {
      if (p.PublicPort && p.Type === 'tcp') ports.add(p.PublicPort)
    }
  const existing: StoreState['existing'] = {}
  for (const app of Object.keys(storeApps) as AppId[]) {
    const managed = all.filter((c) => c.Labels?.[appLabel] === app)
    const main = managed.find((c) => c.Names.includes('/' + app))
    const found = main || managed[0] || all.find((c) => matches(c, app))
    if (!found) continue
    const port = main?.Ports?.find((p) => p.Type === 'tcp' && p.PrivatePort === storeApps[app].internal)
    const url =
      main?.State === 'running' && port?.IP && privateAddress(port.IP) && port.PublicPort
        ? 'http://' + port.IP + ':' + port.PublicPort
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
  return { root, media, roots, ports: [...ports], existing }
}
export function checkInstall(state: StoreState, input: AppInstall) {
  if (state.existing[input.app])
    throw new Problem(storeApps[input.app].name + ' ist bereits vorhanden.', 409)
  if (state.ports.includes(input.port))
    throw new Problem('Port ' + input.port + ' ist bereits belegt.', 409)
  for (const dir of [state.root, state.media])
    if (dir && !validRoot(dir))
      throw new Problem('Bitte STORE_ROOT und STORE_MEDIA_ROOT auf dem Server prüfen.')
  for (const [kind, target] of Object.entries(storageTargets(state, input.storage))) {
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

// A browser can select an approved base, never a Docker bind specification.
// Recheck live mounts after image downloads before creating any app resources.
async function installStorage(api: Engine, rows: Listed[], input: AppInstall) {
  const state = inventory(rows)
  const selected = Object.entries(storageTargets(state, input.storage))
    .filter(([kind, value]) => value.root && (kind === 'postgres' || !state.roots.includes(value.root)))
    .map(([, { root, folder }]) => ({ root, folder: folder ? folder + '/' + input.app : input.app }))
  if (selected.length) state.drives = await scanDrives(api, rows, selected)
  checkInstall(state, input)
  return state
}

type Service = {
  name: string
  image: string
  env?: string[]
  binds?: string[]
  probe?: string[]
  shm?: number
}
function services({ app, storage }: AppInstall, state: StoreState, key: string) {
  const password = randomBytes(32).toString('hex')
  const photos = app === 'immich'
  const db = app + '-db'
  const cache = app + '-redis'
  const dbEnv = ['POSTGRES_USER=postgres', 'POSTGRES_DB=' + app, 'POSTGRES_PASSWORD=' + password]
  const targets = storageTargets(state, storage)
  const config = storageBase(targets.config)
  const media = storageBase(targets.media)
  const postgres = storageBase(targets.postgres)
  const volume = (name: string, dest: string, root = config) =>
    (root ? root + '/' + app + '/' + key + '/' + name : 'dockottr-' + app + '-' + key + '-' + name) +
    ':' +
    dest
  const dependencies: Service[] = [
    {
      name: db,
      image: photos ? 'ghcr.io/immich-app/postgres:19-vectorchord1.5.0' : 'postgres:17-alpine',
      env: [...dbEnv, 'POSTGRES_INITDB_ARGS=--data-checksums'],
      binds: [volume('postgres', photos ? '/var/lib/postgresql' : '/var/lib/postgresql/data', postgres)],
      shm: 128 * 1024 * 1024,
      probe: ['pg_isready', '-h', '127.0.0.1', '-U', 'postgres', '-d', app],
    },
    {
      name: cache,
      image: photos ? 'valkey/valkey:9-alpine' : 'redis:8-alpine',
      binds: [volume('redis', '/data')],
      probe: [photos ? 'valkey-cli' : 'redis-cli', 'ping'],
    },
  ]
  if (photos)
    dependencies.push({
      name: 'immich-machine-learning',
      image: 'ghcr.io/immich-app/immich-machine-learning:v4',
      binds: [volume('models', '/cache')],
    })
  const web: Service = photos
    ? {
        name: app,
        image: 'ghcr.io/immich-app/immich-server:v4',
        env: [
          'DB_HOSTNAME=' + db,
          'DB_DATABASE_NAME=immich',
          'DB_USERNAME=postgres',
          'DB_PASSWORD=' + password,
          'REDIS_HOSTNAME=' + cache,
        ],
        binds: [volume('library', '/data', media), volume('cache', '/cache')],
      }
    : {
        name: app,
        image: 'nextcloud:35-apache',
        env: [...dbEnv, 'POSTGRES_HOST=' + db, 'REDIS_HOST=' + cache],
        binds: [volume('html', '/var/www/html'), volume('files', '/var/www/html/data', media)],
        probe: [
          'php',
          '-r',
          'exit((json_decode(file_get_contents("http://localhost/status.php"), true)["installed"] ?? false) ? 0 : 1);',
        ],
      }
  return { dependencies, web }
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

// Only pass the initial admin password to short-lived containers.
// No shell interpolation, published ports or persistent log driver during setup.
const signUp = `
fetch('http://127.0.0.1:2283/api/auth/admin-sign-up', {
  method: 'POST', headers: {'Content-Type': 'application/json'},
  body: process.env.ACCOUNT, signal: AbortSignal.timeout(30000)
}).then(async r => process.exit(r.ok && (await r.json()).isAdmin === true ? 0 : 1))
  .catch(() => process.exit(1))
`

export async function installApp(api: Engine, input: AppInstall, progress: (step: string) => void) {
  if (pending()) throw new Problem('Unterbrochene Installation prüfen. DockOttr neu starten.')
  const { app, account, password, address, port } = input
  const key = randomBytes(10).toString('hex')
  const initial = await api.list()
  const state = await installStorage(api, initial, input)
  const { dependencies, web } = services(input, state, key)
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
  progress('Prüfe Netzwerk und Port')
  const current = await api.list()
  const refreshed = await installStorage(api, current, input)
  if (refreshed.root !== state.root || refreshed.media !== state.media)
    throw new Problem('Speicherort nicht verfügbar. Bitte die Laufwerke erneut erkennen.', 409)
  checkNames(current)
  const network = 'dockottr-' + app + '-' + key
  const labels = { [appLabel]: app, [installLabel]: key }
  const { Id } = await api.createNetwork(network, labels)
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
  async function launch(service: Service, setup = false) {
    const publish = !setup && service === web
    const internal = storeApps[app].internal + '/tcp'
    const env = [...(service.env || [])]
    if (input.timeZone) env.push('TZ=' + input.timeZone)
    if (setup && app === 'nextcloud')
      env.push(
        'NEXTCLOUD_ADMIN_USER=' + account,
        'NEXTCLOUD_ADMIN_PASSWORD=' + password,
        'NEXTCLOUD_TRUSTED_DOMAINS=' + address,
      )
    const id = await start(setup ? network + '-setup' : service.name, {
      Image: service.image,
      Env: env,
      Labels: setup ? { ...labels, 'io.dockottr.helper': 'true' } : labels,
      Healthcheck: {
        Test: service.probe ? ['CMD', ...service.probe] : undefined,
        Interval: 30e9,
        StartInterval: 3e9,
        StartPeriod: 180e9,
        Timeout: 10e9,
        Retries: 3,
      },
      ExposedPorts: publish ? { [internal]: {} } : undefined,
      HostConfig: {
        NetworkMode: network,
        Binds: service.binds,
        ShmSize: service.shm,
        RestartPolicy: { Name: setup ? 'no' : (input.restart ?? 'unless-stopped') },
        NanoCpus: service === web && input.cpu ? input.cpu * 1e9 : undefined,
        Memory: service === web && input.memory ? input.memory * 1024 ** 2 : undefined,
        LogConfig: setup ? { Type: 'none' } : undefined,
        PortBindings: publish
          ? { [internal]: [{ HostIp: address, HostPort: String(port) }] }
          : undefined,
      },
    })
    await ready(api, id, service.name)
    return id
  }
  try {
    set('appInstall', job)
    for (const service of dependencies) {
      progress('Starte ' + service.name)
      await launch(service)
    }
    progress('Richte Admin-Konto ein')
    const setup = await launch(web, true)
    if (app === 'immich') {
      const helper = await start(network + '-admin', {
        Image: web.image,
        Entrypoint: ['node', '-e', signUp],
        Env: ['ACCOUNT=' + JSON.stringify({ email: account, password, name: 'Admin' })],
        Labels: { ...labels, 'io.dockottr.helper': 'true' },
        HostConfig: { NetworkMode: 'container:' + setup, LogConfig: { Type: 'none' } },
      })
      await ready(api, helper, 'Immich-Registrierung', true)
      await api.discard(helper)
    }
    await api.stop(setup)
    await api.discard(setup)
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
