import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { createServer as createEngine } from 'node:http'
import { notificationEvents, type Snapshot } from '../shared.ts'

test('first-admin race, sessions, viewer isolation, settings and channel secrets', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/dockottr-web-')
  const socket = dir + '/engine.sock'
  const image = 'sha256:' + 'b'.repeat(64)
  const item = {
    Id: 'f'.repeat(64),
    ImageID: image,
    Image: 'example/test@' + image,
    Names: ['/example'],
    State: 'running',
    HostConfig: { NetworkMode: 'bridge' },
    Labels: { 'net.unraid.docker.icon': 'https://example.invalid/never-fetch' },
  }
  const engine = createEngine((req, res) => {
    if (req.url?.includes('/stats?')) return res.end(JSON.stringify({ memory_stats: { usage: 4567 } }))
    if (req.url?.includes('/networks')) return res.end('[]')
    if (req.url?.includes('/' + item.Id + '/json'))
      return res.end(
        JSON.stringify({
          ...item,
          Name: '/example',
          Config: { Tty: true },
          State: { Status: 'running' },
        }),
      )
    if (req.url?.includes('/logs?')) return res.end('test log')
    if (!req.url?.includes('/containers/json?')) res.writeHead(404)
    res.end(JSON.stringify([item]))
  }).listen(socket)
  await once(engine, 'listening')
  const icon = readFileSync('public/otter.webp')
  mkdirSync(dir + '/cache')
  writeFileSync(dir + '/cache/example-icon.png', icon)
  writeFileSync(dir + '/cache/unused-icon.png', icon)
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as { port: number }
  server.close()
  const proc = spawn(process.execPath, ['server/main.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      DOCKER_SOCKET: socket,
      UNRAID_ICONS_DIR: dir + '/cache',
      DATA_DIR: dir,
      SETUP_CIDR: '',
    },
  })
  t.after(async () => {
    if (proc.exitCode === null) {
      proc.kill()
      await once(proc, 'exit')
    }
    engine.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await Promise.race([
    once(proc.stdout, 'data'),
    once(proc, 'exit').then(() => {
      throw Error('server exited')
    }),
  ])
  const request = (path: string, data?: unknown, cookie = '') =>
    fetch('http://127.0.0.1:' + port + '/api/' + path, {
      method: data ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json', 'X-DockOttr': '1' },
      body: JSON.stringify(data),
    })
  const cookie = (r: Response) => r.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await request('state')).status, 401)
  const creds = { name: 'root', password: 'abcdefgh' }
  const tooShort = 'abcdefg'
  const invalid = await request('setup', { ...creds, password: tooShort })
  assert.equal(invalid.status, 400)
  assert.match(((await invalid.json()) as { error: string }).error, /mindestens 8 Zeichen/)
  const responses = await Promise.all([request('setup', creds), request('setup', creds)])
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 403])
  const admin = cookie(responses.find((r) => r.ok)!)
  assert.equal((await request('setup', creds)).status, 403)
  const post = (path: string, data: unknown) => request(path, data, admin)
  const state = async () => (await (await request('state', undefined, admin)).json()) as Snapshot
  const initial = await state()
  const path = initial.containers[0].icon!.slice('/api/'.length)
  assert.ok(path.startsWith('icons/' + item.Id + '?v='))
  assert.ok(!JSON.stringify(initial).includes('never-fetch'))
  assert.equal((await request(path)).status, 401)
  assert.equal((await request('icons/unused', undefined, admin)).status, 404)
  const fetched = await request(path, undefined, admin)
  assert.equal(fetched.headers.get('content-type'), 'image/webp')
  assert.match(fetched.headers.get('cache-control')!, /private/)
  assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), icon)
  const old = JSON.stringify(initial.settings)
  const start = { date: '2026-04-04', time: '16:00', timeZone: 'Europe/Berlin' }
  const updated = { previous: old, defaults: { minutes: 1440, auto: true, start }, rules: [] }
  for (const invalid of [
    { time: '24:00' },
    { time: '1:5' },
    { date: '2026-02-30' },
    { timeZone: 'unknown' },
  ]) {
    const defaults = { ...updated.defaults, start: { ...start, ...invalid } }
    assert.equal((await post('settings', { ...updated, defaults })).status, 400)
  }
  assert.equal(
    (await post('settings', { ...updated, defaults: { minutes: 0, auto: false, start } })).status,
    400,
  )
  assert.equal(
    (await post('settings', { ...updated, defaults: { minutes: 0, auto: true } })).status,
    400,
  )
  assert.equal((await post('settings', updated)).status, 200)
  assert.equal((await post('settings', updated)).status, 409)
  assert.deepEqual((await state()).settings.defaults, updated.defaults)
  assert.equal((await state()).containers[0].auto, true)
  assert.deepEqual((await state()).containers[0].start, start)
  assert.ok((await state()).containers[0].nextCheck)
  writeFileSync(
    dir + '/folderview2.json',
    JSON.stringify({ source: { name: 'Medien', regex: 'media', actions: ['hidden'] } }),
  )
  const { settings, folderView } = await state()
  assert.deepEqual(folderView.folders, [{ id: 'source', name: 'Medien', members: [] }])
  const folder = {
    kind: 'folder',
    folderId: 'source',
    id: randomUUID(),
    name: 'Client',
    start: { ...start, time: '07:30' },
    minutes: 60,
    auto: false,
    members: [],
  }
  const payload = {
    ...settings,
    previous: JSON.stringify(settings),
    defaults: { minutes: 1, auto: true },
    rules: [{ ...folder, minutes: 3 }],
  }
  for (const invalid of [
    { minutes: 0, auto: true },
    { minutes: -1 },
    { minutes: 0.5 },
    { updates: 'blocked', auto: true },
  ]) {
    assert.equal(
      (await post('settings', { ...payload, rules: [{ ...folder, ...invalid }] })).status,
      400,
    )
  }
  assert.equal(
    (await post('settings', { ...payload, rules: [{ ...folder, folderId: 'unknown' }] })).status,
    409,
  )
  assert.equal(
    (await post('settings', { ...payload, rules: [{ ...folder, members: ['foreign'] }] })).status,
    400,
  )
  assert.equal(
    (await post('settings', { ...payload, rules: [folder, { ...folder, id: randomUUID() }] })).status,
    400,
  )
  assert.equal((await post('settings', payload)).status, 200)
  const saved = (await state()).settings
  assert.deepEqual(saved.defaults, { minutes: 1, auto: true })
  assert.equal(saved.rules[0].minutes, 3)
  assert.equal(saved.rules[0].name, 'Medien')
  assert.deepEqual(saved.rules[0].start, folder.start)
  assert.deepEqual(saved.rules[0].members, [])
  writeFileSync(dir + '/folderview2.json', '[]')
  assert.equal(
    (await post('settings', { ...saved, previous: JSON.stringify(saved), rules: [] })).status,
    200,
  )
  const viewer = { ...creds, name: 'reader', role: 'viewer' }
  assert.equal((await post('users', { ...viewer, password: tooShort })).status, 400)
  assert.equal((await post('users', viewer)).status, 200)
  const viewerCookie = cookie(await request('login', viewer))
  const install = {
    app: 'immich',
    account: 'admin@example.org',
    password: 'testing123',
    address: '127.0.0.1',
    port: 2283,
  }
  assert.ok(initial.store)
  assert.equal((await (await request('state', undefined, viewerCookie)).json()).store, undefined)
  assert.equal((await request('store/drives', {})).status, 401)
  assert.equal((await request('store/drives', {}, viewerCookie)).status, 403)
  assert.equal((await post('store/drives', {})).status, 400)
  assert.equal(
    (await post('store/install', { ...install, storage: { media: { root: '/etc' } } })).status,
    409,
  )
  assert.equal((await request('store/install', install)).status, 401)
  assert.equal((await request('store/install', install, viewerCookie)).status, 403)
  assert.equal((await post('store/install', { ...install, image: 'untrusted' })).status, 400)
  assert.equal((await post('store/install', { ...install, app: 'unknown' })).status, 400)
  for (const endpoint of ['live', 'logs/' + item.Id, 'series?name=example&range=60000'])
    assert.equal((await request(endpoint)).status, 401)
  assert.equal((await request('control', { id: item.Id, action: 'stop' }, viewerCookie)).status, 403)
  assert.equal((await request('logs/' + item.Id, undefined, viewerCookie)).status, 403)
  assert.equal((await post('control', { id: item.Id, action: 'remove' })).status, 400)
  assert.equal((await request('logs/' + item.Id + '?tail=9999', undefined, admin)).status, 400)
  assert.deepEqual(await (await request('logs/' + item.Id, undefined, admin)).json(), {
    lines: [{ stream: 'tty', text: 'test log' }],
  })
  const live = await (await request('live', undefined, viewerCookie)).json()
  assert.equal(live.rows[0].values.memory, 4567)
  assert.ok(!JSON.stringify(live).includes('never-fetch'))
  const series = await (await request('series?name=example&range=60000', undefined, viewerCookie)).json()
  assert.equal(series.points[0].values.ram[0], 4567)
  assert.equal((await request('series?name=example&range=-1', undefined, admin)).status, 400)
  assert.equal((await request('history')).status, 401)
  assert.equal((await request('history?filter=installed', undefined, viewerCookie)).status, 200)
  assert.equal((await request('history?filter=invalid', undefined, admin)).status, 400)
  assert.equal((await request('history?page=-1', undefined, admin)).status, 400)
  assert.equal((await request('history/clear', { confirm: true }, viewerCookie)).status, 403)
  assert.equal((await post('history/clear', {})).status, 400)
  const beforeClear = await state()
  assert.ok(beforeClear.events.length)
  assert.equal((await post('history/clear', { confirm: true })).status, 200)
  const afterClear = await state()
  assert.deepEqual(afterClear.events, [])
  assert.deepEqual(afterClear.settings, beforeClear.settings)
  assert.equal(afterClear.containers[0].time, beforeClear.containers[0].time)
  assert.equal((await request(path, undefined, viewerCookie)).status, 200)
  assert.equal((await request('settings', updated, viewerCookie)).status, 403)
  const batch = { targets: [{ id: 'a'.repeat(64), digest: 'sha256:' + 'b'.repeat(64) }] }
  assert.equal((await request('update-all', batch, viewerCookie)).status, 403)
  assert.equal((await post('update-all', { targets: [] })).status, 400)
  assert.equal((await post('update-all', batch)).status, 409)
  const delivered: string[] = []
  let delivery = ''
  const receiver = createEngine((req, res) => {
    req.on('data', (chunk) => {
      delivery += chunk
    })
    delivered.push(String(req.headers['x-gotify-key']))
    res.end()
  }).listen(0, '127.0.0.1')
  await once(receiver, 'listening')
  t.after(() => {
    receiver.close()
  })
  const channel = {
    service: 'Gotify',
    name: 'test',
    url: 'http://127.0.0.1:' + (receiver.address() as { port: number }).port,
    secret: 'hidden-key',
    enabled: false,
  }
  assert.equal((await post('channels', channel)).status, 200)
  const [savedChannel] = (await state()).channels
  assert.deepEqual(savedChannel.events, notificationEvents)
  const endpoint = 'channels/' + savedChannel.id
  const change = { action: 'events', events: ['autoUpdated', 'checkFailed'] }
  assert.equal((await request(endpoint, change, viewerCookie)).status, 403)
  for (const events of [undefined, ['unknown'], ['available', 'available']])
    assert.equal((await post(endpoint, { action: 'events', events })).status, 400)
  assert.equal((await post(endpoint, { ...change, secret: 'ignored', enabled: true })).status, 200)
  assert.deepEqual((await state()).channels[0], { ...savedChannel, events: change.events })
  assert.equal((await post('channels', { ...channel, events: ['available'] })).status, 200)
  assert.equal((await post(endpoint, { ...change, language: 'system' })).status, 400)
  assert.equal((await post(endpoint, { ...change, language: 'en' })).status, 200)
  assert.equal((await post(endpoint, { action: 'events', events: [] })).status, 200)
  assert.equal((await state()).channels[0].language, 'en')
  assert.deepEqual(
    (await state()).channels.map((c) => c.events),
    [[], ['available']],
  )
  assert.equal((await post(endpoint, { action: 'test' })).status, 200)
  assert.deepEqual(delivered, ['hidden-key'])
  assert.match(JSON.parse(delivery).title, /Test message/)
  assert.match(JSON.parse(delivery).message, /Gotify connection is working/)
  const serialized = JSON.stringify(await state())
  assert.ok(!serialized.includes(channel.secret) && !serialized.includes(channel.url))
  assert.deepEqual(
    ((await (await request('state', undefined, viewerCookie)).json()) as Snapshot).channels,
    [],
  )
  assert.equal((await post('users/' + initial.users[0].id, { remove: true })).status, 400)
  const viewerId = (await state()).users.find((user) => user.name === viewer.name)!.id
  assert.equal((await post('users/' + viewerId, { password: tooShort })).status, 400)
  assert.equal((await post('users/' + viewerId, { password: 'reset123' })).status, 200)
  assert.equal((await post('password', { current: creds.password, password: tooShort })).status, 400)
  assert.equal((await post('password', { current: creds.password, password: 'changed8' })).status, 200)
  assert.equal((await request('state', undefined, admin)).status, 401)
  assert.equal((await request('login', creds)).status, 401)
  assert.equal((await request('login', { ...creds, password: 'changed8' })).status, 200)
})
