import express, { type ErrorRequestHandler } from 'express'
import { randomUUID } from 'node:crypto'
import helmet from 'helmet'
import { z } from 'zod'
import { auth, admin } from './auth.ts'
import { installSchema } from './apps.ts'
import { Telemetry, telemetryRouter } from './telemetry.ts'
import { Monitor } from './monitor.ts'
import { startSchema } from './schedule.ts'
import { clearHistory, history } from './history.ts'
import { readFolders } from './folders.ts'
import { readIcon } from './icons.ts'
import { settings, channels, events, users, log, set, Problem } from './store.ts'
import { notification, channelSchema, eventSchema, send } from './notify.ts'
import type { Snapshot } from '../shared.ts'

const policy = z.object({
  minutes: z.int().min(0).max(43200),
  auto: z.boolean(),
  start: startSchema.optional(),
})
const label = z.string().trim().min(1).max(255)
const rules = z.object({
  defaults: policy,
  runningOnly: z.boolean().default(true),
  rules: z
    .array(
      policy.extend({
        kind: z.enum(['container', 'match', 'group', 'folder']),
        folderId: z
          .string()
          .regex(/^[A-Za-z0-9_-]{1,128}$/)
          .optional(),
        name: label,
        updates: z.enum(['allowed', 'running', 'blocked']).default('allowed'),
        id: z.uuid(),
        members: z.array(label).max(2000),
      }),
    )
    .max(1000),
})
const monitor = new Monitor()
const telemetry = new Telemetry()
const app = express()
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: { 'upgrade-insecure-requests': null, 'frame-ancestors': ["'none'"] },
    },
    strictTransportSecurity: false,
  }),
)
app.get('/healthz', (_, res) => res.json({ ok: true }))
app.use(
  '/api',
  (_, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  },
  express.json({ limit: '512kb' }),
  auth,
)
app.use('/api', telemetryRouter(telemetry, monitor))
app.get('/api/icons/:id', (req, res) => {
  const container = monitor.containers.find((c) => c.id === req.params.id)
  const icon = container && readIcon(container.name)
  if (!icon) return res.status(404).end()
  res.vary('Cookie').set('Cache-Control', 'private, max-age=3600').type(icon.type).send(icon.bytes)
})
app.get('/api/history', (req, res) => res.json(history(req.query)))
app.get('/api/state', (_, res) => {
  const canEdit = res.locals.user.role === 'admin'
  const folderView = readFolders(monitor.containers)
  res.json({
    store: canEdit ? monitor.store : undefined,
    settings: settings(),
    folderView,
    containers: monitor.effective(folderView),
    busy: monitor.busy,
    installing: monitor.installing,
    checking: monitor.checking,
    restarting: monitor.restarting,
    offline: monitor.offline,
    events: events(),
    users: canEdit ? users() : [],
    channels: canEdit
      ? channels().map(({ name, id, enabled, service, target, events, language }) => ({
          name,
          id,
          enabled,
          service,
          target,
          language,
          events,
        }))
      : [],
  } satisfies Snapshot)
})
app.use('/api', admin)
app.post('/api/store/drives', async (_, res) => {
  res.json(await monitor.detectDrives())
})
app.post('/api/store/install', (req, res) => {
  monitor.requestApp(installSchema.parse(req.body), res.locals.user.name)
  res.status(202).json({ ok: true })
})
app.post('/api/history/clear', (req, res) => {
  z.object({ confirm: z.literal(true) }).parse(req.body)
  clearHistory()
  res.json({ ok: true })
})
app.post('/api/settings', (req, res) => {
  const data = rules.parse(req.body)
  const previous = settings()
  if (req.body.previous !== JSON.stringify(previous))
    throw new Problem('Regeln wurden zwischenzeitlich geändert. Bitte neu öffnen.', 409)
  if ([data.defaults, ...data.rules].some((p) => p.auto && !p.minutes))
    throw new Problem('Automatische Updates brauchen ein Prüfintervall.')
  if ([data.defaults, ...data.rules].some((p) => p.start && !p.minutes))
    throw new Problem('Eine Uhrzeit braucht ein Prüfintervall.')
  const { folders } = readFolders(monitor.containers)
  const ids = new Set<string>()
  const keys = new Set<string>()
  for (const r of data.rules) {
    if (r.kind === 'folder') {
      const folder = folders.find((f) => f.id === r.folderId)
      const old = previous.rules.find(
        (p) => p.id === r.id && p.kind === 'folder' && p.folderId === r.folderId,
      )
      if (!folder && !old) throw new Problem('Dieser Ordner ist nicht mehr verfügbar.', 409)
      if (r.members.length) throw new Problem('Die Zuordnung erfolgt in FolderView2.')
      r.name = folder?.name ?? old!.name
    } else if (r.folderId) throw new Problem('Nur Ordnerregeln dürfen einen Ordner referenzieren.')
    const key = r.kind + ' ' + (r.folderId || (r.kind === 'match' ? r.name.toLowerCase() : r.name))
    if (ids.has(r.id) || keys.has(key)) throw new Problem('Diese Regel existiert bereits.')
    if (r.kind === 'group' && !r.members.length)
      throw new Problem('Bitte mindestens einen Container auswählen.')
    if (r.auto && r.updates === 'blocked')
      throw new Problem('Die Updatesperre schließt automatische Updates aus.')
    ids.add(r.id)
    keys.add(key)
  }
  set('settings', data)
  log('info', 'Prüfregeln geändert · ' + res.locals.user.name)
  res.json({ ok: true })
})
const containerId = z.string().regex(/^[a-f0-9]{64}$/)
app.post('/api/check', (req, res) => {
  const { id } = z.object({ id: containerId.optional() }).parse(req.body)
  if (monitor.checking || monitor.restarting || monitor.store.active)
    throw new Problem('Eine Prüfung, Installation oder ein Neustart läuft bereits.', 409)
  if (id && monitor.effective().some((c) => c.id === id && c.updatePhase))
    throw new Problem('Dieser Container wird gerade aktualisiert.', 409)
  monitor.run('manual', id).catch((e) => {
    if (!monitor.offline) log('error', e instanceof Problem ? e.message : 'Prüfung fehlgeschlagen.')
  })
  res.status(202).json({ ok: true })
})
const updateTarget = z.object({ id: containerId, digest: z.string().regex(/^sha256:[a-f0-9]{64}$/) })
app.post('/api/update', (req, res) => {
  const target = updateTarget.parse(req.body)
  const result = monitor.requestUpdates([target], res.locals.user.name)
  res.status(202).json({ ok: true, ...result })
})
app.post('/api/update-all', (req, res) => {
  const { targets } = z.object({ targets: z.array(updateTarget).min(1).max(2000) }).parse(req.body)
  const result = monitor.requestUpdates(targets, res.locals.user.name)
  res.status(202).json({ ok: true, ...result })
})
app.post('/api/channels', (req, res) => {
  const c = { ...channelSchema.parse(req.body), id: randomUUID() }
  notification(c, 'Test')
  if (channels().length >= 32) throw new Problem('Maximal 32 Dienste möglich.')
  set('channels', [...channels(), c])
  log('info', c.name + ' · Dienst hinzugefügt')
  res.json({ ok: true })
})
const channelAction = z.union([
  z.object({ action: z.enum(['test', 'toggle', 'remove']) }),
  z.object({ action: z.literal('events'), events: eventSchema, language: channelSchema.shape.language }),
])
app.post('/api/channels/:id', async (req, res) => {
  const id = req.params.id
  const connections = channels()
  const c = connections.find((c) => c.id === id)
  if (!c) throw new Problem('Dienst nicht gefunden.', 404)
  const data = channelAction.parse(req.body)
  const { action } = data
  if (action === 'test')
    await send(
      c,
      c.language === 'en'
        ? 'Your ' + c.service + ' connection is working. This is a test message from DockOttr.'
        : 'Die Verbindung zu ' + c.service + ' funktioniert. Deine Testnachricht ist angekommen.',
    )
  else if (action === 'remove')
    set(
      'channels',
      connections.filter((row) => row.id !== id),
    )
  else {
    const updated =
      action === 'events'
        ? { ...c, events: data.events, language: data.language ?? c.language }
        : { ...c, enabled: !c.enabled }
    set(
      'channels',
      connections.map((row) => (row.id === id ? updated : row)),
    )
  }
  log(
    'info',
    c.name +
      ' · ' +
      {
        test: 'Test gesendet',
        toggle: 'Status geändert',
        remove: 'Dienst entfernt',
        events: 'Benachrichtigungen geändert',
      }[action],
  )
  res.json({ ok: true })
})
app.use('/api', (_, res) => res.status(404).json({ error: 'Nicht gefunden.' }))
app.use(express.static('dist'))
const handleError: ErrorRequestHandler = (err, _, res, _next) => {
  if (err instanceof z.ZodError) {
    const msg = err.issues[0]?.message
    res
      .status(400)
      .json({ error: /^(Bitte|Mindestens|Benutzername)/.test(msg) ? msg : 'Eingaben prüfen.' })
  } else if (err instanceof Problem) res.status(err.status).json({ error: err.message })
  else if (err.status === 400 || err.status === 413)
    res.status(err.status).json({ error: 'Ungültige Anfrage.' })
  else {
    console.error('Internal error', err.code || err.name)
    res.status(500).json({ error: 'Interner Fehler.' })
  }
}
app.use(handleError)
app.listen(Number(process.env.PORT || 8080), process.env.HOST || '0.0.0.0', () =>
  console.log('DockOttr bereit.'),
)
void monitor.start().then(() => telemetry.start(monitor))
function shutdown() {
  telemetry.stopped = true
  const worker = telemetry.recorder.worker
  if (!worker) process.exit(0)
  worker.once('exit', () => process.exit(0))
  worker.postMessage({ type: 'flush' })
  setTimeout(() => process.exit(0), 3000).unref()
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
