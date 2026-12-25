import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import type { Engine, Inspect, Listed } from '../server/docker.ts'
import type { AppInstall } from '../server/apps.ts'
import { mountPoints, safeDirectory } from '../server/scan-drives.ts'
import { privateAddress } from '../shared.ts'

const dir = mkdtempSync(tmpdir() + '/dockottr-apps-')
process.env.DATA_DIR = dir
delete process.env.STORE_ROOT
delete process.env.STORE_MEDIA_ROOT
delete process.env.STORE_DRIVES
const { db, get, set, events } = await import('../server/store.ts')
const { docker } = await import('../server/docker.ts')
const { installSchema, inventory, installApp, recoverInstall, checkInstall } =
  await import('../server/apps.ts')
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
    RestartPolicy?: { Name: string }
    Memory?: number
    NanoCpus?: number
    Mounts?: object[]
    ReadonlyRootfs?: boolean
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
      { storage: { raw: { root: '/mnt/fast' } } },
      { storage: { postgres: { root: '/' } } },
      { storage: { media: { root: '', folder: 'other' } } },
      ...[
        '.',
        '..',
        '../out',
        '/etc',
        'abc/../etc',
        'a:b',
        'a\\b',
        'abc/',
        'a//b',
        'foo\n',
        '.hidden',
        'a/..',
        'a/.private',
        'x'.repeat(161),
      ].map((folder) => ({ storage: { media: { root: '/mnt/fast', folder } } })),
      ...['/mnt/fast:/etc', 'relative', '/mnt/../etc', '/mnt/fast/../data', '/mnt/test\0'].map(
        (root) => ({ storage: { config: { root } } }),
      ),
      { restart: 'custom' },
      { cpu: 0 },
      { cpu: 2.33 },
      { memory: 10 },
      { memory: 1024.5 },
      { timeZone: 'UTC\nBAD=value' },
      { timeZone: 'Neverland' },
    ])
      assert.ok(!installSchema.safeParse({ ...input, ...bad }).success)
  }
})
test('only Nextcloud interprets an initial password hyphen as an installer option', () => {
  const password = '-starts-with-hyphen'
  assert.throws(() => installSchema.parse({ ...nextcloud, password }), /Bindestrich/)
  assert.equal(installSchema.parse({ ...immich, password }).password, password)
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

test('mount discovery decodes Linux names and excludes read-only, virtual and unrelated filesystems', () => {
  const info = String.raw`101 100 8:1 / /mnt/disk1 ro,relatime - xfs /dev/sda1 rw
102 100 0:4 / /mnt/user ro - fuse.shfs shfs rw,allow_other
103 100 0:5 / /mnt/user0 ro - fuse.shfs shfs rw
104 100 0:6 / /mnt/disks/Photo\040Drive ro - ext4 /dev/sdc rw
105 100 8:2 / /mnt/disk2 ro - ext4 /dev/sdb ro
106 100 0:3 / /mnt/tmp rw - tmpfs tmpfs rw
107 100 8:3 / /etc rw - xfs /dev/sdd rw
108 100 8:4 / /mnt ro - xfs /dev/sde rw`
  const { points, allMounts } = mountPoints(info)
  assert.ok(allMounts.has('/mnt/tmp'))
  assert.deepEqual(
    [...points],
    [
      ['/mnt/disk1', 'xfs'],
      ['/mnt/user', 'fuse.shfs'],
      ['/mnt/disks/Photo Drive', 'ext4'],
    ],
  )
})

test('drive checks include the app directory, even for empty subfolders and hidden nested mounts', async () => {
  const root = mkdtempSync(dir + '/drive-')
  mkdirSync(root + '/photos')
  symlinkSync(dir, root + '/photos/immich', 'dir')
  symlinkSync(dir, root + '/nextcloud', 'dir')
  const mounts = new Set([root + '/photos/cache'])
  assert.equal(await safeDirectory(root, 'photos/immich', mounts), false)
  assert.equal(await safeDirectory(root, 'nextcloud', mounts), false)
  assert.equal(await safeDirectory(root, 'photos/cache/immich', mounts), false)
  assert.equal(await safeDirectory(root, 'photos/nextcloud', mounts), true)
  assert.equal(await safeDirectory(root, 'a'.repeat(160) + '/immich', mounts), true)
})

const fast = { path: '/mnt/fast', filesystem: 'xfs', total: 1024, free: 768 }
const user = { path: '/mnt/user', filesystem: 'fuse.shfs', total: 4096, free: 2048 }
const self = {
  ...container('dockottr'),
  Id: process.env.HOSTNAME || '---',
  Labels: { 'io.dockottr.self': 'true' },
}

test('storage is restricted to approved roots, with stricter choices for the database', () => {
  const state = {
    ...inventory([]),
    roots: ['/srv/data'],
    drives: [
      fast,
      user,
      { ...fast, path: '/mnt/remote', filesystem: 'nfs4' },
      { ...fast, path: '/mnt/full', free: 0 },
    ],
  }
  for (const root of ['/etc', '/mnt/unknown', '/srv/data/subfolder', '/mnt/full'])
    assert.throws(() => checkInstall(state, { ...immich, storage: { media: { root } } }))
  assert.throws(() => checkInstall({ ...state, media: '/mnt/full' }, immich), /Speicherplatz/)
  for (const root of ['/mnt/user', '/mnt/remote', '/srv/data'])
    assert.throws(
      () => checkInstall(state, { ...nextcloud, storage: { postgres: { root } } }),
      /PostgreSQL/,
    )
  checkInstall(state, {
    ...immich,
    storage: {
      config: { root: '/srv/data' },
      media: { root: user.path },
      postgres: { root: fast.path },
    },
  })
})

test('custom folders, local volumes and runtime options are applied to the intended services', async (t) => {
  process.env.STORE_DRIVES = '/srv/Files:/srv/Fast/:/srv/Files'
  process.env.STORE_ROOT = '/srv/Default/'
  t.after(() => {
    delete process.env.STORE_DRIVES
    delete process.env.STORE_ROOT
  })
  assert.deepEqual(inventory([]).roots, ['/srv/Default', '/srv/Files', '/srv/Fast'])
  const { api, created } = engine()
  await installApp(
    api,
    installSchema.parse({
      ...nextcloud,
      storage: {
        media: { root: '/srv/Files', folder: 'Personal data/Documents' },
        config: { root: '' },
      },
      timeZone: 'Europe/Berlin',
      cpu: 1.5,
      memory: 2048,
      restart: 'always',
    }),
    () => {},
  )
  const web = created.get('nextcloud')!
  const setup = [...created.entries()].find(([name]) => name.endsWith('-setup'))![1]
  assert.deepEqual(setup.HostConfig.Binds, web.HostConfig.Binds)
  assert.equal(setup.HostConfig.RestartPolicy?.Name, 'no')
  assert.match(
    web.HostConfig.Binds![1],
    /^\/srv\/Files\/Personal data\/Documents\/nextcloud\/[a-f0-9]{20}\/files:\/var\/www\/html\/data$/,
  )
  assert.match(web.HostConfig.Binds![0], /^dockottr-nextcloud-.+-html:/)
  assert.match(created.get('nextcloud-redis')!.HostConfig.Binds![0], /^dockottr-nextcloud-.+-redis:/)
  assert.equal(web.HostConfig.NanoCpus, 1.5e9)
  assert.equal(web.HostConfig.Memory, 2048 * 1024 ** 2)
  for (const name of ['nextcloud', 'nextcloud-redis', 'nextcloud-db']) {
    const service = created.get(name)!
    assert.equal(service.HostConfig.RestartPolicy?.Name, 'always')
    assert.ok(service.Env.includes('TZ=Europe/Berlin'))
    if (name !== 'nextcloud') {
      assert.equal(service.HostConfig.Memory, undefined)
      assert.equal(service.HostConfig.NanoCpus, undefined)
    }
  }
})

test('admin discovery isolates the probe and applies separate drives to all Immich mounts', async () => {
  const { api, created, running } = engine(self)
  let probes = 0
  api.helperOutput = async () => {
    probes++
    return { drives: [user, fast], invalid: false }
  }
  const monitor = new Monitor(api)
  await monitor.discover()
  const drives = await monitor.detectDrives()
  assert.deepEqual(drives, [fast, user])
  assert.deepEqual(monitor.store.drives, drives)
  const probe = [...created.values()][0]
  assert.equal(probe.HostConfig.NetworkMode, 'none')
  assert.equal(probe.HostConfig.ReadonlyRootfs, true)
  assert.equal(probe.HostConfig.Binds, undefined)
  assert.deepEqual(probe.HostConfig.Mounts, [
    {
      Type: 'bind',
      Source: '/mnt',
      Target: '/mnt',
      ReadOnly: true,
      BindOptions: { ReadOnlyForceRecursive: true },
    },
  ])
  assert.equal(running.size, 1)
  await installApp(
    api,
    {
      ...immich,
      storage: {
        media: { root: user.path, folder: 'Photos' },
        config: { root: fast.path },
        postgres: { root: fast.path, folder: 'databases' },
      },
    },
    () => {},
  )
  assert.equal(probes, 3)
  const web = created.get('immich')!
  const key = web.Labels['io.dockottr.install']
  assert.deepEqual(web.HostConfig.Binds, [
    '/mnt/user/Photos/immich/' + key + '/library:/data',
    '/mnt/fast/immich/' + key + '/cache:/cache',
  ])
  assert.equal(
    created.get('immich-machine-learning')!.HostConfig.Binds![0],
    '/mnt/fast/immich/' + key + '/models:/cache',
  )
  assert.equal(
    created.get('immich-redis')!.HostConfig.Binds![0],
    '/mnt/fast/immich/' + key + '/redis:/data',
  )
  assert.equal(
    created.get('immich-db')!.HostConfig.Binds![0],
    '/mnt/fast/databases/immich/' + key + '/postgres:/var/lib/postgresql',
  )
  assert.equal(running.size, 5)
})

test('drive removal during pull aborts before starting services and probe errors release the engine', async () => {
  const { api, images, running } = engine(self)
  api.helperOutput = async () => ({ drives: images.length ? [] : [fast], invalid: false })
  await assert.rejects(
    installApp(api, { ...immich, storage: { media: { root: fast.path } } }, () => {}),
    /Speicherort/,
  )
  assert.deepEqual([...running.keys()], [self.Id])
  const monitor = new Monitor(api)
  await monitor.discover()
  monitor.store.drives = [fast]
  api.helperOutput = async () => {
    throw Error('unavailable')
  }
  await assert.rejects(monitor.detectDrives(), /Laufwerke/)
  assert.equal(monitor.store.drives, undefined)
  assert.equal(monitor.busy, '')
  assert.equal(running.size, 1)
  api.helperOutput = async () => ({ drives: [fast], invalid: true })
  await assert.rejects(
    installApp(api, { ...immich, storage: { config: { root: fast.path, folder: 'link' } } }, () => {}),
    /Verknüpfungen/,
  )
  assert.equal(running.size, 1)
})

test('installed app storage lists volume names and bind paths from the matching installation only', () => {
  const Labels = { 'io.dockottr.app': 'nextcloud', 'io.dockottr.install': 'first' }
  const main = {
    ...container('nextcloud'),
    Labels,
    Mounts: [
      { Type: 'bind', Source: '/mnt/disk1/nextcloud/first/files', Destination: '/var/www/html/data' },
      {
        Type: 'volume',
        Name: 'webdata',
        Source: '/var/lib/docker/volumes/webdata/_data',
        Destination: '/var/www/html',
      },
    ],
  }
  const mounts = inventory([
    main,
    { ...main, ...container('other'), Labels: { ...Labels, 'io.dockottr.install': 'other' } },
    { ...main, ...container('setup'), Labels: { ...Labels, 'io.dockottr.helper': 'true' } },
  ]).existing.nextcloud?.mounts
  assert.deepEqual(mounts, [
    {
      service: 'nextcloud',
      source: '/mnt/disk1/nextcloud/first/files',
      destination: '/var/www/html/data',
    },
    { service: 'nextcloud', source: 'webdata', destination: '/var/www/html' },
  ])
})
