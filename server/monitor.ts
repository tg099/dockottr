import { docker, blocked, pinned, isSelf, type Engine } from './docker.ts'
import { checkInstall, installApp, inventory, recoverInstall, type AppInstall } from './apps.ts'
import { scanDrives } from './drives.ts'
import { log, set, get, settings, Problem } from './store.ts'
import { notify, updateNotice, type Notice } from './notify.ts'
import { update, journals, recover } from './update.ts'
import { selfUpdate, awaitHandoff } from './self.ts'
import { policies, readFolders } from './folders.ts'
import { iconUrl } from './icons.ts'
import { RegistryChecks } from './registry.ts'
import { nextCheck } from './schedule.ts'
import {
  allowedActions,
  operations,
  type Operation,
  resolve,
  withFolders,
  restriction,
  autoStillAllowed,
  eventLabels,
  storeApps,
  parallelUpdates,
  type UpdatePhase,
  type UpdateTarget,
  type Container,
  type Check,
} from '../shared.ts'

const empty: Check = { status: 'pending', time: 0, detail: '', digest: '' }
type RecordEntry = Check & {
  key: string
  local: string
  lastNotified?: string
  failed?: string
  scheduledAt?: number
}
export function due(c: Container, now = Date.now(), from = now - (now % 60000)) {
  const next = nextCheck(c, c.time, from)
  return next !== null && next <= now
}
export function message(e: unknown) {
  return e instanceof Problem ? e.message : 'Unerwarteter Fehler. Bitte Protokoll prüfen.'
}

type Job = { c: Container; automatic: boolean; phase: UpdatePhase }
export class Monitor {
  private scan = ''
  private controlling = ''
  private recovery = ''
  private checkedThrough = 0
  private jobs = new Map<string, Job>()
  updating(name: string) {
    return !!this.recovery || this.jobs.has(name)
  }
  get checking() {
    return !!this.scan
  }
  get restarting() {
    return !!this.recovery || [...this.jobs.values()].some((j) => j.c.self && j.phase !== 'queued')
  }
  get installing() {
    return !!this.recovery || this.jobs.size > 0
  }
  get busy() {
    if (this.recovery) return this.recovery
    if (this.controlling) return this.controlling
    const active = [...this.jobs.values()].filter((j) => j.phase !== 'queued')
    const waiting = this.jobs.size - active.length
    const status =
      active.length === 1
        ? 'Aktualisiere ' + active[0].c.name
        : active.length > 1
          ? active.length + ' Updates laufen'
          : this.scan
    return waiting ? status + ' · ' + waiting + ' vorgemerkt' : status
  }
  offline = true
  store = inventory([])
  containers: Container[] = []
  history = get<Record<string, RecordEntry>>('checks', {})
  api: Engine
  constructor(api: Engine = docker) {
    this.api = api
  }
  // Cover ticks delayed by an active job. After a restart, don't install
  // missed updates outside their scheduled time or repeat the current slot.
  private scheduleFrom(name: string, now: number) {
    const from = this.checkedThrough ? this.checkedThrough + 1 : now - (now % 60000)
    return Math.max(from, (this.history[name]?.scheduledAt ?? 0) + 1)
  }
  effective(view = readFolders(this.containers)) {
    const config = withFolders(settings(), view)
    const pending = journals()
    const now = Date.now()
    return this.containers.map((c) => {
      const job = this.jobs.get(c.name)
      const policy = resolve(config, c.name, c.self)
      const unresolved = !job && pending.some((j) => j.name === c.name || j.id === c.id)
      return {
        ...c,
        ...policy,
        nextCheck: nextCheck(policy, c.time, this.scheduleFrom(c.name, now)),
        technicalBlock: c.blocked,
        updatePhase: job?.phase,
        autoPaused: policy.auto && !!restriction(config, c.name, c.state, true),
        blocked:
          c.blocked ||
          restriction(config, c.name, c.state, false) ||
          (unresolved ? 'Wiederherstellung für diesen Container prüfen.' : ''),
      }
    })
  }
  async discover() {
    this.containers = await this.readContainers()
    this.offline = false
  }
  private async readContainers(name?: string) {
    const all = (await this.api.list()).filter((c) => !name || c.Names[0] === '/' + name)
    // Docker may only display the image ID after its local tag has moved.
    for (const c of all) {
      if (c.Image === c.ImageID) {
        const original = await this.api.inspect(c.Id).catch(() => null)
        if (original?.Config.Image) c.Image = original.Config.Image
      }
    }
    const visible = all
      .filter((c) => c.Labels?.['io.dockottr.helper'] !== 'true')
      .filter((c) => !c.Names[0].match(/\.dockottr-backup-[a-f0-9]{10}$/))
      .map((c) => ({ c, name: c.Names[0].slice(1), folderLabel: c.Labels?.['folder.view2'] }))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    if (!name) Object.assign(this.store, inventory(all))
    const config = policies(visible)
    return visible.map(({ c, name, folderLabel }) => {
      const key = c.ImageID + ' ' + c.Image
      const self = isSelf(c)
      const prev = this.history[name]
      const entry = prev?.key === key ? prev : { ...empty, local: '' }
      return {
        id: c.Id,
        name,
        folderLabel,
        icon: iconUrl(c.Id, name),
        image: c.Image,
        imageId: c.ImageID,
        state: c.State,
        blocked: blocked(c),
        self,
        ...resolve(config, name, self),
        status: entry.status,
        digest: entry.digest,
        local: entry.local,
        time: entry.time,
        detail: entry.detail,
      }
    })
  }
  async check(c: Container, registry = new RegistryChecks(this.api), scheduledAt?: number) {
    const key = c.imageId + ' ' + c.image
    const prev = this.history[c.name]
    let lastNotified = prev?.key === key ? prev.lastNotified : ''
    const failed = prev?.key === key ? prev.failed : ''
    const result = { ...empty, local: '' }
    let notice: Notice | undefined
    try {
      if (pinned(c.image)) {
        result.status = 'fixed'
        result.detail = 'Image ist auf einen Digest oder eine lokale ID festgelegt.'
      } else {
        const local = await this.api.image(c.imageId)
        const digests = (local.RepoDigests || []).map((d) => d.split('@')[1]).filter(Boolean)
        if (!digests.length) throw new Problem('Kein lokaler Registry-Digest vorhanden.')
        result.local = digests[0]
        const dist = await registry.get(c.image)
        if (!/^sha256:[a-f0-9]{64}$/.test(dist.Descriptor?.digest))
          throw new Problem('Registry liefert keinen gültigen Digest.')
        if (
          dist.Platforms?.length &&
          !dist.Platforms.some((p) => p.os === local.Os && p.architecture === local.Architecture)
        )
          throw new Problem('Kein Image für diese Plattform gefunden.')
        result.digest = dist.Descriptor.digest
        if (digests.includes(result.digest)) {
          result.local = result.digest
          result.status = 'current'
          lastNotified = ''
        } else {
          result.status = 'available'
          if (failed === result.digest)
            result.detail = 'Letztes Update fehlgeschlagen. Bitte manuell prüfen und erneut versuchen.'
          if (lastNotified !== result.digest) {
            lastNotified = result.digest
            notice = { event: 'available', container: c }
          }
        }
      }
    } catch (error) {
      result.status = 'error'
      result.detail = message(error)
      if (prev?.key !== key || prev?.detail !== result.detail) {
        notice = { event: 'checkFailed', container: c, detail: result.detail }
      }
    }
    result.time = Date.now()
    this.history[c.name] = {
      ...result,
      key,
      lastNotified,
      failed,
      scheduledAt: scheduledAt ?? prev?.scheduledAt,
    }
    Object.assign(c, result)
    if (notice?.event === 'available')
      log('info', 'Update verfügbar für ' + c.name + ' (' + c.image + ')', notice.event, c)
    if (notice?.event === 'checkFailed')
      log('error', c.name + ' · ' + eventLabels.checkFailed + '. ' + result.detail, notice.event, c)
    return notice
  }

  async detectDrives() {
    if (this.busy || this.offline)
      throw new Problem('Docker ist gerade nicht verfügbar. Laufende Aufträge prüfen.', 409)
    this.controlling = 'Suche Laufwerke'
    delete this.store.drives
    try {
      this.store.drives = await scanDrives(this.api, await this.api.list())
      return this.store.drives
    } finally {
      this.controlling = ''
    }
  }

  requestApp(input: AppInstall, user: string) {
    if (this.busy || this.offline)
      throw new Problem('Docker ist gerade nicht verfügbar. Laufende Aufträge prüfen.', 409)
    checkInstall(this.store, input)
    const app = input.app
    const name = storeApps[app].name
    const progress = (step: string) => {
      this.controlling = name + ' · ' + step
    }
    log('info', name + ' · Installation angefordert von ' + user)
    this.store.active = app
    this.store.failure = undefined
    progress('Prüfe Docker')
    void installApp(this.api, input, progress)
      .then(() =>
        log('success', name + ' · Installation abgeschlossen · ' + user, 'other', { name: app }),
      )
      .catch((e) => {
        this.store.failure = { app, message: message(e) }
        log('error', this.controlling + ' · ' + message(e))
      })
      .finally(async () => {
        await this.finishControl()
        this.store.active = undefined
      })
  }
  private async finishControl() {
    try {
      await this.discover()
    } catch {
      this.offline = true
    }
    this.controlling = ''
  }
  async control(id: string, action: Operation, user: string) {
    const c = this.containers.find((row) => row.id === id)
    if (
      !c ||
      this.busy ||
      this.offline ||
      c.self ||
      journals().some((j) => j.name === c.name || j.id === id)
    )
      throw new Problem('Steuerung nicht verfügbar. Laufende Aufträge und Container prüfen.', 409)
    this.controlling = operations[action] + ' · ' + c.name
    try {
      const current = await this.api.inspect(id)
      const labels = current.Config.Labels
      if (
        current.Id !== id ||
        current.Name !== '/' + c.name ||
        labels?.['io.dockottr.self'] === 'true' ||
        labels?.['io.dockottr.helper'] === 'true' ||
        labels?.['com.docker.swarm.service.name'] ||
        (current.HostConfig.AutoRemove && (action === 'stop' || action === 'restart')) ||
        !allowedActions(current.State.Status).includes(action)
      )
        throw new Problem('Aktion für diesen Container nicht möglich.', 409)
      await this.api[action](id)
      log('info', c.name + ' · ' + operations[action] + ' · ' + user, 'other', c)
    } catch (e) {
      log('error', c.name + ' · ' + operations[action] + ' fehlgeschlagen · ' + user, 'other', c)
      throw e
    } finally {
      await this.finishControl()
    }
  }
  // Reserve every name synchronously before starting asynchronous work. A name
  // stays reserved when Docker swaps the container ID during replacement.
  requestUpdates(targets: UpdateTarget[], user: string) {
    if (this.controlling || this.restarting || this.offline)
      throw new Problem('Docker ist gerade nicht verfügbar.', 409)
    const available = new Map(this.effective().map((c) => [c.id, c]))
    const accepted: Container[] = []
    for (const { id, digest } of targets) {
      const c = available.get(id)
      if (!c || c.status !== 'available' || c.digest !== digest || c.blocked || c.updatePhase) {
        if (targets.length === 1)
          throw new Problem(
            c?.updatePhase
              ? 'Dieser Container wird bereits aktualisiert.'
              : c?.blocked || 'Bitte den Container neu prüfen.',
            409,
          )
        continue
      }
      available.delete(id)
      accepted.push(c)
    }
    if (!accepted.length)
      throw new Problem('Keine der ausgewählten Aktualisierungen ist noch verfügbar.', 409)
    for (const c of accepted) {
      log('info', c.name + ' · Update angefordert von ' + user, 'other', c)
      this.jobs.set(c.name, { c, automatic: false, phase: 'queued' })
    }
    this.pump()
    return { accepted: accepted.length, skipped: targets.length - accepted.length }
  }
  private pump() {
    if (this.checking || this.restarting) return
    const all = [...this.jobs.values()]
    const active = all.filter((j) => j.phase !== 'queued')
    let slots = parallelUpdates - active.length
    // Keep scheduled updates sequential. Manual requests can use free slots.
    let automatic = active.some((j) => j.automatic)
    for (const job of all) {
      if (!slots) break
      if (job.phase !== 'queued' || job.c.self || (job.automatic && automatic)) continue
      this.startJob(job)
      if (job.automatic) automatic = true
      slots--
    }
    if (all.length === 1 && all[0].c.self && all[0].phase === 'queued') this.startJob(all[0])
  }
  private startJob(job: Job) {
    job.phase = 'checking'
    void this.processJob(job)
      .catch((e) => log('error', job.c.name + ' · ' + message(e), 'other', job.c))
      .finally(() => {
        this.jobs.delete(job.c.name)
        this.pump()
      })
  }
  private async processJob(job: Job) {
    const { c, automatic } = job
    const digest = c.digest
    const original = this.containers.find((row) => row.id === c.id)
    if (!original) throw new Problem('Container nicht mehr vorhanden.')
    // A queued tag may have moved. Never install a different digest from the
    // one approved in the confirmation dialog.
    const notice = await this.check(original)
    set('checks', this.history)
    if (notice) await notify(notice)
    if (original.status !== 'available' || original.digest !== digest)
      throw new Problem('Prüfergebnis geändert. Bitte nochmals kontrollieren.', 409)
    if (!this.permitted(c, automatic))
      throw new Problem('Update ist durch die aktuellen Regeln gesperrt.', 403)
    job.phase = 'installing'
    await this.install(c, automatic)
  }
  private permitted(c: Container, automatic: boolean) {
    const config = policies(this.containers)
    return automatic ? autoStillAllowed(config, c) : !restriction(config, c.name, c.state, false)
  }
  async install(c: Container, automatic: boolean) {
    const permitted = () => this.permitted(c, automatic)
    if (!permitted()) throw new Problem('Update ist durch die aktuellen Regeln gesperrt.', 403)
    let completed = false
    let notice: Notice | undefined
    try {
      const replaced = c.self
        ? await selfUpdate(this.api, c, automatic, permitted)
        : await update(this.api, c, permitted)
      completed = true
      if (replaced) notice = updateNotice(automatic, true, c)
      else log('info', c.name + ' · Image bereits aktuell. Kein Austausch erforderlich.', 'other', c)
    } catch (e) {
      this.history[c.name].failed = c.digest
      this.history[c.name].detail = message(e)
      set('checks', this.history)
      notice = updateNotice(automatic, false, c, message(e))
    }
    if (notice) {
      const text =
        c.name + ' · ' + eventLabels[notice.event] + (notice.detail ? '. ' + notice.detail : '')
      log(completed ? 'success' : 'error', text, notice.event, c)
      await notify(notice)
    }
    // Other jobs can be between rename and create. Only replace our own row.
    const [refreshed] = await this.readContainers(c.name)
    if (refreshed && completed) await this.check(refreshed)
    const index = this.containers.findIndex((row) => row.id === c.id)
    if (index >= 0) {
      if (refreshed) this.containers[index] = refreshed
      else this.containers.splice(index, 1)
    }
    set('checks', this.history)
  }
  async run(mode: 'scheduled' | 'manual', id?: string) {
    if (
      this.controlling ||
      this.checking ||
      this.restarting ||
      this.containers.some((c) => c.id === id && this.jobs.has(c.name))
    )
      throw new Problem('Prüfung für diesen Container derzeit nicht möglich.', 409)
    this.scan = 'Lese Container'
    try {
      if (!this.jobs.size) {
        try {
          await this.discover()
        } catch (e) {
          if (
            !this.offline ||
            (!this.containers.length && get('lastDockerError', 0) < Date.now() - 3600000)
          ) {
            log('error', message(e))
            set('lastDockerError', Date.now())
          }
          this.offline = true
          this.checkedThrough = 0
          throw e
        }
      }
      const now = Date.now()
      const list = this.containers.filter(
        (c) =>
          !this.jobs.has(c.name) &&
          (!id || c.id === id) &&
          (mode !== 'scheduled' || due(c, now, this.scheduleFrom(c.name, now))),
      )
      if (mode === 'scheduled') this.checkedThrough = now
      if (id && !list.length) throw new Problem('Container nicht gefunden.', 404)
      if (!list.length) return
      const registry = new RegistryChecks(this.api)
      let index = 0,
        finished = 0
      const notices = new Map<string, Notice>()
      this.scan = 'Prüfe 0 von ' + list.length
      const worker = async () => {
        while (index < list.length) {
          const c = list[index++]
          const notice = await this.check(c, registry, mode === 'scheduled' ? now : undefined)
          if (notice) notices.set(c.name, notice)
          this.scan = 'Prüfe ' + ++finished + ' von ' + list.length
        }
      }
      await Promise.all(Array.from({ length: 3 }, worker))
      for (const name of Object.keys(this.history))
        if (!this.containers.some((c) => c.name === name)) delete this.history[name]
      set('checks', this.history)
      const errors = list.filter((c) => c.status === 'error').length
      const updates = list.filter((c) => c.status === 'available').length
      const single = list.length === 1 ? list[0] : undefined
      log(
        errors ? 'info' : 'success',
        (single?.name ?? list.length + ' Container') +
          ' geprüft · ' +
          updates +
          (updates === 1 ? ' Update' : ' Updates') +
          ' · ' +
          errors +
          ' Fehler',
        'checked',
        single,
      )
      if (mode === 'scheduled') {
        const config = policies(this.containers)
        const pending = journals()
        for (const c of list) {
          if (
            c.status === 'available' &&
            !c.blocked &&
            !this.jobs.has(c.name) &&
            !pending.some((j) => j.name === c.name) &&
            this.history[c.name].failed !== c.digest &&
            autoStillAllowed(config, c)
          ) {
            this.jobs.set(c.name, { c: { ...c }, automatic: true, phase: 'queued' })
            // The automatic job reports its own outcome. Keep the digest marked as seen.
            notices.delete(c.name)
          }
        }
      }
      if (notices.size) await notify([...notices.values()])
    } finally {
      this.scan = ''
      this.pump()
    }
  }
  async start() {
    this.recovery = 'Prüfe Selbstupdate'
    await awaitHandoff(this.api)
    this.history = get<Record<string, RecordEntry>>('checks', {})
    this.recovery = 'Prüfe unterbrochene App-Installation'
    await recoverInstall(this.api).catch(() =>
      log('error', 'Unterbrochene App-Installation in Docker prüfen.'),
    )
    this.recovery = 'Prüfe unterbrochene Updates'
    for (const pending of journals()) {
      try {
        await recover(this.api, pending)
      } catch {
        log(
          'error',
          'Unterbrochenes Update prüfen · ' + pending.backup + '. Dieser Container bleibt gesperrt.',
          'other',
          pending,
        )
      }
    }
    this.recovery = ''
    const tick = () => {
      if (!this.busy) this.run('scheduled').catch(() => {})
    }
    tick()
    setInterval(tick, 30000).unref()
  }
}
