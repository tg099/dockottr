import { readFileSync, statSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { z } from 'zod'
import { withFolders, type FolderView } from '../shared.ts'
import { dir, settings } from './store.ts'

type Member = { name: string; folderLabel?: string }
const definition = z.record(
  z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  z.object({
    name: z.string().trim().min(1).max(255),
    regex: z.string().max(4096).nullish(),
    containers: z.array(z.string().max(255)).max(5000).nullish(),
  }),
)
const invalid = 'FolderView2 konnte nicht gelesen werden. Prüfe den Export und die regulären Ausdrücke.'
let cached: { input: string; inventory: string; view: FolderView } | undefined

export function parseFolders(input: string, rows: Member[]): FolderView {
  const inventory = JSON.stringify(rows.map(({ name, folderLabel }) => [name, folderLabel]))
  if (cached?.input === input && cached.inventory === inventory) return cached.view
  let view: FolderView
  try {
    const raw = JSON.parse(input)
    // PHP encodes an empty collection as [] after deleting the last folder.
    const folders = definition.parse(Array.isArray(raw) && !raw.length ? {} : raw)
    const entries = Object.entries(folders)
    if (entries.length > 1000) throw Error()
    // FolderView2 uses case-sensitive JavaScript RegExp. Bound the total time
    // even for pathological patterns. Only data is passed into this fixed script.
    const matches: number[][] = runInNewContext(
      `patterns.map(pattern => {
        if (!pattern) return []
        const re = new RegExp(pattern)
        return names.flatMap((name, i) => re.test(name) ? [i] : [])
      })`,
      { patterns: entries.map(([, f]) => f.regex), names: rows.map((r) => r.name) },
      { timeout: 100 },
    )
    const assigned = new Set<string>()
    view = {
      error: '',
      folders: entries.map(([id, f], i) => {
        const selected = new Set(f.containers)
        for (const index of matches[i]) selected.add(rows[index].name)
        const members: string[] = []
        for (const { name, folderLabel } of rows) {
          if (assigned.has(name) || !(selected.has(name) || folderLabel === f.name)) continue
          // The plugin removes a container from consideration after its first match.
          assigned.add(name)
          members.push(name)
        }
        return { id, name: f.name, members: members.sort() }
      }),
    }
  } catch {
    view = { folders: [], error: invalid }
  }
  cached = { input, inventory, view }
  return view
}

export function readFolders(rows: Member[]): FolderView {
  const path = process.env.FOLDERVIEW_FILE || dir + '/folderview2.json'
  try {
    const file = statSync(path)
    if (!file.isFile() || file.size > 2_000_000) throw Error()
    if (!process.env.FOLDERVIEW_FILE && Date.now() - file.mtimeMs > 180000)
      return { folders: [], error: 'Der letzte FolderView2-Export ist über drei Minuten alt.' }
    return parseFolders(readFileSync(path, 'utf8'), rows)
  } catch (e) {
    const optional =
      (e as NodeJS.ErrnoException).code === 'ENOENT' &&
      !process.env.FOLDERVIEW_FILE &&
      !settings().rules.some((r) => r.kind === 'folder')
    return { folders: [], error: optional ? '' : invalid }
  }
}

export function policies(rows: Member[]) {
  return withFolders(settings(), readFolders(rows))
}
