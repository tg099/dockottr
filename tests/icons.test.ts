import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'

const dir = mkdtempSync(tmpdir() + '/dockottr-icons-')
process.env.DATA_DIR = dir
process.env.UNRAID_ICONS_DIR = dir + '/cache'
const { db } = await import('../server/store.ts')
const { iconUrl, readIcon } = await import('../server/icons.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

test('Unraid cache takes precedence, fallback is versioned, and missing icons are optional', () => {
  const name = 'web.app-01'
  assert.equal(iconUrl('id', name), undefined)
  mkdirSync(dir + '/cache')
  mkdirSync(dir + '/icons')
  const fallback = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
  writeFileSync(dir + '/icons/' + name + '.png', fallback)
  assert.deepEqual(readIcon(name), { type: 'image/png', bytes: fallback })
  const url = iconUrl('id', name)
  assert.ok(url?.startsWith('/api/icons/id?v='))
  const unraid = dir + '/cache/' + name + '-icon.png'
  writeFileSync(unraid, readFileSync('public/otter.webp'))
  assert.equal(readIcon(name)?.type, 'image/webp')
  assert.notEqual(iconUrl('id', name), url)
  rmSync(unraid)
  assert.equal(iconUrl('id', name), url)
})
test('icon loader excludes active content, oversized files, links and unrelated paths', () => {
  const path = dir + '/icons/test.png'
  mkdirSync(dir + '/icons', { recursive: true })
  writeFileSync(path, '<svg onload="bad"></svg>')
  assert.equal(readIcon('test'), undefined)
  writeFileSync(path, Buffer.alloc(2 * 1024 * 1024 + 1))
  assert.equal(iconUrl('id', 'test'), undefined)
  writeFileSync(dir + '/outside.png', readFileSync('public/otter.webp'))
  assert.equal(readIcon('../outside'), undefined)
  symlinkSync(dir + '/outside.png', dir + '/icons/link.png')
  assert.equal(readIcon('link'), undefined)
})
