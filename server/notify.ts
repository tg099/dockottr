import { z } from 'zod'
import { notificationEvents, services, type Channel, type NotificationEvent } from '../shared.ts'
import { Problem, channels, log } from './store.ts'

export const eventSchema = z
  .array(z.enum(notificationEvents))
  .max(notificationEvents.length)
  .refine((events) => new Set(events).size === events.length)
export const channelSchema = z.object({
  service: z.enum(services),
  name: z.string().trim().min(1).max(64),
  enabled: z.boolean(),
  events: eventSchema.default([...notificationEvents]),
  url: z.string().trim().max(2048).default(''),
  secret: z.string().trim().max(512).default(''),
  target: z.string().trim().max(256).default(''),
})
export function notification(c: Channel, text: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  let url = c.url
  let body: string
  if (c.service === 'Discord') {
    if (
      !/^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/[\w.-]+$/.test(
        url,
      )
    )
      throw new Problem('Bitte gib eine Discord-Webhook-URL ein.')
    body = JSON.stringify({ content: text.slice(0, 1950), allowed_mentions: { parse: [] } })
  } else if (c.service === 'Telegram') {
    if (!/^\d+:[\w-]+$/.test(c.secret) || !/^(-?\d+|@[\w_]+)$/.test(c.target))
      throw new Problem('Bot-Token und Chat-ID prüfen.')
    url = 'https://api.telegram.org/bot' + c.secret + '/sendMessage'
    body = JSON.stringify({ chat_id: c.target, text: text.slice(0, 4000) })
  } else {
    if (!URL.canParse(url)) throw new Problem('Ungültige Serveradresse.')
    const u = new URL(url)
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash)
      throw new Problem('Bitte eine HTTP(S)-Serveradresse ohne Zugangsdaten eingeben.')
    url = u.href.replace(/\/+$/, '')
    if (c.service === 'Gotify') {
      if (!c.secret) throw new Problem('App-Token fehlt.')
      headers['X-Gotify-Key'] = c.secret
      body = JSON.stringify({ title: 'DockOttr', message: text, priority: 5 })
      url += '/message'
    } else {
      if (!/^[a-zA-Z0-9_-]+$/.test(c.target)) throw new Problem('Ungültiges ntfy-Thema.')
      if (c.secret) headers.Authorization = 'Bearer ' + c.secret
      headers['Content-Type'] = 'text/plain; charset=utf-8'
      headers.Title = 'DockOttr'
      body = text
      url += '/' + c.target
    }
  }
  return { url, headers, body }
}
export async function send(c: Channel, text: string) {
  const { url, headers, body } = notification(c, text)
  try {
    const response = await fetch(url, {
      headers,
      body,
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    await response.body?.cancel()
    if (!response.ok) throw new Problem('Zustellung fehlgeschlagen (HTTP ' + response.status + ').')
  } catch (e) {
    if (e instanceof Problem) throw e
    throw new Problem('Dienst nicht erreichbar. Adresse und Verbindung prüfen.')
  }
}
export type Notice = { event: NotificationEvent; text: string }
export function updateNotice(automatic: boolean, success: boolean, text: string): Notice {
  const event = automatic
    ? success
      ? 'autoUpdated'
      : 'autoFailed'
    : success
      ? 'manualUpdated'
      : 'manualFailed'
  return { event, text }
}
export async function notify(input: Notice | Notice[]) {
  const notices = Array.isArray(input) ? input : [input]
  await Promise.all(
    channels()
      .filter((c) => c.enabled)
      .map(async (c) => {
        const text = notices
          .filter((n) => c.events.includes(n.event))
          .map((n) => n.text)
          .join('\n')
        if (!text) return
        try {
          await send(c, text)
        } catch {
          log('error', c.name + ' · Benachrichtigung konnte nicht zugestellt werden.')
        }
      }),
  )
}
