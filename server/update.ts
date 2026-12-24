import { set, db, Problem, log } from './store.ts'
import type { Inspect, Engine, Config } from './docker.ts'
import type { Container } from '../shared.ts'
import { setTimeout as wait } from 'node:timers/promises'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
// Carry user overrides forward while letting the new image supply its own defaults.
export function replacement(old: Inspect, base: Config) {
  const config = { ...old.Config }
  if (config.Hostname === old.Id.slice(0, 12)) delete (config as Partial<Config>).Hostname
  for (const key of [
    'Cmd',
    'Entrypoint',
    'User',
    'WorkingDir',
    'Healthcheck',
    'StopSignal',
    'Shell',
    'OnBuild',
    'Volumes',
    'ExposedPorts',
    'ArgsEscaped',
  ]) {
    if (same(config[key], base[key])) delete config[key]
  }
  config.Env = config.Env?.filter((e) => !base.Env?.includes(e))
  config.Labels = Object.fromEntries(
    Object.entries(config.Labels || {}).filter(([key, v]) => v !== base.Labels?.[key]),
  )
  const host = structuredClone(old.HostConfig)
  if (
    host.AutoRemove ||
    host.ContainerIDFile ||
    host.VolumesFrom?.length ||
    host.NetworkMode.startsWith('container:')
  )
    throw new Problem('Besondere Docker-Konfiguration. Bitte extern aktualisieren.')
  const endpoints = Object.fromEntries(
    Object.entries(old.NetworkSettings.Networks || {}).map(([name, n]) => [
      name,
      {
        IPAMConfig: n.IPAMConfig,
        Links: n.Links,
        Aliases: n.Aliases?.filter((a) => a !== old.Id.slice(0, 12)),
        DriverOpts: n.DriverOpts,
        GwPriority: n.GwPriority,
      },
    ]),
  )
  for (const mount of old.Mounts) {
    if (mount.Type !== 'volume') continue
    if (!mount.Name) throw new Problem('Volume ohne Namen kann nicht übernommen werden.')
    const explicit = host.Mounts?.find((m) => m.Target === mount.Destination)
    if (explicit) {
      explicit.Source = mount.Name
      continue
    }
    const binds = (host.Binds ??= [])
    if (binds.some((b) => b.split(':')[1] === mount.Destination)) continue
    const anonymous = binds.indexOf(mount.Destination)
    if (anonymous >= 0) binds.splice(anonymous, 1)
    binds.push([mount.Name, mount.Destination, mount.Mode || (mount.RW ? 'rw' : 'ro')].join(':'))
  }
  return { ...config, HostConfig: host, NetworkingConfig: { EndpointsConfig: endpoints } }
}
export type Journal = {
  name: string
  image?: string
  id: string
  running: boolean
  backup: string
  created?: string
}
// Older versions used a single 'update' key. Keep it readable across upgrades.
export function journals(): Journal[] {
  return db
    .prepare("SELECT value FROM kv WHERE (key='update' OR key LIKE 'update:%') AND value!='null'")
    .all()
    .map((row) => JSON.parse(String(row.value)) as Journal)
}
function clearJournal(job: Journal) {
  db.prepare("DELETE FROM kv WHERE key=? OR (key='update' AND json_extract(value,'$.id')=?)").run(
    'update:' + job.id,
    job.id,
  )
}
function stoppedByUs(original: Inspect, job: Journal) {
  return original.Name === '/' + job.backup || original.Name === '/' + job.name
}
export async function recover(api: Engine, job: Journal) {
  const all = await api.list()
  const original = all.find((c) => c.Id === job.id)
  if (!original) {
    if (job.created && all.some((c) => c.Id === job.created && c.Names.includes('/' + job.name))) {
      clearJournal(job)
      return
    }
    throw new Problem('Ursprünglicher Container fehlt. Bitte Docker prüfen.')
  }
  const old = await api.inspect(job.id)
  if (!stoppedByUs(old, job)) throw new Problem('Container wurde zwischenzeitlich umbenannt.')
  if (job.created && all.some((c) => c.Id === job.created)) {
    const candidate = await api.inspect(job.created)
    if (candidate.Name !== '/' + job.name) throw new Problem('Ersatzcontainer wurde umbenannt.')
    if (candidate.State.Running) await api.stop(candidate.Id)
    await api.remove(candidate.Id)
  }
  if (old.Name !== '/' + job.name) await api.rename(old.Id, job.name)
  if (job.running && !old.State.Running) await api.start(old.Id)
  clearJournal(job)
  log('info', job.name + ' · Ursprünglichen Container wiederhergestellt.', 'other', job)
}
async function verifyStart(api: Engine, id: string) {
  const until = Date.now() + 120000
  do {
    await wait(2000)
    const current = await api.inspect(id)
    if (
      !current.State.Running ||
      current.RestartCount > 0 ||
      current.State.Health?.Status === 'unhealthy'
    )
      throw new Problem('Startprüfung fehlgeschlagen.')
    if (
      current.State.Health?.Status === 'healthy' ||
      (!current.State.Health && Date.now() > until - 111000)
    )
      return
  } while (Date.now() < until)
  throw new Problem('Zeitüberschreitung der Startprüfung.')
}
export async function update(api: Engine, c: Container, stillAllowed: () => boolean, prePulled = false) {
  if (
    c.status !== 'available' ||
    c.blocked ||
    !c.digest ||
    journals().some((job) => job.name === c.name || job.id === c.id)
  )
    throw new Problem(c.blocked || 'Update ist derzeit nicht möglich.')
  const old = await api.inspect(c.id)
  if (
    old.Name !== '/' + c.name ||
    old.Image !== c.imageId ||
    old.State.Status !== c.state ||
    old.Config.Image !== c.image
  )
    throw new Problem('Container geändert. Bitte neu prüfen.')
  const config = replacement(old, (await api.image(old.Image)).Config)
  if (!prePulled) await api.pull(c.image)
  const fresh = await api.image(c.image)
  if (!fresh.RepoDigests?.some((d) => d.endsWith('@' + c.digest)))
    throw new Problem('Tag hat sich geändert. Bitte neu prüfen.')
  if (fresh.Id === old.Image) return false
  const check = await api.inspect(c.id)
  if (
    check.Name !== old.Name ||
    check.State.Status !== old.State.Status ||
    !same(check.HostConfig, old.HostConfig) ||
    !stillAllowed()
  )
    throw new Problem('Konfiguration geändert. Update abgebrochen.')
  const job: Journal = {
    id: old.Id,
    running: old.State.Running,
    name: c.name,
    image: c.image,
    backup: c.name + '.dockottr-backup-' + c.id.slice(0, 10),
  }
  if (journals().some((pending) => pending.name === job.name || pending.id === job.id))
    throw new Problem('Update läuft bereits.', 409)
  set('update:' + job.id, job)
  try {
    if (job.running) await api.stop(old.Id)
    await api.rename(old.Id, job.backup)
    const created = await api.create(c.name, config)
    job.created = created.Id
    set('update:' + job.id, job)
    const result = await api.inspect(created.Id)
    if (
      result.Image !== fresh.Id ||
      old.Mounts.some(
        (m) =>
          ['bind', 'volume'].includes(m.Type) &&
          !result.Mounts.some(
            (n) => n.Source === m.Source && n.Destination === m.Destination && n.RW === m.RW,
          ),
      )
    )
      throw new Problem('Image oder Mounts weichen ab.')
    if (job.running) {
      if (c.self && (!result.Config.Healthcheck || !result.Config.Labels?.['io.dockottr.self']))
        throw new Problem('Ersatz ist keine prüfbare DockOttr-Instanz.')
      await api.start(created.Id)
      await verifyStart(api, created.Id)
    }
    await api.remove(old.Id)
    clearJournal(job)
    return true
  } catch (error) {
    try {
      await recover(api, job)
    } catch {
      throw new Problem(
        'Wiederherstellung prüfen. Sicherungsname ' +
          job.backup +
          '. Updates für diesen Container gesperrt.',
      )
    }
    throw error
  }
}
