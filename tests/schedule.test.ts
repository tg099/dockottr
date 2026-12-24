import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { defaults, autoStillAllowed, resolve, type Container } from '../shared.ts'
import { nextCheck } from '../server/schedule.ts'

const dir = mkdtempSync(tmpdir() + '/dockottr-schedule-')
process.env.DATA_DIR = dir
process.env.DOCKER_SOCKET = dir + '/unused.sock'
const { db, set } = await import('../server/store.ts')
const { docker } = await import('../server/docker.ts')
const { Monitor } = await import('../server/monitor.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const start = { date: '2026-03-28', time: '16:00', timeZone: 'Europe/Berlin' }
const daily = { minutes: 1440, start, auto: true }
const at = Date.parse

test('short intervals run from the last check or the selected start minute', () => {
  const first = at('2026-03-28T15:00Z')
  for (const minutes of [1, 2, 5, 10]) {
    const next = first + minutes * 60000
    assert.equal(nextCheck({ minutes }, first, first + 1), next)
    assert.equal(nextCheck({ minutes, start }, 0, first + 1), next)
    assert.equal(nextCheck({ minutes, start }, 0, next), next)
  }
})

test('a clock time anchors daily, weekly, sub-day and custom schedules in the selected zone', () => {
  const first = at('2026-03-28T15:00Z')
  assert.equal(nextCheck(daily, 0, first - 86400000), first)
  assert.equal(nextCheck(daily, first - 1, first), first)
  assert.equal(nextCheck(daily, 0, first + 1), at('2026-03-29T14:00Z'))
  assert.equal(nextCheck({ start, minutes: 10080 }, 0, first + 1), at('2026-04-04T14:00Z'))
  assert.equal(nextCheck({ start, minutes: 360 }, 0, first + 1), at('2026-03-28T21:00Z'))
  assert.equal(nextCheck({ start, minutes: 17 }, 0, first + 18 * 60000), first + 34 * 60000)
  assert.equal(nextCheck({ start, minutes: 0 }, 0, first), null)
})

test('spring gaps skip nonexistent slots and the autumn hour only runs once', () => {
  const schedule = { minutes: 1440, start: { ...start, time: '02:30' } }
  assert.equal(nextCheck(schedule, 0, at('2026-03-29T00:00Z')), at('2026-03-30T00:30Z'))
  assert.equal(nextCheck(schedule, 0, at('2026-10-25T00:00Z')), at('2026-10-25T00:30Z'))
  assert.equal(nextCheck(schedule, 0, at('2026-10-25T01:00Z')), at('2026-10-26T01:30Z'))
})

test('rescheduling a rule cancels automatic permission for an already queued job', () => {
  const config = { ...defaults, defaults: daily }
  const job = { ...resolve(config, 'web'), name: 'web', state: 'running' } as Container
  assert.ok(autoStillAllowed(config, job))
  assert.ok(
    !autoStillAllowed({ ...config, defaults: { ...daily, start: { ...start, time: '18:00' } } }, job),
  )
  assert.ok(!autoStillAllowed({ ...config, defaults: { ...daily, minutes: 720 } }, job))
  assert.ok(!autoStillAllowed(config, { ...job, source: 'deleted-rule' }))
})

test('16:00 triggers once, survives restart and stays independent of a manual check', async (t) => {
  set('settings', { ...defaults, defaults: daily })
  const first = at('2026-03-28T15:00Z')
  let now = first - 20_000
  t.mock.method(Date, 'now', () => now)
  const old = 'sha256:' + '1'.repeat(64)
  let checks = 0
  const installs: number[] = []
  function createMonitor() {
    const monitor = new Monitor({
      ...docker,
      list: async () => [
        {
          Id: 'a'.repeat(64),
          Names: ['/web'],
          Image: 'example/web',
          ImageID: old,
          State: 'running',
          HostConfig: { NetworkMode: 'bridge' },
        },
      ],
      image: async () => ({
        Id: old,
        RepoDigests: ['web@' + old],
        Config: { Hostname: '', Image: 'example/web' },
        Os: 'linux',
        Architecture: 'amd64',
      }),
      distribution: async () => {
        checks++
        return { Descriptor: { digest: 'sha256:' + '2'.repeat(64) } }
      },
    })
    monitor.install = async (_c, automatic) => {
      if (automatic) installs.push(Date.now())
    }
    return monitor
  }
  const monitor = createMonitor()
  await monitor.run('scheduled')
  assert.equal(checks, 0)
  await monitor.run('manual')
  assert.equal(checks, 1)
  assert.deepEqual(installs, [])
  assert.equal(monitor.effective()[0].nextCheck, first)
  now = first + 10_000
  await monitor.run('scheduled')
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(installs, [now])
  const restarted = createMonitor()
  await restarted.run('scheduled')
  const next = at('2026-03-29T14:00Z')
  assert.equal(restarted.effective()[0].nextCheck, next)
  now = next + 90_000
  await restarted.run('scheduled')
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(installs, [first + 10_000, now])
  now = at('2026-04-01T18:00Z')
  const later = createMonitor()
  await later.run('scheduled')
  assert.equal(later.effective()[0].nextCheck, at('2026-04-02T14:00Z'))
  assert.equal(later.installing, false)
})
