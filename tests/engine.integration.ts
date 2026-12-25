import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import type { Container } from '../shared.ts'

test(
  'Docker Engine: replace, verify mount and aliases, roll back a failed start',
  { skip: process.env.GITHUB_ACTIONS !== 'true' },
  async (t) => {
    const dir = mkdtempSync(tmpdir() + '/dockottr-engine-')
    process.env.DATA_DIR = dir
    const { docker, request } = await import('../server/docker.ts')
    const { update, journals } = await import('../server/update.ts')
    const run = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
    const name = 'dockottr-test'
    const image = 'alpine:3.22'
    const old = 'alpine:3.21'
    const stopped = ['dockottr-one', 'dockottr-two']
    run('network', 'create', name)
    t.after(() => {
      try {
        run('rm', '-f', name, ...stopped)
        run('network', 'rm', name)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
    run('pull', old)
    const digest = (await docker.distribution(image)).Descriptor.digest
    for (const broken of [true, false]) {
      run('tag', old, image)
      const id = run(
        'run',
        '-d',
        '--name',
        name,
        '--network',
        name,
        '--network-alias',
        'testing',
        '-v',
        dir + ':/mnt',
        '-e',
        'VALUE=test',
        '--label',
        'test=yes',
        image,
        'sleep',
        '600',
      )
      const original = await docker.inspect(id)
      if (broken) {
        const { readLogs } = await import('../server/logs.ts')
        const stats = await request<import('../server/metrics.ts').Stats>(
          '/containers/' + id + '/stats?stream=false&one-shot=true',
        )
        assert.ok(stats.cpu_stats?.cpu_usage)
        assert.ok(stats.memory_stats)
        assert.deepEqual(await readLogs(id, false, 50), [])
        await docker.pause(id)
        assert.equal((await docker.inspect(id)).State.Status, 'paused')
        await docker.unpause(id)
        await docker.restart(id)
        assert.equal((await docker.inspect(id)).State.Status, 'running')
      }
      const c = {
        id,
        name,
        image,
        digest,
        blocked: '',
        state: 'running',
        status: 'available',
        imageId: original.Image,
      } as Container
      if (broken) {
        await assert.rejects(
          update(
            {
              ...docker,
              start: async (target) => {
                if (target !== id) throw new Error('test failure')
                await docker.start(id)
              },
            },
            c,
            () => true,
          ),
          /test failure/,
        )
        const restored = await docker.inspect(name)
        assert.equal(restored.Id, id)
        assert.ok(restored.State.Running)
      } else {
        await update(docker, c, () => true)
        const result = await docker.inspect(name)
        assert.notEqual(result.Id, id)
        assert.notEqual(result.Image, original.Image)
        assert.ok(result.State.Running)
        assert.equal(result.Mounts[0].Source, dir)
        assert.ok(result.Config.Env?.includes('VALUE=test'))
        assert.equal(result.Config.Labels?.test, 'yes')
        assert.ok(result.NetworkSettings.Networks[name].Aliases?.includes('testing'))
      }
      assert.deepEqual(journals(), [])
      run('rm', '-f', name)
    }
    // Hold both replacements between rename and create so the journals must
    // coexist. Fail one and verify the other keeps its new image, still stopped.
    run('tag', old, image)
    const pair = await Promise.all(
      stopped.map(async (name) => {
        const id = run('create', '--name', name, '--network', 'dockottr-test', image, 'sleep', '30')
        const original = await docker.inspect(id)
        return {
          id,
          name,
          image,
          digest,
          blocked: '',
          state: 'created',
          status: 'available',
          imageId: original.Image,
        } as Container
      }),
    )
    await docker.pull(image)
    const gate = Promise.withResolvers<void>()
    let ready = 0
    const engine = {
      ...docker,
      create: async (name: string, config: object) => {
        if (++ready === 2) {
          assert.equal(journals().length, 2)
          gate.resolve()
        }
        await gate.promise
        if (name === stopped[0]) throw Error('forced create failure')
        return docker.create(name, config)
      },
    }
    const timeout = setTimeout(
      () => gate.reject(new Error('Both replacements did not reach create')),
      15000,
    )
    const results = await Promise.allSettled(pair.map((c) => update(engine, c, () => true, true)))
    clearTimeout(timeout)
    assert.deepEqual(
      results.map((r) => r.status),
      ['rejected', 'fulfilled'],
    )
    const restored = await docker.inspect(stopped[0])
    const replaced = await docker.inspect(stopped[1])
    assert.equal(restored.Id, pair[0].id)
    assert.notEqual(replaced.Image, pair[1].imageId)
    assert.equal(restored.State.Running, false)
    assert.equal(replaced.State.Running, false)
    assert.deepEqual(journals(), [])
  },
)
