import { statSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { type Container, autoStillAllowed, restriction } from '../shared.ts'
import { docker, type Engine } from './docker.ts'
import { dir, get, set, log, Problem } from './store.ts'
import { policies } from './folders.ts'
import { update } from './update.ts'
import { notify, updateNotice } from './notify.ts'

type Handoff = { helper: string; token: string; c: Container; automatic: boolean }
const active = () => get<Handoff | null>('selfHandoff', null)
type Outcome = {
  success: boolean
  automatic: boolean
  detail: string
  container?: Pick<Container, 'name' | 'image'>
}
const result = () => get<Outcome | null>('selfResult', null)

// Run the trusted, currently installed code. The helper has no network and
// receives no registry secret. Only the original app pulls the new image.
export async function selfUpdate(
  api: Engine,
  c: Container,
  automatic: boolean,
  permitted: () => boolean,
) {
  const current = await api.inspect(c.id)
  const socket = process.env.DOCKER_SOCKET || '/var/run/docker.sock'
  const state = current.Mounts.find((m) => m.Destination === dir && m.RW)
  const sock = current.Mounts.find((m) => m.Destination === socket)
  if (
    !current.Config.Labels?.['io.dockottr.self'] ||
    !state ||
    !sock ||
    !['bind', 'volume'].includes(state.Type) ||
    sock.Type !== 'bind'
  )
    throw new Problem('Für ein Selbstupdate sind ein eigenes Datenvolume und der Docker-Socket nötig.')
  if (active()) throw new Problem('Selbstupdate läuft bereits.')
  await api.pull(c.image)
  const target = await api.image(c.image)
  if (
    !target.RepoDigests?.some((d) => d.endsWith('@' + c.digest)) ||
    !target.Config.Labels?.['io.dockottr.self'] ||
    !target.Config.Healthcheck
  )
    throw new Problem('Neues DockOttr-Image konnte nicht bestätigt werden.')
  if (target.Id === c.imageId) return false
  if (!permitted()) throw new Problem('Selbstupdate durch aktuelle Regeln gestoppt.')
  const token = randomUUID()
  const { Id: helper } = await api.create('dockottr-helper-' + token, {
    Image: current.Image,
    Entrypoint: ['node'],
    Cmd: ['server/self.ts', token],
    Labels: { 'io.dockottr.helper': 'true' },
    Healthcheck: { Test: ['NONE'] },
    HostConfig: {
      AutoRemove: true,
      NetworkMode: 'none',
      ReadonlyRootfs: true,
      CapDrop: ['ALL'],
      SecurityOpt: ['no-new-privileges:true'],
      GroupAdd: [String(statSync(socket).gid)],
      Binds: [(state.Name || state.Source) + ':/data:rw', sock.Source + ':/var/run/docker.sock:rw'],
    },
  })
  set('selfResult', null)
  set('selfHandoff', { helper, token, c, automatic })
  try {
    await api.start(helper)
  } catch (e) {
    set('selfHandoff', null)
    await api.remove(helper).catch(() => {})
    throw e
  }
  // Normally the process exits here. If the helper fails before stopping us,
  // keep this scheduler locked until it has exited and surface the error.
  while (active()?.token === token) {
    await wait(1000)
    if (!(await alive(api, helper)) && active()?.token === token) {
      set('selfHandoff', null)
      throw new Problem('Updatehelfer vorzeitig beendet.')
    }
  }
  const outcome = result()
  set('selfResult', null)
  if (!outcome?.success) throw new Problem(outcome?.detail || 'Selbstupdate fehlgeschlagen.')
  return true
}
async function alive(api: Engine, id: string) {
  try {
    return (await api.inspect(id)).State.Running
  } catch (e) {
    if (e instanceof Problem && e.status === 404) return false
    throw e
  }
}
export async function awaitHandoff(api: Engine) {
  // The replacement can answer health checks while the helper verifies it.
  // Never run recovery on the live replacement during that window.
  const job = active()
  while (job && active()?.token === job.token) {
    if (!(await alive(api, job.helper).catch(() => true)) && active()?.token === job.token) {
      set('selfHandoff', null)
      log('error', 'Updatehelfer unerwartet beendet. Prüfe Wiederherstellung.', 'other', job.c)
      break
    }
    await wait(1000)
  }
  const outcome = result()
  if (outcome) {
    set('selfResult', null)
    // The helper delivering the first upgrade may predate structured outcomes.
    const container = outcome.container ?? job?.c
    const notice = updateNotice(
      outcome.automatic,
      outcome.success,
      container,
      container && outcome.success ? undefined : outcome.detail,
    )
    const kind =
      outcome.automatic == null ? (outcome.success ? 'updated' : 'updateFailed') : notice.event
    log(outcome.success ? 'success' : 'error', outcome.detail, kind, container)
    void notify(notice)
  }
}
async function runHelper() {
  const job = active()
  if (!job || job.token !== process.argv[2]) throw new Problem('Kein Auftrag für diesen Helfer.')
  const { c } = job
  try {
    await update(
      docker,
      c,
      () => {
        const config = policies([c])
        return (
          active()?.token === job.token &&
          (job.automatic ? autoStillAllowed(config, c) : !restriction(config, c.name, c.state, false))
        )
      },
      true,
    )
    set('selfResult', {
      success: true,
      automatic: job.automatic,
      container: { name: c.name, image: c.image },
      detail: c.name + ' · DockOttr erfolgreich aktualisiert.',
    })
  } catch (error) {
    const checks = get<Record<string, { failed?: string; detail: string }>>('checks', {})
    const detail =
      'Selbstupdate fehlgeschlagen. ' +
      (error instanceof Problem ? error.message : 'Bitte Verlauf prüfen.')
    if (checks[c.name]) {
      checks[c.name].failed = c.digest
      checks[c.name].detail = detail
      set('checks', checks)
    }
    set('selfResult', {
      success: false,
      automatic: job.automatic,
      container: { name: c.name, image: c.image },
      detail,
    })
  } finally {
    set('selfHandoff', null)
  }
}
if (import.meta.main) await runHelper()
