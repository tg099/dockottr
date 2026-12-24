import { test, after } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import {
  resolve,
  autoEnabled,
  restriction,
  defaults,
  notificationEvents,
  type Container,
  type Rule,
  type Channel,
} from '../shared.ts'
import type { Inspect } from '../server/docker.ts'

const dir = mkdtempSync(tmpdir() + '/dockottr-')
process.env.DATA_DIR = dir
process.env.SETUP_CIDR = '192.168.10.0/24'
process.env.TRUSTED_PROXY = '127.0.0.1'
const { db, set } = await import('../server/store.ts')
const { allowed } = await import('../server/auth.ts')
const { notification } = await import('../server/notify.ts')
const { pinned, splitImage, docker, blocked } = await import('../server/docker.ts')
const { due, Monitor } = await import('../server/monitor.ts')
const { replacement } = await import('../server/update.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const rule = (kind: Rule['kind'], name: string, auto = false): Rule => ({
  id: name + kind,
  kind,
  name,
  minutes: 60,
  auto,
  members: ['Nextcloud-db'],
})
test('container > ordered groups > ordered substrings > defaults', () => {
  const name = 'Nextcloud-db'
  const config = {
    ...defaults,
    rules: [
      rule('match', 'cloud'),
      rule('match', 'next'),
      rule('group', 'first'),
      rule('group', 'second'),
      rule('container', name),
    ],
  }
  assert.equal(resolve(config, name).source, name + 'container')
  config.rules.pop()
  assert.equal(resolve(config, name).source, 'firstgroup')
  assert.equal(resolve(config, 'NEXTCLOUD').source, 'cloudmatch')
  assert.deepEqual(resolve(config, 'other'), { minutes: 360, auto: false, source: '', start: undefined })
})
test('scheduler respects manual-only and due times', () => {
  const row = { minutes: 5, time: 1 } as Container
  assert.ok(due(row, 300001))
  assert.ok(!due(row, 300000))
  assert.ok(!due({ ...row, minutes: 0, time: 0 }, 300000))
})
test('default automation applies only without a matching rule and never to DockOttr itself', () => {
  const config = {
    ...defaults,
    defaults: { minutes: 15, auto: true },
    rules: [rule('group', 'databases'), rule('match', 'web'), rule('container', 'cache')],
  }
  assert.deepEqual(resolve(config, 'new'), { minutes: 15, auto: true, source: '', start: undefined })
  for (const name of ['Nextcloud-db', 'web-1', 'cache']) {
    assert.equal(autoEnabled(config, { name }), false)
    assert.equal(resolve(config, name).minutes, 60)
  }
  assert.equal(autoEnabled(config, { name: 'dockottr', self: true }), false)
  assert.equal(autoEnabled({ ...config, defaults: { minutes: 0, auto: true } }, { name: 'new' }), false)
})
test('only the configured proxy can supply a setup address inside the home subnet', async () => {
  assert.ok(await allowed('::ffff:127.0.0.1', '192.168.10.4'))
  assert.ok(!(await allowed('127.0.0.1', '203.0.113.1')))
  assert.ok(!(await allowed('127.0.0.2', '192.168.10.4')))
  assert.ok(!(await allowed('127.0.0.1')))
})
test('parses custom host ports, implicit tags, pinned digests and local IDs', () => {
  assert.deepEqual(splitImage('host:123/image'), { repo: 'host:123/image', tag: 'latest' })
  assert.deepEqual(splitImage('host:123/image:v2'), { repo: 'host:123/image', tag: 'v2' })
  assert.ok(pinned('app@sha256:abc'))
  assert.ok(pinned('sha256:' + '1'.repeat(64)))
  assert.ok(!pinned('ghcr.io/a/my-image:v2.1'))
  assert.ok(
    blocked({
      Labels: { 'io.dockottr.self': 'true' },
      Id: '1',
      Names: ['/app'],
      State: 'running',
      Image: 'app',
      ImageID: '2',
      HostConfig: { NetworkMode: 'bridge' },
    }),
  )
})
test('notification payloads and endpoint checks', () => {
  const channel: Channel = {
    name: 'test',
    id: '1',
    service: 'Gotify',
    events: [...notificationEvents],
    url: 'https://example.org/',
    enabled: true,
    target: 'hello',
    secret: 'token',
  }
  const gotify = notification(channel, 'ok')
  assert.equal(gotify.url, 'https://example.org/message')
  assert.equal(gotify.headers['X-Gotify-Key'], 'token')
  assert.equal(notification({ ...channel, service: 'ntfy' }, 'ok').headers.Authorization, 'Bearer token')
  assert.equal(
    notification({ ...channel, service: 'Telegram', target: '-99', secret: '22:abc' }, 'ok').url,
    'https://api.telegram.org/bot22:abc/sendMessage',
  )
  assert.deepEqual(
    JSON.parse(
      notification(
        { ...channel, service: 'Discord', url: 'https://discord.com/api/webhooks/10/test' },
        '@everyone',
      ).body,
    ).allowed_mentions.parse,
    [],
  )
  assert.throws(() => notification({ ...channel, service: 'Discord' }, 'bad'))
  assert.throws(() => notification({ ...channel, url: 'file:///tmp/' }, 'bad'))
})
test('replacement preserves data volumes and overrides while accepting new defaults', () => {
  const base = {
    Image: 'a',
    Hostname: '',
    Cmd: ['default'],
    Env: ['PATH=/bin'],
    Labels: { version: '1' },
  }
  const c = {
    Id: 'abcdefghijklm',
    Config: {
      ...base,
      Hostname: 'abcdefghijkl',
      Labels: { version: '1', custom: 'true' },
      Env: ['PATH=/bin', 'KEY=1'],
    },
    HostConfig: { NetworkMode: 'bridge' },
    NetworkSettings: { Networks: {} },
    Mounts: [{ Type: 'volume', Name: 'original', Destination: '/db', RW: true }],
  } as unknown as Inspect
  const config = replacement(c, base)
  assert.deepEqual(config.HostConfig.Binds, ['original:/db:rw'])
  assert.deepEqual(config.Labels, { custom: 'true' })
  assert.deepEqual(config.Env, ['KEY=1'])
  assert.equal(config.Hostname, undefined)
  c.HostConfig.AutoRemove = true
  assert.throws(() => replacement(c, base))
})
test('manual checks never upgrade, only opted-in scheduled checks may install', async () => {
  let checked = 0
  const id = 'a'.repeat(64)
  const old = 'sha256:' + '1'.repeat(64)
  const fresh = 'sha256:' + '2'.repeat(64)
  const monitor = new Monitor({
    ...docker,
    list: async () => [
      {
        Id: id,
        Names: ['/nextcloud'],
        Image: 'example/nextcloud',
        ImageID: old,
        State: 'running',
        HostConfig: { NetworkMode: 'bridge' },
      },
    ],
    image: async () => ({
      Id: old,
      Config: { Hostname: '', Image: 'example/nextcloud' },
      RepoDigests: ['repo@' + old],
      Os: 'linux',
      Architecture: 'amd64',
    }),
    distribution: async () => ({ Descriptor: { digest: fresh } }),
  })
  monitor.install = async () => {
    checked++
  }
  await monitor.run('scheduled')
  assert.equal(monitor.containers[0].status, 'available')
  assert.equal(checked, 0)
  set('settings', { ...defaults, rules: [rule('match', 'Nextcloud', true)] })
  await monitor.run('manual')
  assert.equal(checked, 0)
  await monitor.run('scheduled')
  assert.equal(checked, 0)
  monitor.history.nextcloud.time = 0
  await monitor.run('scheduled')
  await until(() => !monitor.busy)
  assert.equal(checked, 1)
  assert.throws(() => monitor.requestUpdates([{ id, digest: old }], 'tester'))

  const config = { ...defaults, defaults: { minutes: 15, auto: true } }
  set('settings', config)
  assert.equal(monitor.effective()[0].auto, true)
  await monitor.run('manual')
  await monitor.run('scheduled')
  await until(() => !monitor.busy)
  assert.equal(checked, 1)
  monitor.history.nextcloud.time = 0
  await monitor.run('scheduled')
  await until(() => !monitor.busy)
  assert.equal(checked, 2)

  set('settings', { ...config, rules: [rule('container', 'nextcloud')] })
  monitor.history.nextcloud.time = 0
  await monitor.run('scheduled')
  await until(() => !monitor.busy)
  assert.equal(monitor.effective()[0].auto, false)
  assert.equal(checked, 2)
})

async function until(ready: () => boolean) {
  for (let n = 0; n < 100; n++) {
    if (ready()) return
    await wait(5)
  }
  assert.fail('Expected job state was never reached')
}
test('only automation observes running-only, explicit blocks apply in both modes', async () => {
  const group = rule('match', 'cloud', true)
  const individual = { ...rule('container', 'nextcloud'), updates: 'blocked' as const }
  const config = { ...defaults, rules: [group, individual] }
  set('settings', config)
  const monitor = new Monitor()
  for (const automatic of [true, false]) {
    assert.ok(restriction(config, 'nextcloud', 'running', automatic))
    await assert.rejects(
      monitor.install({ name: 'nextcloud', state: 'running' } as Container, automatic),
      /gesperrt/,
    )
    assert.equal(restriction(config, 'nextcloud-db', 'running', automatic), '')
    for (const state of ['exited', 'created']) {
      assert.equal(!!restriction(config, 'nextcloud-db', state, automatic), automatic)
      assert.equal(
        !!restriction(
          { ...config, runningOnly: false, rules: [{ ...group, updates: 'running' }] },
          'nextcloud-db',
          state,
          automatic,
        ),
        automatic,
      )
    }
  }
  assert.equal(restriction({ ...config, runningOnly: false }, 'nextcloud-db', 'exited', true), '')
  assert.equal(resolve(config, 'nextcloud').auto, false)
  await assert.rejects(
    monitor.install({ name: 'cloud', state: 'exited' } as Container, true),
    /gesperrt/,
  )
})

test('overlapping single and batch updates reserve distinct names, skip locks, respect limits and run self last', async () => {
  const locked = { ...rule('container', 'c5'), updates: 'blocked' as const }
  set('settings', { ...defaults, rules: [rule('match', 'c', true), locked] })
  const digest = 'sha256:' + 'f'.repeat(64)
  const old = 'sha256:' + 'a'.repeat(64)
  const rows = Array.from({ length: 7 }, (_, i) => ({
    Id: String(i).repeat(64),
    ImageID: old,
    Names: ['/c' + i],
    Image: 'docker/test' + i,
    State: i === 0 ? 'exited' : 'running',
    HostConfig: { NetworkMode: 'bridge' },
  }))
  const monitor = new Monitor({
    ...docker,
    list: async () => rows,
    image: async () => ({
      Id: old,
      Config: { Hostname: '', Image: 'example' },
      RepoDigests: ['repo@' + old],
      Os: 'linux',
      Architecture: 'amd64',
    }),
    distribution: async () => ({ Descriptor: { digest } }),
  })
  await monitor.run('manual')
  monitor.containers[6].self = true
  const targets = rows.map((c) => ({ id: c.Id, digest }))
  const pending = new Map<string, () => void>()
  const started: string[] = []
  monitor.install = async (c, automatic) => {
    assert.equal(automatic, false)
    started.push(c.name)
    await new Promise<void>((resolve) => pending.set(c.name, resolve))
    pending.delete(c.name)
    if (c.name === 'c1') throw new Error('test failure')
  }
  const request = (...indices: number[]) =>
    monitor.requestUpdates(
      indices.map((i) => targets[i]),
      'tester',
    )
  assert.equal(monitor.effective()[0].blocked, '')
  assert.ok(monitor.effective()[0].autoPaused)
  assert.equal(request(0).accepted, 1)
  await until(() => started.length === 1)
  assert.equal(request(1).accepted, 1)
  await until(() => started.length === 2)
  assert.throws(() => request(1), /bereits/)
  assert.throws(() => request(5), /gesperrt/)
  assert.deepEqual(request(0, 1, 6, 2, 2, 3, 4, 5), { accepted: 4, skipped: 4 })
  await until(() => started.length === 3)
  assert.deepEqual(started, ['c0', 'c1', 'c2'])
  assert.equal(monitor.effective().filter((c) => c.updatePhase === 'queued').length, 3)
  pending.get('c1')!()
  await until(() => started.length === 4)
  assert.equal(started[3], 'c3')
  set('settings', { ...defaults, rules: [locked, { ...locked, name: 'c4' }] })
  for (const done of pending.values()) done()
  await until(() => pending.has('c6'))
  assert.equal(pending.size, 1)
  assert.equal(monitor.restarting, true)
  assert.throws(() => request(0))
  pending.get('c6')!()
  await until(() => !monitor.busy)
  assert.deepEqual(started, ['c0', 'c1', 'c2', 'c3', 'c6'])
  assert.equal(monitor.installing, false)
})

test('self-update requires an explicit container rule for unattended installs', () => {
  const self = { self: true, name: 'dockottr' }
  assert.equal(autoEnabled({ ...defaults, rules: [rule('match', 'dock', true)] }, self), false)
  assert.equal(autoEnabled({ ...defaults, rules: [rule('container', 'dockottr', true)] }, self), true)
})
