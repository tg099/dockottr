import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { autoEnabled, defaults, resolve, restriction, withFolders, type Rule } from '../shared.ts'

const dir = mkdtempSync(tmpdir() + '/dockottr-folders-')
process.env.DATA_DIR = dir
delete process.env.FOLDERVIEW_FILE
const { db, set } = await import('../server/store.ts')
const { parseFolders, readFolders, policies } = await import('../server/folders.ts')
const { Monitor } = await import('../server/monitor.ts')
const { docker } = await import('../server/docker.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const rows = [
  { name: 'web' },
  { name: 'app-1' },
  { name: 'App-1' },
  { name: 'worker', folderLabel: 'Media' },
  { name: 'other' },
]
const media = {
  name: 'Media',
  regex: '^app-[0-9]+$',
  containers: ['web', 'deleted', 'web'],
  actions: ['private'],
}
const file = dir + '/folderview2.json'
const write = (value: unknown) => writeFileSync(file, JSON.stringify(value))
const rule: Rule = {
  id: 'rule',
  kind: 'folder',
  folderId: 'stable',
  name: 'Media',
  members: [],
  minutes: 15,
  auto: true,
}
const config = { ...defaults, rules: [rule] }
test('FolderView2 matches names, labels and explicit members in plugin order without leaking actions', () => {
  assert.deepEqual(readFolders(rows), { folders: [], error: '' })
  const view = parseFolders(
    JSON.stringify({ stable: media, second: { name: 'Second', regex: 'web|other' } }),
    rows,
  )
  assert.deepEqual(view, {
    error: '',
    folders: [
      { id: 'stable', name: 'Media', members: ['app-1', 'web', 'worker'] },
      { id: 'second', name: 'Second', members: ['other'] },
    ],
  })
  assert.deepEqual(parseFolders('[]', rows), { folders: [], error: '' })
  assert.ok(parseFolders('{"x":{"name":"bad","regex":"["}}', rows).error)
  assert.ok(
    parseFolders('{"x":{"name":"bad","regex":"^(a+)+$"}}', [{ name: 'a'.repeat(60) + '!' }]).error,
  )
})

test('folder membership follows the ID across renames and changing containers, without persisting members', () => {
  write({ stable: media })
  const custom = { ...rule, folderId: undefined, kind: 'group' as const, id: 'group', members: ['web'] }
  const single = { ...custom, kind: 'container' as const, id: 'single', name: 'worker' }
  const match = { ...custom, kind: 'match' as const, id: 'match', name: 'app' }
  const settings = { ...config, rules: [match, rule, custom, single] }
  const active = withFolders(settings, readFolders(rows))
  assert.equal(resolve(active, 'web').source, 'group')
  assert.equal(resolve(active, 'worker').source, 'single')
  assert.equal(resolve(active, 'app-1').source, 'rule')
  assert.equal(resolve(active, 'App-1').source, 'match')
  assert.equal(autoEnabled(active, { name: 'app-1', self: true }), false)
  assert.equal(restriction(active, 'app-1', 'exited', false), '')
  assert.ok(restriction(active, 'app-1', 'exited', true))
  write({ stable: { name: 'New name', containers: ['other'] } })
  const changed = withFolders(config, readFolders(rows))
  assert.equal(changed.rules[0].name, 'New name')
  assert.equal(resolve(changed, 'app-1').source, '')
  assert.equal(resolve(changed, 'other').source, 'rule')
  assert.deepEqual(rule.members, [])
  write({ differentId: media })
  assert.equal(resolve(withFolders(config, readFolders(rows)), 'web').source, '')
})

test('monitor refreshes folder policies and applies them to scheduled and manual jobs', async () => {
  write({ stable: media })
  set('settings', config)
  const id = '1'.repeat(64),
    old = 'sha256:' + '1'.repeat(64),
    digest = 'sha256:' + '2'.repeat(64)
  const monitor = new Monitor({
    ...docker,
    list: async () => [
      {
        Id: id,
        ImageID: old,
        Names: ['/worker'],
        Image: 'example/worker:latest',
        State: 'running',
        Labels: { 'folder.view2': 'Media' },
        HostConfig: { NetworkMode: 'bridge' },
      },
    ],
    image: async () => ({
      Id: old,
      Config: { Hostname: '', Image: 'example/worker' },
      RepoDigests: ['worker@' + old],
      Os: 'linux',
      Architecture: 'amd64',
    }),
    distribution: async () => ({ Descriptor: { digest } }),
  })
  const jobs: boolean[] = []
  monitor.install = async (_c, automatic) => {
    jobs.push(automatic)
  }
  await monitor.run('scheduled')
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(jobs, [true])
  assert.equal(monitor.effective()[0].minutes, 15)
  set('settings', { ...config, rules: [{ ...rule, auto: false, updates: 'blocked' }] })
  assert.throws(() => monitor.requestUpdates([{ id, digest }], 'admin'), /gesperrt/)
  write({ stable: { ...media, name: 'Other' } })
  assert.equal(monitor.effective()[0].blocked, '')
  assert.equal(monitor.effective()[0].minutes, 360)
  assert.equal(monitor.requestUpdates([{ id, digest }], 'admin').accepted, 1)
  // The folder gets the worker back while the queued job revalidates its digest.
  write({ stable: media })
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(jobs, [true])
  assert.ok(monitor.effective()[0].blocked)
})

test('invalid, expired or missing export prevents bypassing folder locks', () => {
  set('settings', {
    ...config,
    rules: [
      rule,
      { ...rule, kind: 'container', id: 'manual', name: 'web', auto: false, folderId: undefined },
    ],
  })
  const check = () => {
    const current = policies(rows)
    assert.ok(current.folderError)
    assert.ok(restriction(current, 'worker', 'running', true))
    assert.ok(restriction(current, 'worker', 'running', false))
    assert.equal(restriction(current, 'web', 'running', false), '')
  }
  write({ stable: media })
  utimesSync(file, 1, 1)
  check()
  write(null)
  check()
  rmSync(file)
  check()
  write({ stable: media })
  assert.equal(restriction(policies(rows), 'worker', 'running', false), '')
})
