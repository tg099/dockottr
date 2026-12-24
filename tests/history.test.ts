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
    (7,'success','dockottr · DockOttr erfolgreich aktualisiert.');
`)
old.close()
const { db, log, events } = await import('../server/store.ts')
const { history, clearHistory } = await import('../server/history.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

test('completed update filters include older installations and exclude scans, requests and failures', () => {
  log('success', 'WebApp · Neue Version installiert', 'manualUpdated')
  log('error', 'WebApp · Installationsfehler', 'autoFailed')
  log('info', 'test · Automatisch aktualisiert')
  const ids = (filter: HistoryFilter, query = '', since = 0) =>
    history({ filter, query, since }).entries.map((e) => e.id)
  assert.deepEqual(ids('installed'), [8, 7, 6, 1])
  assert.deepEqual(ids('installed', ' WEB ', 2), [8, 6])
  assert.deepEqual(ids('manualUpdated'), [8, 1])
  assert.deepEqual(ids('autoUpdated'), [6])
  assert.deepEqual(ids('available'), [2])
  assert.deepEqual(ids('updateFailed'), [9, 5])
  assert.deepEqual(ids('checked'), [3])
  assert.deepEqual(ids('error', 'APP'), [9])
  assert.deepEqual(ids('success', 'unknown'), [])
  assert.equal(ids('all').length, 10)
})

test('history can filter retained entries outside the dashboard window', () => {
  db.exec(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 205)
    INSERT INTO events(time,level,message,kind) SELECT i,'info','Scan','other' FROM n;
  `)
  assert.equal(events().length, 200)
  const first = history({})
  assert.equal(first.entries.length, 50)
  assert.equal(first.total, 215)
  assert.equal(first.pages, 5)
  assert.equal(history({ page: 2 }).entries[0].id, first.entries.at(-1)!.id - 1)
  assert.equal(history({ page: 5 }).entries.length, 15)
  assert.equal(history({ filter: 'installed' }).entries.length, 4)
  assert.equal(history({ query: 'GEPRÜFT' }).matches, 1)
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
