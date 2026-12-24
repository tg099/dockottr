import { after, beforeEach, test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { defaults, notificationEvents } from '../shared.ts'

const dir = mkdtempSync(tmpdir() + '/dockottr-notices-')
process.env.DATA_DIR = dir
process.env.DOCKER_SOCKET = dir + '/unused.sock'
const { db, set, events } = await import('../server/store.ts')
const { docker } = await import('../server/docker.ts')
const { Monitor } = await import('../server/monitor.ts')
const { awaitHandoff } = await import('../server/self.ts')
beforeEach(() => {
  set('checks', {})
  set('settings', defaults)
})
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function capture(t: TestContext) {
  const legacy = { service: 'ntfy', enabled: true, url: 'https://example.invalid', target: 'legacy' }
  set('channels', [
    legacy,
    { ...legacy, target: 'empty', events: [] },
    { ...legacy, target: 'paused', enabled: false },
    ...notificationEvents.map((event) => ({ ...legacy, target: event, events: [event] })),
  ])
  const received: Record<string, string[]> = {}
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const target = new URL(url).pathname.slice(1)
    received[target] ??= []
    received[target].push(String(init.body))
    return new Response()
  })
  return received
}

const old = 'sha256:' + '1'.repeat(64)
const fresh = 'sha256:' + '2'.repeat(64)
const container = {
  Id: 'a'.repeat(64),
  ImageID: old,
  Names: ['/web'],
  Image: 'example/web',
  State: 'exited',
  HostConfig: { NetworkMode: 'bridge' },
}
const image = async (id: string) => ({
  Id: id,
  Config: { Hostname: '', Image: container.Image },
  RepoDigests: ['repo@' + id],
  Os: 'linux',
  Architecture: 'amd64',
})

test('mixed scans are filtered per channel before batching and repeated scans stay quiet', async (t) => {
  const received = capture(t)
  const monitor = new Monitor({
    ...docker,
    list: async () => [
      container,
      { ...container, Id: 'b'.repeat(64), Names: ['/db'], Image: 'example/db' },
    ],
    image,
    distribution: async (name) => ({ Descriptor: { digest: name === container.Image ? fresh : '' } }),
  })
  await monitor.run('manual')
  await monitor.run('manual')
  assert.deepEqual(Object.keys(received).sort(), ['available', 'checkFailed', 'legacy'])
  assert.deepEqual(received.available, ['Update verfügbar für web (example/web)'])
  assert.deepEqual(received.checkFailed, ['db · Registry liefert keinen gültigen Digest.'])
  assert.equal(received.legacy.length, 1)
  assert.deepEqual(
    received.legacy[0].split('\n').sort(),
    [...received.available, ...received.checkFailed].sort(),
  )
})

test('automatic and manual installations send separate success and failure events', async (t) => {
  const received = capture(t)
  set('settings', { ...defaults, defaults: { minutes: 15, auto: true }, runningOnly: false })
  let fails = true
  const monitor = new Monitor({
    ...docker,
    list: async () => [container],
    distribution: async () => ({ Descriptor: { digest: fresh } }),
    image: (id) => image(id === container.Image ? fresh : id),
    inspect: async (id) => ({
      Id: id,
      Image: id === container.Id ? old : fresh,
      Name: '/web',
      RestartCount: 0,
      State: { Running: false, Status: container.State },
      HostConfig: { ...container.HostConfig, AutoRemove: false },
      Config: { Hostname: '', Image: container.Image },
      Mounts: [],
      NetworkSettings: { Networks: {} },
    }),
    pull: async () => {
      if (fails) throw Error()
    },
    rename: async () => {},
    create: async () => ({ Id: 'new' }),
    remove: async () => {},
  })
  await monitor.run('manual')
  for (fails of [true, false]) {
    await monitor.install(monitor.containers[0], true)
    await monitor.install(monitor.containers[0], false)
  }
  assert.deepEqual(received.autoUpdated, ['web · Automatisch aktualisiert'])
  assert.deepEqual(received.manualUpdated, ['web · Manuell aktualisiert'])
  assert.equal(received.autoFailed.length, 1)
  assert.match(received.autoFailed[0], /Automatisches Update fehlgeschlagen/)
  assert.equal(received.manualFailed.length, 1)
  assert.match(received.manualFailed[0], /Manuelles Update fehlgeschlagen/)
  assert.equal(received.legacy.length, 5)
  assert.ok(!received.empty && !received.paused)
  assert.deepEqual(
    events()
      .slice(0, 4)
      .map((e) => e.kind),
    ['manualUpdated', 'autoUpdated', 'manualFailed', 'autoFailed'],
  )
  // A new manifest can still point at the same local platform image.
  monitor.api.image = async () => ({ ...(await image(old)), RepoDigests: ['repo@' + fresh] })
  await monitor.install(monitor.containers[0], true)
  assert.equal(events()[0].kind, 'other')
  assert.equal(received.legacy.length, 5)
})

test('the self-update handoff retains the update mode across a restart', async (t) => {
  const received = capture(t)
  set('selfResult', { automatic: true, success: true, detail: 'done' })
  await awaitHandoff(docker)
  set('selfResult', { automatic: false, success: false, detail: 'failed' })
  await awaitHandoff(docker)
  await awaitHandoff(docker)
  assert.deepEqual(received, {
    legacy: ['done', 'failed'],
    autoUpdated: ['done'],
    manualFailed: ['failed'],
  })
  assert.deepEqual(
    events()
      .slice(0, 2)
      .map((e) => e.kind),
    ['manualFailed', 'autoUpdated'],
  )
})
