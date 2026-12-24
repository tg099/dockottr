import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import {
  resolve,
  autoEnabled,
  restriction,
  defaults,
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
  assert.deepEqual(resolve(config, 'other'), { minutes: 360, auto: false, source: '' })
})
test('scheduler respects manual-only and due times', () => {
  const row = { minutes: 5, time: 1 } as Container
  assert.ok(due(row, 300001))
  assert.ok(!due(row, 300000))
  assert.ok(!due({ ...row, minutes: 0, time: 0 }, 300000))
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
  assert.equal(checked, 1)
  await assert.rejects(monitor.run('update', id, old))
})

test('running-only and per-container exclusions block manual and automatic installs before pull', async () => {
  const group = rule('match', 'cloud', true)
  const individual = { ...rule('container', 'nextcloud'), updates: 'blocked' as const }
  const config = { ...defaults, rules: [group, individual] }
  assert.ok(restriction(config, 'nextcloud', 'running'))
  assert.ok(restriction(config, 'nextcloud-db', 'exited'))
  assert.equal(restriction(config, 'nextcloud-db', 'running'), '')
  assert.equal(restriction({ ...config, runningOnly: false }, 'nextcloud-db', 'exited'), '')
  assert.ok(
    restriction(
      { ...config, runningOnly: false, rules: [{ ...group, updates: 'running' }] },
      'nextcloud-db',
      'created',
    ),
  )
  assert.equal(resolve(config, 'nextcloud').auto, false)
  set('settings', config)
  const monitor = new Monitor()
  for (const automatic of [true, false]) {
    await assert.rejects(
      monitor.install({ name: 'nextcloud', state: 'running' } as Container, automatic),
      /gesperrt/,
    )
    await assert.rejects(
      monitor.install({ name: 'cloud', state: 'exited' } as Container, automatic),
      /gesperrt/,
    )
  }
})

test('self-update requires an explicit container rule for unattended installs', () => {
  const self = { self: true, name: 'dockottr' }
  assert.equal(autoEnabled({ ...defaults, rules: [rule('match', 'dock', true)] }, self), false)
  assert.equal(autoEnabled({ ...defaults, rules: [rule('container', 'dockottr', true)] }, self), true)
})
