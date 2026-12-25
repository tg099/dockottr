import { z } from 'zod'
import { type EventItem, type HistoryFilter, type HistoryPage, historyLimit } from '../shared.ts'
import { englishMessage } from './language.ts'
import { db } from './store.ts'

const pageSize = 50
const filters: Record<HistoryFilter, string> = {
  all: '1',
  installed: "kind IN ('autoUpdated', 'manualUpdated', 'updated')",
  autoUpdated: "kind = 'autoUpdated'",
  manualUpdated: "kind = 'manualUpdated'",
  updateFailed: "kind IN ('autoFailed', 'manualFailed', 'updateFailed')",
  available: "kind = 'available'",
  checked: "kind IN ('checked', 'checkFailed')",
  error: "level = 'error'",
  success: "level = 'success'",
  info: "level = 'info'",
}
const params = z.object({
  language: z.enum(['de', 'en']).default('de'),
  filter: z.enum(Object.keys(filters) as HistoryFilter[]).default('all'),
  query: z.string().trim().max(200).default(''),
  since: z.coerce.number().int().min(0).default(0),
  page: z.coerce.number().int().min(1).max(historyLimit).default(1),
})
// SQLite's built-in lower() only handles ASCII.
db.function('history_lower', (message, language, name, image) => {
  const text = language === 'en' ? englishMessage(String(message)) : String(message)
  return [text, name, image].join('\n').toLowerCase()
})

export function history(input: unknown): HistoryPage {
  const { filter, query, language, since, page: requested } = params.parse(input)
  const where =
    'WHERE ' +
    filters[filter] +
    ' AND time >= ?' +
    (query ? ' AND instr(history_lower(message, ?, containerName, image), ?) > 0' : '')
  const args = query ? [since, language, query.toLowerCase()] : [since]
  const total = Number(db.prepare('SELECT count(*) AS n FROM events').get()!.n)
  const matches = Number(db.prepare('SELECT count(*) AS n FROM events ' + where).get(...args)!.n)
  const pages = Math.max(1, Math.ceil(matches / pageSize))
  const page = Math.min(requested, pages)
  const entries = db
    .prepare('SELECT * FROM events ' + where + ' ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(...args, pageSize, (page - 1) * pageSize) as EventItem[]
  return { entries, total, matches, page, pages }
}

export function clearHistory() {
  db.exec('DELETE FROM events')
}
