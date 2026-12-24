import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dir } from './store.ts'

const limit = 2 * 1024 * 1024

// DockerMan names even WebP files "-icon.png". Never fetch a URL from a
// Docker label or expose the cache directory as a static file server.
function locate(name: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name)) return
  const files = [
    join(process.env.UNRAID_ICONS_DIR || '/run/unraid-icons', name + '-icon.png'),
    join(dir, 'icons', name + '.png'),
  ]
  for (const [index, path] of files.entries()) {
    try {
      const file = lstatSync(path, { throwIfNoEntry: false })
      if (file?.isFile() && file.size > 0 && file.size <= limit) {
        return { path, version: [index, file.size, file.mtimeMs].join('-') }
      }
    } catch {
      // Icons are optional. An unavailable mount must not interrupt a check.
    }
  }
}

export function iconUrl(id: string, name: string) {
  const icon = locate(name)
  if (icon) return '/api/icons/' + id + '?v=' + icon.version
}

function mime(bytes: Buffer) {
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png'
  if (bytes.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg'
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP')
    return 'image/webp'
}

export function readIcon(name: string) {
  const file = locate(name)
  if (!file) return
  let fd: number | undefined
  try {
    fd = openSync(file.path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const stat = fstatSync(fd)
    if (!stat.isFile() || stat.size > limit) return
    const bytes = readFileSync(fd)
    const type = mime(bytes)
    if (type && bytes.length <= limit) return { type, bytes }
  } catch {
    // The host may be updating its cache.
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}
