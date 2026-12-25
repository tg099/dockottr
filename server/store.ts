import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  defaults,
  historyLimit,
  notificationEvents,
  type Settings,
  type Channel,
  type EventItem,
  type User,
} from '../shared.ts'

process.umask(0o077)
export const dir = resolve(process.env.DATA_DIR || 'data')
mkdirSync(dir, { recursive: true })
export const db = new DatabaseSync(dir + '/dockottr.db')
db.exec(`
PRAGMA busy_timeout=5000;
PRAGMA journal_mode=DELETE;
PRAGMA foreign_keys=ON;
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE COLLATE NOCASE, role TEXT, password TEXT);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user INTEGER REFERENCES users(id) ON DELETE CASCADE, expires INTEGER);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT,time INTEGER, level TEXT,message TEXT,kind TEXT,containerName TEXT,image TEXT);
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY,value TEXT);
`)
const eventColumns = db
  .prepare('PRAGMA table_info(events)')
  .all()
  .map((column) => column.name)
for (const column of ['kind', 'containerName', 'image']) {
  if (!eventColumns.includes(column)) db.exec('ALTER TABLE events ADD COLUMN ' + column + ' TEXT')
}
// Existing installations have up to 500 untyped rows. Earlier self-updates
// did not record whether the installation was automatic or manual.
db.exec(`
  UPDATE events SET kind = CASE
    WHEN level='success' AND message LIKE '% · Automatisch aktualisiert' THEN 'autoUpdated'
    WHEN level='success' AND message LIKE '% · Manuell aktualisiert' THEN 'manualUpdated'
    WHEN level='success' AND message LIKE '% · DockOttr erfolgreich aktualisiert.' THEN 'updated'
    WHEN level='error' AND message LIKE '% · Update fehlgeschlagen.%' THEN 'updateFailed'
    WHEN level='info' AND message LIKE 'Update verfügbar für %' THEN 'available'
    WHEN message LIKE '% geprüft · % Fehler' THEN 'checked'
    ELSE 'other' END
  WHERE kind IS NULL
`)
// Recover only known container actions. User and channel logs can also start
// with a name followed by a middle dot.
if (!eventColumns.includes('containerName')) {
  const assign = db.prepare('UPDATE events SET containerName=?,image=? WHERE id=?')
  const rows = db.prepare('SELECT id,kind,message FROM events').all()
  const formats: Record<string, RegExp> = {
    available: /^Update verfügbar für ([\w.-]+) \((.+)\)$/,
    checked: /^([\w.-]+) geprüft · /,
    other:
      /^([\w.-]+) · (?:Update angefordert von |Ursprünglichen Container wiederhergestellt\.|Image bereits aktuell\.)/,
  }
  for (const { id, kind, message } of rows) {
    const format = formats[String(kind)] ?? /^([\w.-]+) · /
    const match = format.exec(String(message))
    if (match) assign.run(match[1], match[2] ?? null, id)
  }
}
db.exec('COMMIT')
export function get<T>(key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM kv WHERE key=?').get(key)
  return row ? JSON.parse(String(row.value)) : fallback
}
export function set(key: string, value: unknown) {
  db.prepare('INSERT OR REPLACE INTO kv VALUES(?,?)').run(key, JSON.stringify(value))
}
export const settings = () => ({ ...defaults, ...get<Settings>('settings', defaults) })
export const channels = () =>
  get<Channel[]>('channels', []).map((c) => ({
    ...c,
    // Connections saved before event filters received all notifications.
    events: c.events ?? notificationEvents.filter((e) => !e.startsWith('health')),
  }))
export const users = () => db.prepare('SELECT id,name,role FROM users ORDER BY id').all() as User[]
export const events = () =>
  db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 200').all() as EventItem[]
export function log(
  level: EventItem['level'],
  message: string,
  kind: EventItem['kind'] = 'other',
  container?: { name: string; image?: string },
) {
  db.prepare('INSERT INTO events(time,level,message,kind,containerName,image) VALUES(?,?,?,?,?,?)').run(
    Date.now(),
    level,
    message,
    kind,
    container?.name ?? null,
    container?.image ?? null,
  )
  db.prepare('DELETE FROM events WHERE id <= (SELECT max(id) - ? FROM events)').run(historyLimit)
  console.log(level, message)
}
export class Problem extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
