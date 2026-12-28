import { after, beforeEach, test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import timers from 'node:timers/promises'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { defaults, notificationEvents, type Channel } from '../shared.ts'

const dir = mkdtempSync(tmpdir() + '/dockottr-notices-')
process.env.DATA_DIR = dir
process.env.DOCKER_SOCKET = dir + '/unused.sock'
const { db, set, events } = await import('../server/store.ts')
const { docker } = await import('../server/docker.ts')
const { Monitor } = await import('../server/monitor.ts')
const { awaitHandoff } = await import('../server/self.ts')
const { notification } = await import('../server/notify.ts')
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
  const titles: Record<string, string> = {}
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const target = new URL(url).pathname.slice(1)
    const title = new Headers(init.headers).get('Title')!
    titles[target] = Buffer.from(title.slice('=?UTF-8?B?'.length, -2), 'base64').toString()
    received[target] ??= []
    received[target].push(String(init.body))
    return new Response()
  })
  return { received, titles }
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
  const { received, titles } = capture(t)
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
  assert.equal(titles.available, 'DockOttr · Update verfügbar')
  assert.deepEqual(received.available, ['web · example/web'])
  assert.equal(titles.checkFailed, 'DockOttr · Prüfung fehlgeschlagen')
  assert.deepEqual(received.checkFailed, ['db · example/db\nRegistry liefert keinen gültigen Digest.'])
  assert.equal(titles.legacy, 'DockOttr · 2 Meldungen')
  assert.deepEqual(received.legacy, [
    'Prüfung fehlgeschlagen\n' +
      received.checkFailed[0] +
      '\n\nUpdate verfügbar\n' +
      received.available[0],
  ])
  assert.equal(events()[0].containerName, null)
  assert.equal(events().find((e) => e.kind === 'available')?.image, 'example/web')
  assert.equal(events().find((e) => e.kind === 'checkFailed')?.containerName, 'db')
})

function updateMonitor(pull: () => Promise<void>) {
  return new Monitor({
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
    pull,
    rename: async () => {},
    create: async () => ({ Id: 'new' }),
    remove: async () => {},
  })
}

test('scheduled scans announce only unqueued updates alongside automatic results', async (t) => {
  const { received } = capture(t)
  set('settings', {
    ...defaults,
    runningOnly: false,
    rules: [{ id: 'web', kind: 'container', name: 'web', members: [], minutes: 15, auto: true }],
  })
  const monitor = updateMonitor(async () => {})
  monitor.api.list = async () => [
    container,
    { ...container, Id: 'b'.repeat(64), Names: ['/db'], Image: 'example/db' },
  ]
  await monitor.run('scheduled')
  await t.waitFor(() => assert.equal(monitor.installing, false))
  assert.deepEqual(received, {
    available: ['db · example/db'],
    autoUpdated: ['web · example/web'],
    legacy: ['db · example/db', 'web · example/web'],
  })
})

test('a failed automatic update sends only the failure, even after another check', async (t) => {
  const { received } = capture(t)
  set('settings', { ...defaults, defaults: { minutes: 15, auto: true }, runningOnly: false })
  const monitor = updateMonitor(async () => {
    throw Error()
  })
  await monitor.run('scheduled')
  await t.waitFor(() => assert.equal(monitor.installing, false))
  monitor.history.web.time = 0
  await monitor.run('scheduled')
  assert.equal(received.available, undefined)
  assert.equal(received.autoFailed.length, 1)
  assert.deepEqual(received.legacy, received.autoFailed)
})

test('automatic and manual installations send separate success and failure events', async (t) => {
  const { received, titles } = capture(t)
  set('settings', { ...defaults, defaults: { minutes: 15, auto: true }, runningOnly: false })
  let fails = true
  const monitor = updateMonitor(async () => {
    if (fails) throw Error()
  })
  await monitor.run('manual')
  assert.equal(events()[0].containerName, 'web')
  for (fails of [true, false]) {
    await monitor.install(monitor.containers[0], true)
    await monitor.install(monitor.containers[0], false)
  }
  assert.equal(titles.autoUpdated, 'DockOttr · Automatisch aktualisiert')
  assert.equal(titles.manualUpdated, 'DockOttr · Manuell aktualisiert')
  assert.deepEqual(received.autoUpdated, ['web · example/web'])
  assert.deepEqual(received.manualUpdated, ['web · example/web'])
  assert.equal(received.autoFailed.length, 1)
  assert.match(titles.autoFailed, /Automatisches Update fehlgeschlagen/)
  assert.match(received.autoFailed[0], /web · example\/web\n.+/)
  assert.equal(received.manualFailed.length, 1)
  assert.match(titles.manualFailed, /Manuelles Update fehlgeschlagen/)
  assert.ok(
    events()
      .slice(0, 4)
      .every((e) => e.containerName === 'web' && e.image === container.Image),
  )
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
  const { received } = capture(t)
  const self = { name: 'otter', image: 'ghcr.io/tg099/dockottr:latest' }
  set('selfResult', { automatic: true, success: true, detail: 'done', container: self })
  await awaitHandoff(docker)
  assert.equal(events()[0].containerName, self.name)
  assert.equal(events()[0].image, self.image)
  // An older helper may still return a plain result without metadata.
  set('selfResult', { automatic: false, success: false, detail: 'failed' })
  await awaitHandoff(docker)
  await awaitHandoff(docker)
  assert.deepEqual(received, {
    legacy: ['otter · ' + self.image, 'failed'],
    autoUpdated: ['otter · ' + self.image],
    manualFailed: ['failed'],
  })
  assert.deepEqual(
    events()
      .slice(0, 2)
      .map((e) => e.kind),
    ['manualFailed', 'autoUpdated'],
  )
})

test('services present a clear status, protect formatting and keep credentials and private icons out', () => {
  const channel: Channel = {
    id: 'one',
    service: 'Discord',
    name: 'Private',
    events: ['autoFailed'],
    enabled: true,
    url: 'https://discord.com/api/webhooks/10/test',
    target: '-11',
    secret: '22:abc',
  }
  const container = { name: 'web_app', image: 'registry/app:dev', icon: '/api/icons/secret' }
  const notices = [{ event: 'autoFailed' as const, container, detail: '<test> & **failed** @everyone' }]
  const discord = JSON.parse(notification(channel, notices).body)
  assert.deepEqual(discord.allowed_mentions.parse, [])
  const [embed] = discord.embeds
  assert.match(embed.title, /Automatisches Update fehlgeschlagen/)
  assert.equal(embed.footer.text, 'DockOttr')
  assert.ok(embed.color)
  assert.ok(embed.description.includes('**web\\_app** · `registry/app:dev`'))
  assert.ok(!embed.description.includes('**failed**'))
  const telegram = JSON.parse(notification({ ...channel, service: 'Telegram' }, notices).body)
  assert.equal(telegram.parse_mode, 'HTML')
  assert.ok(telegram.text.includes('<b>web_app</b> · <code>registry/app:dev</code>'))
  assert.ok(telegram.text.includes('&lt;test&gt; &amp;'))
  const gotify = JSON.parse(notification({ ...channel, service: 'Gotify' }, notices).body)
  assert.match(gotify.title, /Automatisches Update fehlgeschlagen/)
  assert.equal(gotify.message, 'web_app · registry/app:dev\n' + notices[0].detail)
  assert.equal(gotify.priority, 5)
  const ntfy = notification({ ...channel, service: 'ntfy', target: 'test' }, notices)
  assert.equal(ntfy.headers.Tags, 'warning')
  assert.doesNotMatch(JSON.stringify([ntfy.body, telegram, gotify, discord]), /api\/icons|22:abc/)
})

test('large scans shorten whole rows without cutting markup or multibyte characters', () => {
  const notices = Array.from({ length: 200 }, (_, i) => ({
    event: 'checkFailed' as const,
    container: { name: 'worker-' + i, image: 'web/app:latest' },
    detail: 'Prüfung 🚫 <Fehler> '.repeat(50),
  }))
  const channel: Channel = {
    id: 'two',
    service: 'Telegram',
    name: 'Test',
    events: ['checkFailed'],
    enabled: true,
    url: 'https://example.invalid',
    target: '22',
    secret: '22:abc',
  }
  const { text } = JSON.parse(notification(channel, notices).body)
  assert.match(text, /200 Prüfungen fehlgeschlagen/)
  assert.match(text, /worker-0/)
  assert.match(text, /weitere im Verlauf/)
  assert.doesNotMatch(text, /�/)
  assert.ok(text.length < 4096)
  assert.equal(text.match(/<code>/g).length, text.match(/<\/code>/g).length)
  const { body } = notification({ ...channel, service: 'ntfy' }, notices)
  assert.ok(Buffer.byteLength(body) <= 4096)
  assert.match(body, /weitere im Verlauf/)
})

async function registryServer(t: TestContext, responses: [number, string, string?][]) {
  const calls: string[] = []
  const delays: number[] = []
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  t.mock.method(timers, 'setTimeout', async (ms: number) => {
    delays.push(ms)
    now += ms
  })
  const server = createServer((req, res) => {
    calls.push(req.method + ' ' + req.url)
    const [status, message, retryAfter] = responses.shift() ?? [200, '']
    if (retryAfter) res.setHeader('Retry-After', retryAfter)
    res.writeHead(status, { Connection: 'close' })
    res.end(JSON.stringify(status === 200 ? { Descriptor: { digest: old } } : { message }))
  })
  server.listen(process.env.DOCKER_SOCKET)
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await once(server, 'close')
  })
  return { calls, delays }
}

test('a Docker 500 and a wrapped registry limit recover without alerts, once per shared image', async (t) => {
  const { received } = capture(t)
  const { calls, delays } = await registryServer(t, [
    [500, 'upstream error'],
    [500, '429 Too Many Requests'],
  ])
  const monitor = new Monitor({
    ...docker,
    image,
    list: async () => [container, { ...container, Id: 'b'.repeat(64), Names: ['/copy'] }],
  })
  const previous = events()[0]?.id ?? 0
  await monitor.run('manual')
  assert.deepEqual(delays, [5000, 60000])
  assert.deepEqual(calls, Array(3).fill('GET /v1.47/distribution/example/web/json'))
  assert.deepEqual(
    monitor.containers.map((c) => c.status),
    ['current', 'current'],
  )
  assert.deepEqual(received, {})
  assert.equal(
    events().some((e) => e.id > previous && e.kind === 'checkFailed'),
    false,
  )
})

test('persistent throttling respects Retry-After and sends a single warning across checks', async (t) => {
  const { received } = capture(t)
  const { calls, delays } = await registryServer(t, [
    [429, '', '12'],
    [429, ''],
    [500, 'TOOMANYREQUESTS', '300'],
  ])
  const monitor = new Monitor({ ...docker, image, list: async () => [container] })
  await monitor.run('manual')
  await monitor.run('manual')
  assert.equal(calls.length, 3)
  assert.deepEqual(delays, [12000])
  assert.equal(monitor.containers[0].status, 'error')
  assert.deepEqual(received.checkFailed, [
    'web · example/web\nRegistry-Limit erreicht. Später erneut versuchen.',
  ])
})

test('server errors exhaust retries, while access, tag and pull failures are final', async (t) => {
  const { received } = capture(t)
  const { calls, delays } = await registryServer(t, [
    [503, ''],
    [502, ''],
    [500, ''],
    [500, 'unauthorized'],
    [500, 'manifest unknown'],
    [500, ''],
  ])
  const monitor = new Monitor({ ...docker, image, list: async () => [container] })
  for (let i = 0; i < 3; i++) await monitor.run('manual')
  await assert.rejects(docker.pull(container.Image), /HTTP 500/)
  assert.equal(calls.length, 6)
  assert.deepEqual(delays, [5000, 15000])
  assert.deepEqual(
    received.checkFailed.map((body) => body.split('\n')[1]),
    [
      'Docker-Anfrage fehlgeschlagen (HTTP 500).',
      'Registry verweigert den Zugriff. Zugang prüfen.',
      'Image oder Tag nicht gefunden.',
    ],
  )
})

test('throttling pauses only the affected registry and only for this scan', async (t) => {
  const { RegistryChecks } = await import('../server/registry.ts')
  const { TemporaryDockerError } = await import('../server/docker.ts')
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
  const calls: string[] = []
  const checks = new RegistryChecks({
    ...docker,
    distribution: async (name) => {
      calls.push(name)
      if (calls.length === 1) throw new TemporaryDockerError('limit', true)
      return { Descriptor: { digest: old } }
    },
  })
  const first = checks.get('ghcr.io/a/web')
  await new Promise((resolve) => setImmediate(resolve))
  const second = checks.get('ghcr.io/a/db')
  await checks.get('lscr.io/b/web')
  t.mock.timers.tick(59999)
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(calls, ['ghcr.io/a/web', 'lscr.io/b/web'])
  t.mock.timers.tick(1)
  await Promise.all([first, second])
  assert.deepEqual(calls.slice(2).sort(), ['ghcr.io/a/db', 'ghcr.io/a/web'])
})
