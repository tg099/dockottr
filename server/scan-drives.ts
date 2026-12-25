import { readFile, statfs, lstat } from 'node:fs/promises'
import { validFolder, type StorageTarget, type StoreDrive } from '../shared.ts'

// Parse mounted filesystems only. Ordinary directories are not additional drives.
export function mountPoints(info: string) {
  const allMounts = new Set<string>()
  const points = new Map<string, string>()
  for (const line of info.split('\n')) {
    const [mount, device] = line.split(' - ')
    if (!device) continue
    const [filesystem, , flags] = device.split(' ')
    const path = mount
      .split(' ')[4]
      ?.replace(/\\([0-7]{3})/g, (_, code) => String.fromCharCode(parseInt(code, 8)))
    if (!path?.startsWith('/mnt/')) continue
    allMounts.add(path)
    if (!validFolder(path.slice(5)) || /^\/mnt\/user0(\/|$)/.test(path)) continue
    if (
      !flags?.split(',').includes('rw') ||
      /^(tmpfs|devtmpfs|overlay|proc|sysfs|squashfs|autofs)$/.test(filesystem)
    )
      continue
    points.set(path, filesystem)
  }
  return { points, allMounts }
}

// Reject symlinks, non-directories and nested mount points in the chosen subfolder.
// New app directories are created later by Docker, never by the read-only scanner.
export async function safeDirectory(root: string, folder: string, allMounts: Set<string>) {
  const parts = folder.split('/')
  if (!parts.every(validFolder)) return false
  let path = root
  for (const part of parts) {
    path += '/' + part
    if (allMounts.has(path)) return false
    try {
      if (!(await lstat(path)).isDirectory()) return false
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'ENOENT'
    }
  }
  return true
}

export async function inspectDrives(targets: StorageTarget[]) {
  const { points, allMounts } = mountPoints(await readFile('/proc/self/mountinfo', 'utf8'))
  const drives: StoreDrive[] = []
  for (const [path, filesystem] of points) {
    try {
      const stats = await statfs(path)
      if (!stats.blocks) continue
      drives.push({
        path,
        filesystem,
        total: stats.blocks * stats.bsize,
        free: Math.max(0, stats.bavail) * stats.bsize,
      })
    } catch {
      // An unavailable mount should not hide the rest of the host's storage.
    }
  }
  for (const { root, folder } of targets)
    if (folder && points.has(root) && !(await safeDirectory(root, folder, allMounts)))
      return { drives, invalid: true }
  return { drives, invalid: false }
}

if (import.meta.main)
  console.log(JSON.stringify(await inspectDrives(JSON.parse(process.env.TARGETS ?? '[]'))))
