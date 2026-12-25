import { test } from 'node:test'
import assert from 'node:assert/strict'
import { english } from '../src/english.ts'
import { tr, resolveLanguage } from '../src/language.ts'
import { englishMessage } from '../server/language.ts'
import { formatMessage } from '../server/message.ts'

test('system picks the first supported browser language and falls back to English', () => {
  assert.equal(resolveLanguage('system', ['de-AT', 'en-US']), 'de')
  assert.equal(resolveLanguage('system', ['fr-CH', 'DE-ch', 'en']), 'de')
  assert.equal(resolveLanguage('system', ['en-GB', 'de']), 'en')
  assert.equal(resolveLanguage('system', ['fr', 'es']), 'en')
  assert.equal(resolveLanguage('system', []), 'en')
  assert.equal(resolveLanguage('de', ['en']), 'de')
  assert.equal(resolveLanguage('en', ['de']), 'en')
})

test('English status, setup and history messages preserve names and identifiers', () => {
  const cases = [
    [
      'Bitte mindestens 8 Zeichen für das Passwort verwenden.',
      'Use at least 8 characters for the password.',
    ],
    ['Nginx Proxy Manager ist bereits vorhanden.', 'Nginx Proxy Manager already exists.'],
    [
      'Technitium DNS Server · Richte Admin-Konto ein',
      'Technitium DNS Server · Setting up the admin account',
    ],
    ['DDNS Updater · Schreibe DNS-Konfiguration', 'DDNS Updater · Writing DNS configuration'],
    ['Port 2283 ist bereits belegt.', 'Port 2283 is already in use.'],
    ['Immich · Lade Image 2 von 4 · immich-db', 'Immich · Pulling image 2 of 4 · immich-db'],
    ['Prüfe 2 von 6 · 1 vorgemerkt', 'Checking 2 of 6 · 1 queued'],
    ['3 Container geprüft · 1 Update · 2 Fehler', '3 containers checked · 1 update · 2 errors'],
    ['Konto angelegt · Starten', 'Account created · Starten'],
    ['Stoppen · Starten fehlgeschlagen · Pausieren', 'Stoppen · Start failed · Pausieren'],
    ['Stoppen · Automatisch aktualisiert', 'Stoppen · Updated automatically'],
    ['Zuhause · Stoppen · Test gesendet', 'Zuhause · Stoppen · Test sent'],
    [
      'web · Prüfung fehlgeschlagen. Image oder Tag nicht gefunden.',
      'web · Check failed. Image or tag not found.',
    ],
    ['web · Unbekannter Text', 'web · Unbekannter Text'],
  ]
  for (const [source, expected] of cases) assert.equal(englishMessage(source), expected)
})

test('channel language applies to grouped notices, detail and test messages, defaulting to German', () => {
  const container = { name: 'Starten', image: 'example/image:v1' }
  const failure = { event: 'checkFailed', container, detail: 'Image oder Tag nicht gefunden.' } as const
  const notice = formatMessage('Gotify', [failure, { event: 'available', container }], 'en')
  assert.equal(notice.title, '2 notifications')
  assert.match(notice.body, /Check failed\nStarten · example\/image:v1\nImage or tag not found\./)
  assert.match(notice.body, /Update available/)
  assert.equal(formatMessage('Gotify', [failure, failure], 'en').title, '2 checks failed')
  assert.equal(formatMessage('Gotify', 'test', 'en').title, 'Test message')
  assert.equal(formatMessage('Gotify', [failure]).title, 'Prüfung fehlgeschlagen')
})

test('translated phrases keep their placeholders and insert names literally', () => {
  for (const [source, target] of Object.entries(english)) {
    assert.equal(target.split('{}').length, source.split('{}').length, source)
  }
  assert.equal(tr('Enthält „{}“', '$&{}'), 'Enthält „$&{}“')
})
