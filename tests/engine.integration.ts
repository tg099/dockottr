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
    const { docker } = await import('../server/docker.ts')
    const { update, journal } = await import('../server/update.ts')
    const run = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
    const name = 'dockottr-test'
    const image = 'alpine:3.22'
    const old = 'alpine:3.21'
    run('network', 'create', name)
    t.after(() => {
      try {
        run('rm', '-f', name)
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
      assert.equal(journal(), null)
      run('rm', '-f', name)
    }
  },
)
