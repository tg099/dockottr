import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { historyLimit, type HistoryFilter } from '../shared.ts'

const dir = mkdtempSync(tmpdir() + '/dockottr-history-')
process.env.DATA_DIR = dir
const old = new DatabaseSync(dir + '/dockottr.db')
old.exec(`
  CREATE TABLE events(id INTEGER PRIMARY KEY AUTOINCREMENT, time INTEGER, level TEXT, message TEXT);
  INSERT INTO events(time,level,message) VALUES
    (1,'success','web · Manuell aktualisiert'),
    (2,'info','Update verfügbar für web (example/web)'),
    (3,'success','web geprüft · 1 Updates · 0 Fehler'),
    (4,'info','web · Update angefordert von tester'),
    (5,'error','web · Update fehlgeschlagen. Beispiel'),
    (6,'success','web · Automatisch aktualisiert'),
    (7,'success','dockottr · DockOttr erfolgreich aktualisiert.'),
    (8,'info','web · Dienst hinzugefügt'),
    (9,'success','2 Container geprüft · 1 Update · 0 Fehler');
`)
old.close()
const { db, log, events } = await import('../server/store.ts')
const { history, clearHistory } = await import('../server/history.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

test('completed update filters include older installations and exclude scans, requests and failures', () => {
  const legacy = history({}).entries
  assert.deepEqual(
    legacy.map((e) => e.containerName),
    [null, null, 'dockottr', ...Array(6).fill('web')],
  )
  assert.equal(legacy.find((e) => e.kind === 'available')?.image, 'example/web')
  log('success', 'WebApp · Neue Version installiert', 'manualUpdated', {
    name: 'WebApp',
    image: 'registry/app:latest',
  })
  log('error', 'WebApp · Installationsfehler', 'autoFailed')
  log('info', 'test · Automatisch aktualisiert')
  const ids = (filter: HistoryFilter, query = '', since = 0) =>
    history({ filter, query, since }).entries.map((e) => e.id)
  assert.deepEqual(ids('installed'), [10, 7, 6, 1])
  assert.deepEqual(ids('installed', ' WEB ', 2), [10, 6])
  assert.deepEqual(ids('installed', 'REGISTRY/APP'), [10])
  assert.equal(history({}).entries[0].containerName, null)
  assert.deepEqual(ids('manualUpdated'), [10, 1])
  assert.deepEqual(ids('autoUpdated'), [6])
  assert.deepEqual(ids('available'), [2])
  assert.deepEqual(ids('updateFailed'), [11, 5])
  assert.deepEqual(ids('checked'), [9, 3])
  assert.deepEqual(ids('error', 'APP'), [11])
  assert.deepEqual(ids('success', 'unknown'), [])
  assert.equal(ids('all').length, 12)
})

test('English search finds translated messages in the original history without rewriting them', () => {
  const found = history({ language: 'en', query: 'UPDATED Automatically', filter: 'installed' })
  assert.equal(found.matches, 1)
  assert.equal(found.entries[0].message, 'web · Automatisch aktualisiert')
  assert.equal(history({ language: 'en', query: 'containers checked' }).matches, 1)
  assert.equal(history({ language: 'en', query: 'EXAMPLE/web' }).matches, 1)
  assert.equal(history({ language: 'de', query: 'automatisch aktualisiert' }).matches, 2)
  assert.throws(() => history({ language: 'invalid' }))
})

test('history can filter retained entries outside the dashboard window', () => {
  db.exec(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 205)
    INSERT INTO events(time,level,message,kind) SELECT i,'info','Scan','other' FROM n;
  `)
  assert.equal(events().length, 200)
  const first = history({})
  assert.equal(first.entries.length, 50)
  assert.equal(first.total, 217)
  assert.equal(first.pages, 5)
  assert.equal(history({ page: 2 }).entries[0].id, first.entries.at(-1)!.id - 1)
  assert.equal(history({ page: 5 }).entries.length, 17)
  assert.equal(history({ filter: 'installed' }).entries.length, 4)
  assert.equal(history({ query: 'GEPRÜFT' }).matches, 2)
  assert.equal(history({ query: '%' }).matches, 0)
})

test('retention trims the oldest entries, clearing keeps other data and future events work', () => {
  db.exec(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < ${historyLimit})
    INSERT INTO events(time,level,message,kind) SELECT i,'info','Scan','other' FROM n;
    INSERT INTO kv(key,value) VALUES ('checks','{}');
  `)
  log('success', 'done', 'autoUpdated')
  const before = history({})
  assert.equal(before.total, historyLimit)
  assert.equal(history({ filter: 'installed' }).matches, 1)
  clearHistory()
  assert.equal(history({}).total, 0)
  assert.equal(db.prepare("SELECT value FROM kv WHERE key='checks'").get()!.value, '{}')
  log('info', 'new')
  assert.ok(events()[0].id > before.entries[0].id)
})
