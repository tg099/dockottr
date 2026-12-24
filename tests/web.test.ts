import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { createServer as createEngine } from 'node:http'
import type { Snapshot } from '../shared.ts'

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
  const updated = { previous: old, defaults: { minutes: 15, auto: false }, rules: [] }
  assert.equal((await post('settings', updated)).status, 200)
  assert.equal((await post('settings', updated)).status, 409)
  assert.equal((await state()).settings.defaults.minutes, 15)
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
    minutes: 60,
    auto: false,
    members: [],
  }
  const payload = { ...settings, previous: JSON.stringify(settings), rules: [folder] }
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
  assert.equal(saved.rules[0].name, 'Medien')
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
  assert.equal((await request(path, undefined, viewerCookie)).status, 200)
  assert.equal((await request('settings', updated, viewerCookie)).status, 403)
  const batch = { targets: [{ id: 'a'.repeat(64), digest: 'sha256:' + 'b'.repeat(64) }] }
  assert.equal((await request('update-all', batch, viewerCookie)).status, 403)
  assert.equal((await post('update-all', { targets: [] })).status, 400)
  assert.equal((await post('update-all', batch)).status, 409)
  assert.equal(
    (
      await post('channels', {
        service: 'Gotify',
        name: 'test',
        url: 'https://example.org',
        secret: 'hidden-key',
        enabled: false,
      })
    ).status,
    200,
  )
  assert.ok(!JSON.stringify(await state()).includes('hidden-key'))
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
