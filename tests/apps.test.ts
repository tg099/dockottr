import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import type { Engine, Inspect, Listed } from '../server/docker.ts'
import type { AppInstall } from '../server/apps.ts'
import { privateAddress } from '../shared.ts'

const dir = mkdtempSync(tmpdir() + '/dockottr-apps-')
process.env.DATA_DIR = dir
delete process.env.STORE_ROOT
delete process.env.STORE_MEDIA_ROOT
const { db, get, set, events } = await import('../server/store.ts')
const { docker } = await import('../server/docker.ts')
const { installSchema, inventory, installApp, recoverInstall } = await import('../server/apps.ts')
const { Monitor } = await import('../server/monitor.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const nextcloud: AppInstall = {
  app: 'nextcloud',
  account: 'admin',
  password: 'Sonderzeichen-!$1"\\',
  address: '192.168.10.5',
  port: 8081,
}
const immich: AppInstall = { ...nextcloud, app: 'immich', account: 'admin@example.org', port: 2283 }
function container(name: string, image = 'example:latest'): Listed {
  return {
    Id: name + '-id',
    Names: ['/' + name],
    ImageID: 'sha256:example',
    Image: image,
    State: 'running',
    HostConfig: { NetworkMode: 'bridge' },
  }
}
type Created = {
  Image: string
  Labels: Record<string, string>
  Env: string[]
  HostConfig: {
    NetworkMode: string
    Binds?: string[]
    PortBindings?: object
    LogConfig?: { Type: string }
  }
}
function engine(...existing: Listed[]) {
  const running = new Map(existing.map((c) => [c.Id, c]))
  const created = new Map<string, Created>()
  const removed: string[] = []
  const images: string[] = []
  const api: Engine = {
    ...docker,
    list: async () => [...running.values()],
    pull: async (image) => {
      images.push(image)
    },
    createNetwork: async () => ({ Id: 'new-net' }),
    create: async (name, body) => {
      const config = body as Created
      const row = container(name, config.Image)
      created.set(name, config)
      running.set(row.Id, { ...row, Labels: config.Labels })
      return { Id: row.Id }
    },
    inspect: async (id) => {
      const done = id.endsWith('-admin-id')
      const State = done
        ? { Status: 'exited', Running: false, ExitCode: 0 }
        : { Status: 'running', Running: true, Health: { Status: 'healthy' } }
      return { State, RestartCount: 0 } as Inspect
    },
    start: async () => {},
    stop: async () => {},
    discard: async (id) => {
      assert.ok(running.delete(id))
      removed.push(id)
    },
    removeNetwork: async (id) => {
      removed.push(id)
    },
  }
  return { api, running, created, removed, images }
}
test('store accepts only private host addresses, valid app accounts and fixed templates', () => {
  for (const ip of ['10.0.2.1', '172.16.0.1', '172.31.0.9', '192.168.1.1', '127.0.0.1'])
    assert.ok(privateAddress(ip))
  for (const ip of [
    '0.0.0.0',
    '172.32.0.1',
    '8.8.8.8',
    '192.168.0.256',
    '10.00.1.1',
    '10.1.2.3/abc',
    '::',
  ])
    assert.ok(!privateAddress(ip))
  for (const input of [nextcloud, immich]) {
    assert.deepEqual(installSchema.parse(input), input)
    for (const bad of [
      { app: 'other' },
      { port: 1 },
      { port: 2.5e9 },
      { port: 2283.1 },
      { address: '0.0.0.0' },
      { password: 'short' },
      { password: '123456789\0' },
      { account: 'bad input' },
      { binds: ['/:/data'] },
      { HostConfig: { Privileged: true } },
    ])
      assert.ok(!installSchema.safeParse({ ...input, ...bad }).success)
  }
})
test('recognizes existing apps by image and only links managed web ports', () => {
  const existing = inventory([
    container('photos', 'ghcr.io/immich-app/immich-server:v4'),
    container('files', 'lscr.io/linuxserver/nextcloud:latest'),
  ]).existing
  assert.deepEqual(existing.immich, { name: 'photos', managed: false, url: undefined })
  assert.equal(existing.nextcloud?.name, 'files')
  const main = {
    ...container('immich'),
    Labels: { 'io.dockottr.app': 'immich' },
    Ports: [{ IP: '10.0.1.2', PublicPort: 12345, PrivatePort: 2283, Type: 'tcp' }],
  }
  assert.equal(inventory([main]).existing.immich?.url, 'http://10.0.1.2:12345')
  assert.equal(inventory([{ ...main, State: 'exited' }]).existing.immich?.url, undefined)
  assert.equal(
    inventory([container('database', 'ghcr.io/immich-app/postgres:19-vectorchord1.5.0')]).existing
      .immich,
    undefined,
  )
})
for (const input of [nextcloud, immich]) {
  test(input.app + ' creates private dependencies and only exposes the initialized app', async () => {
    const { app, address, port, password } = input
    const { api, created, running, images } = engine()
    const steps: string[] = []
    await installApp(api, input, (text) => steps.push(text))
    const main = created.get(app)!
    const database = created.get(app + '-db')!
    const pass = database.Env.find((e) => e.startsWith('POSTGRES_PASSWORD='))!.split('=')[1]
    assert.match(pass, /^[a-f0-9]{64}$/)
    assert.ok(main.Env.some((e) => e.endsWith('=' + pass)))
    assert.equal(running.size, app === 'immich' ? 4 : 3)
    assert.equal(images.length, running.size)
    assert.deepEqual(
      [...created.values()].filter((c) => c.HostConfig.PortBindings),
      [main],
    )
    assert.deepEqual(main.HostConfig.PortBindings, {
      [app === 'immich' ? '2283/tcp' : '80/tcp']: [{ HostIp: address, HostPort: String(port) }],
    })
    for (const c of running.values()) {
      const spec = created.get(c.Names[0].slice(1))!
      assert.equal(spec.HostConfig.NetworkMode, main.HostConfig.NetworkMode)
      assert.ok(spec.HostConfig.Binds?.every((b) => b.startsWith('dockottr-' + app + '-')))
      assert.ok(!JSON.stringify(spec).includes(JSON.stringify(password).slice(1, -1)))
    }
    const setup = [...created.entries()].find(([name]) => name.endsWith('-setup'))![1]
    assert.deepEqual(setup.HostConfig.Binds, main.HostConfig.Binds)
    assert.equal(setup.HostConfig.LogConfig?.Type, 'none')
    if (app === 'immich') {
      const helper = [...created.entries()].find(([name]) => name.endsWith('-admin'))![1]
      assert.deepEqual(JSON.parse(helper.Env[0].slice('ACCOUNT='.length)), {
        name: 'Admin',
        email: input.account,
        password,
      })
      assert.ok(helper.HostConfig.NetworkMode.startsWith('container:'))
      assert.ok(created.has('immich-machine-learning'))
      assert.ok(database.HostConfig.Binds?.[0].endsWith(':/var/lib/postgresql'))
    } else assert.ok(setup.Env.includes('NEXTCLOUD_ADMIN_PASSWORD=' + password))
    assert.ok(!steps.join('').includes(pass))
    assert.equal(get('appInstall', null), null)
    await assert.rejects(
      installApp(api, input, () => {}),
      /bereits vorhanden/,
    )
  })
}
test('Unraid uses new app directories and keeps PostgreSQL off the user share', async () => {
  const row = { ...container('other'), Labels: { 'net.unraid.docker.managed': 'dockerman' } }
  const { api, created } = engine(row)
  await installApp(api, immich, () => {})
  assert.match(
    created.get('immich')!.HostConfig.Binds![0],
    /^\/mnt\/user\/docker\/immich\/[a-f0-9]+\/library:\/data$/,
  )
  assert.match(created.get('immich-db')!.HostConfig.Binds![0], /^dockottr-immich-/)
})
test('rechecks conflicts after downloads, before any changes to containers', async () => {
  const { api, created, running } = engine()
  api.pull = async () => {
    running.set('busy', {
      ...container('busy'),
      Ports: [{ PublicPort: 2283, PrivatePort: 80, Type: 'tcp' }],
    })
  }
  await assert.rejects(
    installApp(api, immich, () => {}),
    /Port 2283/,
  )
  assert.equal(created.size, 0)
})
test('a dependency name conflict is caught before pulling images', async () => {
  const { api, images } = engine(container('immich-redis'))
  await assert.rejects(
    installApp(api, immich, () => {}),
    /immich-redis/,
  )
  assert.deepEqual(images, [])
})
test('a lost create response does not strand a setup container or store any credentials', async () => {
  const { api, running } = engine(container('other'))
  const create = api.create
  api.create = async (name, config) => {
    const result = await create(name, config)
    if (name.endsWith('-admin')) {
      const journal = JSON.stringify(get('appInstall', null))
      assert.ok(!journal.includes('Sonderzeichen') && !journal.includes(immich.account))
      throw Error('lost response')
    }
    return result
  }
  await assert.rejects(
    installApp(api, immich, () => {}),
    /lost response/,
  )
  assert.deepEqual([...running.keys()], ['other-id'])
  assert.equal(get('appInstall', null), null)
})
test('failed setup rolls back only this installation and leaves other containers alone', async () => {
  const { api, running, removed } = engine(container('other'))
  api.start = async (id) => {
    if (id.endsWith('-setup-id')) throw Error('setup failed')
  }
  await assert.rejects(
    installApp(api, nextcloud, () => {}),
    /setup failed/,
  )
  assert.deepEqual([...running.keys()], ['other-id'])
  assert.deepEqual(removed.slice(1), ['nextcloud-redis-id', 'nextcloud-db-id', 'new-net'])
  assert.equal(get('appInstall', null), null)
})
test('recovery checks ownership and can retry interrupted cleanup', async () => {
  const { api, removed, running } = engine(container('other'))
  const journal = { app: 'immich', key: 'test', network: 'new-net', ids: ['other-id'] }
  set('appInstall', journal)
  await assert.rejects(recoverInstall(api), /Containerkennung/)
  assert.deepEqual(removed, [])
  assert.deepEqual(get('appInstall', null), journal)
  running.get('other-id')!.Labels = { 'io.dockottr.install': 'test' }
  await recoverInstall(api)
  assert.deepEqual(removed, ['other-id', 'new-net'])
  assert.equal(get('appInstall', null), null)
})
test('reserves the engine before the first await and refreshes the store on completion', async () => {
  const { api } = engine()
  const gate = Promise.withResolvers<void>()
  api.pull = () => gate.promise
  const monitor = new Monitor(api)
  await monitor.discover()
  monitor.requestApp(nextcloud, 'tester')
  assert.equal(monitor.store.active, 'nextcloud')
  assert.throws(() => monitor.requestApp(immich, 'tester'), /nicht verfügbar/)
  await assert.rejects(monitor.run('manual'), /nicht möglich/)
  assert.throws(() => monitor.requestUpdates([], 'tester'), /nicht verfügbar/)
  gate.resolve()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(monitor.busy, '')
  assert.equal(monitor.store.active, undefined)
  assert.ok(monitor.store.existing.nextcloud?.managed)
  assert.ok(!JSON.stringify([monitor.store, events()]).includes('Sonderzeichen'))
})
