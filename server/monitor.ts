import { docker, blocked, pinned, isSelf, type Engine } from './docker.ts'
import { log, set, get, settings, Problem } from './store.ts'
import { notify } from './notify.ts'
import { update, journal, recover } from './update.ts'
import { selfUpdate, awaitHandoff } from './self.ts'
import { resolve, restriction, autoEnabled, type Container, type Check } from '../shared.ts'

const empty: Check = { status: 'pending', time: 0, detail: '', digest: '' }
type RecordEntry = Check & { key: string; local: string; lastNotified?: string; failed?: string }
export function due(c: Container, now = Date.now()) {
  return c.minutes > 0 && (!c.time || c.time + c.minutes * 60000 <= now)
}
export function message(e: unknown) {
  return e instanceof Problem ? e.message : 'Unerwarteter Fehler. Bitte Protokoll prüfen.'
}

export class Monitor {
  busy = ''
  installing = false
  offline = true
  containers: Container[] = []
  history = get<Record<string, RecordEntry>>('checks', {})
  api: Engine
  constructor(api: Engine = docker) {
    this.api = api
  }
  effective() {
    const config = settings()
    return this.containers.map((c) => ({
      ...c,
      ...resolve(config, c.name),
      auto: autoEnabled(config, c),
      technicalBlock: c.blocked,
      blocked: c.blocked || restriction(config, c.name, c.state),
    }))
  }
  async discover() {
    const all = await this.api.list()
    // Docker may only display the image ID after its local tag has moved.
    for (const c of all) {
      if (c.Image === c.ImageID) {
        const original = await this.api.inspect(c.Id).catch(() => null)
        if (original?.Config.Image) c.Image = original.Config.Image
      }
    }
    const config = settings()
    this.containers = all
      .filter((c) => c.Labels?.['io.dockottr.helper'] !== 'true')
      .filter((c) => !c.Names[0].match(/\.dockottr-backup-[a-f0-9]{10}$/))
      .map((c) => {
        const name = c.Names[0].slice(1)
        const key = c.ImageID + ' ' + c.Image
        const prev = this.history[name]
        const entry = prev?.key === key ? prev : { ...empty, local: '' }
        return {
          id: c.Id,
          name,
          image: c.Image,
          imageId: c.ImageID,
          state: c.State,
          blocked: blocked(c),
          self: isSelf(c),
          ...resolve(config, name),
          status: entry.status,
          digest: entry.digest,
          local: entry.local,
          time: entry.time,
          detail: entry.detail,
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    this.offline = false
  }
  async check(c: Container, registry: Map<string, ReturnType<Engine['distribution']>>) {
    const key = c.imageId + ' ' + c.image
    const prev = this.history[c.name]
    let lastNotified = prev?.key === key ? prev.lastNotified : ''
    const failed = prev?.key === key ? prev.failed : ''
    const result = { ...empty, local: '' }
    let notice = ''
    try {
      if (pinned(c.image)) {
        result.status = 'fixed'
        result.detail = 'Image ist auf einen Digest oder eine lokale ID festgelegt.'
      } else {
        const local = await this.api.image(c.imageId)
        const digests = (local.RepoDigests || []).map((d) => d.split('@')[1]).filter(Boolean)
        if (!digests.length) throw new Problem('Kein lokaler Registry-Digest vorhanden.')
        result.local = digests[0]
        if (!registry.has(c.image)) registry.set(c.image, this.api.distribution(c.image))
        const dist = await registry.get(c.image)!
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
            notice = 'Update verfügbar für ' + c.name + ' (' + c.image + ')'
          }
        }
      }
    } catch (error) {
      result.status = 'error'
      result.detail = message(error)
      if (prev?.key !== key || prev?.detail !== result.detail) notice = c.name + ' · ' + result.detail
    }
    result.time = Date.now()
    this.history[c.name] = { ...result, key, lastNotified, failed }
    Object.assign(c, result)
    if (notice) log(result.status === 'error' ? 'error' : 'info', notice)
    return notice
  }
  async install(c: Container, automatic: boolean) {
    this.installing = true
    this.busy = 'Aktualisiere ' + c.name
    const permitted = () => {
      const current = settings()
      return !restriction(current, c.name, c.state) && (!automatic || autoEnabled(current, c))
    }
    if (!permitted()) throw new Problem('Update ist durch die aktuellen Regeln gesperrt.', 403)
    try {
      if (c.self) await selfUpdate(this.api, c, automatic, permitted)
      else await update(this.api, c, permitted)
      const text = c.name + ' · ' + (automatic ? 'Automatisch aktualisiert' : 'Manuell aktualisiert')
      log('success', text)
      await notify(text)
    } catch (e) {
      this.history[c.name].failed = c.digest
      this.history[c.name].detail = message(e)
      set('checks', this.history)
      const text = c.name + ' · Update fehlgeschlagen. ' + message(e)
      log('error', text)
      await notify(text)
      throw e
    } finally {
      await this.discover()
    }
    const refreshed = this.containers.find((row) => row.name === c.name)
    if (refreshed) await this.check(refreshed, new Map())
    set('checks', this.history)
  }
  async run(mode: 'scheduled' | 'manual' | 'update', id?: string, digest?: string) {
    if (this.busy) throw new Problem('Eine Aktion läuft bereits.', 409)
    this.installing = mode === 'update'
    this.busy = 'Lese Container'
    try {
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
        throw e
      }
      const list = this.containers.filter((c) => (id ? c.id === id : mode !== 'scheduled' || due(c)))
      if (id && !list.length) throw new Problem('Container nicht gefunden.', 404)
      if (!list.length) return
      const registry = new Map<string, ReturnType<Engine['distribution']>>()
      let index = 0,
        finished = 0
      const notices: string[] = []
      this.busy = 'Prüfe 0 von ' + list.length
      const worker = async () => {
        while (index < list.length) {
          const c = list[index++]
          const notice = await this.check(c, registry)
          if (notice) notices.push(notice)
          this.busy = 'Prüfe ' + ++finished + ' von ' + list.length
        }
      }
      await Promise.all(Array.from({ length: 3 }, worker))
      for (const name of Object.keys(this.history))
        if (!this.containers.some((c) => c.name === name)) delete this.history[name]
      set('checks', this.history)
      const errors = list.filter((c) => c.status === 'error').length
      log(
        errors ? 'info' : 'success',
        (id ? list[0].name : list.length + ' Container') +
          ' geprüft · ' +
          list.filter((c) => c.status === 'available').length +
          ' Updates · ' +
          errors +
          ' Fehler',
      )
      if (notices.length) await notify(notices.join('\n'))
      if (mode === 'update') {
        if (!id || list[0].status !== 'available' || list[0].digest !== digest)
          throw new Problem('Prüfergebnis geändert. Bitte nochmals kontrollieren.', 409)
        await this.install(list[0], false)
      }
      if (mode === 'scheduled') {
        for (const c of list.toSorted((a, b) => Number(!!a.self) - Number(!!b.self))) {
          if (
            c.auto &&
            c.status === 'available' &&
            !c.blocked &&
            !restriction(settings(), c.name, c.state) &&
            this.history[c.name].failed !== c.digest &&
            !journal() &&
            autoEnabled(settings(), c)
          ) {
            try {
              await this.install(c, true)
            } catch {
              /* Failure is recorded and the digest stays locked. */
            }
          }
        }
      }
    } finally {
      this.busy = ''
      this.installing = false
    }
  }
  async start() {
    this.installing = true
    this.busy = 'Prüfe Selbstupdate'
    await awaitHandoff(this.api)
    this.installing = false
    this.history = get<Record<string, RecordEntry>>('checks', {})
    this.busy = ''
    const pending = journal()
    if (pending) {
      this.busy = 'Prüfe unterbrochenes Update'
      try {
        await recover(this.api, pending)
      } catch {
        log('error', 'Unterbrochenes Update prüfen · ' + pending.backup + '. Weitere Updates gesperrt.')
      } finally {
        this.busy = ''
      }
    }
    const tick = () => {
      if (!this.busy) this.run('scheduled').catch(() => {})
    }
    tick()
    setInterval(tick, 30000).unref()
  }
}
