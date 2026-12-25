import { eventLabels, type Channel, type Container, type NotificationEvent } from '../shared.ts'
import { englishMessage } from './language.ts'

export type Notice = {
  event: NotificationEvent
  container?: Pick<Container, 'name' | 'image'>
  detail?: string
}

const styles = {
  available: { icon: '📦', tag: 'package', color: 0x4285e7 },
  success: { icon: '✅', tag: 'white_check_mark', color: 0x13b28e },
  failure: { icon: '⚠️', tag: 'warning', color: 0xe05651 },
  test: { icon: '🔔', tag: 'bell', color: 0x00a89a },
}

function heading(event: NotificationEvent, count: number, en: boolean) {
  if (en) {
    if (count > 1 && event === 'available') return count + ' updates available'
    if (count > 1 && event === 'checkFailed') return count + ' checks failed'
    return (count > 1 ? count + ' × ' : '') + englishMessage(eventLabels[event])
  }
  if (count === 1) return eventLabels[event]
  if (event === 'available') return count + ' Updates verfügbar'
  if (event === 'checkFailed') return count + ' Prüfungen fehlgeschlagen'
  return count + ' × ' + eventLabels[event]
}

export function formatMessage(
  service: Channel['service'],
  input: Notice[] | string,
  language: Channel['language'] = 'de',
) {
  const en = language === 'en'
  const discord = service === 'Discord'
  const telegram = service === 'Telegram'
  function render(value: string, style?: 'bold' | 'code') {
    // Limit untrusted fields before escaping so entities and markup stay intact.
    const chars = Array.from(value.replace(/\s+/g, ' ').trim())
    const text = chars.length > 300 ? chars.slice(0, 299).join('') + '…' : chars.join('')
    if (telegram) {
      const safe = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      if (style === 'bold') return '<b>' + safe + '</b>'
      if (style === 'code') return '<code>' + safe + '</code>'
      return safe
    }
    if (discord) {
      if (style === 'code') return '`' + text.replaceAll('`', 'ˋ') + '`'
      const safe = text.replace(/[\\*`_~|<>[\]()#]/g, '\\$&')
      return style === 'bold' ? '**' + safe + '**' : safe
    }
    return text
  }
  if (typeof input === 'string')
    return { ...styles.test, title: en ? 'Test message' : 'Testnachricht', body: render(input) }

  // A scan can report both failures and updates. Only count the events
  // selected for this connection, and put actionable failures first.
  const groups = Map.groupBy(input, (notice) => notice.event)
  const ordered = [...groups].sort(
    ([a], [b]) => Number(b.endsWith('Failed')) - Number(a.endsWith('Failed')),
  )
  const [first, items] = ordered[0]
  const style = first.endsWith('Failed')
    ? styles.failure
    : first === 'available'
      ? styles.available
      : styles.success
  const title =
    groups.size === 1
      ? heading(first, items.length, en)
      : input.length + (en ? ' notifications' : ' Meldungen')
  let body = ''
  let remaining = input.length
  for (const [event, notices] of ordered) {
    const section = groups.size > 1 ? render(heading(event, notices.length, en), 'bold') + '\n' : ''
    for (const [index, notice] of notices.entries()) {
      const { container, detail } = notice
      const subject = container
        ? render(container.name, 'bold') + ' · ' + render(container.image, 'code')
        : ''
      const row = [subject, detail && render(en ? englishMessage(detail) : detail)]
        .filter(Boolean)
        .join('\n')
      const block = (body ? (index ? '\n' : '\n\n') : '') + (index ? '' : section) + row
      // Keep a single push per scan and never cut a row or HTML element in half.
      if (Buffer.byteLength(body + block) > 3700) {
        body += en
          ? '\n\n… and ' + remaining + ' more in History.'
          : '\n\n… und ' + remaining + ' weitere im Verlauf.'
        return { ...style, title, body }
      }
      body += block
      remaining--
    }
  }
  return { ...style, title, body }
}
