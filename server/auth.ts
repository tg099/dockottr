import { randomBytes, createHash, timingSafeEqual, scrypt } from 'node:crypto'
import { Router, type Response } from 'express'
import { z } from 'zod'
import { minPasswordLength, type User } from '../shared.ts'
import { Problem, db, log } from './store.ts'
import { BlockList, isIPv4 } from 'node:net'
import { lookup } from 'node:dns/promises'

const setupNeeded = () => !db.prepare('SELECT id FROM users LIMIT 1').get()
const setupRange = process.env.SETUP_CIDR
const proxy = process.env.TRUSTED_PROXY
const network = new BlockList()
if (setupRange) {
  const [addr, bits] = setupRange.split('/')
  if (!isIPv4(addr) || !bits || !Number.isInteger(Number(bits))) throw new Error('Invalid SETUP_CIDR')
  network.addSubnet(addr, Number(bits))
}
export async function allowed(address: string, forwarded?: string) {
  if (!setupRange) return true
  const ip = address.replace(/^::ffff:/, '')
  if (proxy) {
    const peers = await lookup(proxy, { family: 4, all: true }).catch(() => [])
    if (!peers.some((p) => p.address === ip) || !forwarded || !isIPv4(forwarded)) return false
    return network.check(forwarded)
  }
  return isIPv4(ip) && network.check(ip)
}

const password = z
  .string()
  .min(minPasswordLength, `Bitte mindestens ${minPasswordLength} Zeichen für das Passwort verwenden.`)
  .max(256)
const identity = z.object({
  name: z
    .string()
    .trim()
    .regex(
      /^[A-Za-z0-9._-]{2,40}$/,
      'Benutzername mit 2 bis 40 Zeichen wählen. Erlaubt sind Buchstaben, Zahlen, Punkt, Unterstrich und Bindestrich.',
    ),
  password,
})
const role = z.enum(['admin', 'viewer'])
const cookie = 'dockottr_session'
const maxAge = 7 * 86400000
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const hash = (pass: string, salt = randomBytes(16).toString('hex')) =>
  new Promise<string>((resolve, reject) => {
    scrypt(pass, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(salt + '$' + key.toString('hex')),
    )
  })
async function verify(pass: string, stored: string) {
  const derived = await hash(pass, stored.split('$')[0])
  if (!stored || !timingSafeEqual(Buffer.from(derived), Buffer.from(stored)))
    throw new Problem('Benutzername oder Passwort stimmt nicht.', 401)
}
function grant(res: Response, id: number) {
  const token = randomBytes(32).toString('hex')
  db.prepare('DELETE FROM sessions WHERE expires<=? OR hash=?').run(Date.now(), res.locals.sid)
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), id, Date.now() + maxAge)
  res.cookie(cookie, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure:
      process.env.COOKIE_SECURE === 'true' ||
      res.req.secure ||
      res.req.get('x-forwarded-proto') === 'https',
    maxAge,
  })
  res.json({ ok: true })
}
function add(name: string, role: string, hashed: string) {
  const row = db
    .prepare('INSERT OR IGNORE INTO users(name,role,password) VALUES(?,?,?)')
    .run(name, role, hashed)
  if (!row.changes) throw new Problem('Dieser Name ist bereits vergeben.')
  log('info', 'Konto angelegt · ' + name)
  return Number(row.lastInsertRowid)
}
export const auth = Router()
let attempts: number[] = []
let hashing = 0
auth.use((req, res, next) => {
  if (req.method !== 'GET') {
    // A cross-origin form cannot send this header. No CORS preflight is allowed.
    if (req.get('x-dockottr') !== '1' || req.get('sec-fetch-site') === 'cross-site')
      throw new Problem('Anfrage abgelehnt.', 403)
    if (/^\/(login|setup|password)\/?$/i.test(req.path)) {
      const now = Date.now()
      attempts = attempts.filter((t) => now - t < 60000)
      if (attempts.length >= 15 || hashing >= 3)
        throw new Problem('Zu viele Versuche. Bitte warte eine Minute.', 429)
      attempts.push(now)
      hashing++
      res.once('close', () => {
        hashing--
      })
    }
  }
  const token = req.headers.cookie?.match(/(?:^|;\s*)dockottr_session=([\da-f]{64})(?:;|$)/)?.[1] || ''
  res.locals.sid = digest(token)
  res.locals.user = db
    .prepare(
      'SELECT users.id,name,role FROM users JOIN sessions ON sessions.user=users.id WHERE hash=? AND expires>?',
    )
    .get(res.locals.sid, Date.now()) as User | undefined
  next()
})
auth.get('/session', async (req, res) => {
  const setup = setupNeeded()
  const restricted = setup && !(await allowed(req.socket.remoteAddress || '', req.get('x-real-ip')))
  res.json({ user: res.locals.user || null, setup, restricted })
})
auth.post('/setup', async (req, res) => {
  if (!setupNeeded()) throw new Problem('Einrichtung bereits abgeschlossen.', 403)
  if (!(await allowed(req.socket.remoteAddress || '', req.get('x-real-ip'))))
    throw new Problem('Die Einrichtung ist nur im Heimnetz möglich.', 403)
  const data = identity.parse(req.body)
  const hashed = await hash(data.password)
  // No await between the second check and INSERT. Only one bootstrap can win.
  if (!setupNeeded()) throw new Problem('Einrichtung bereits abgeschlossen.', 403)
  const id = add(data.name, 'admin', hashed)
  grant(res, id)
})
auth.post('/login', async (req, res) => {
  const { name, password } = identity.extend({ password: z.string().max(256) }).parse(req.body)
  const account = db.prepare('SELECT id,password FROM users WHERE name=?').get(name)
  await verify(password, String(account?.password || ''))
  const row = db
    .prepare('SELECT id FROM users WHERE name=? AND password=?')
    .get(name, String(account?.password))
  if (!row) throw new Problem('Bitte erneut anmelden.', 401)
  grant(res, Number(row.id))
})
auth.use((_, res, next) => {
  if (!res.locals.user) throw new Problem('Bitte anmelden.', 401)
  next()
})
auth.post('/logout', (_, res) => {
  db.prepare('DELETE FROM sessions WHERE hash=?').run(res.locals.sid)
  res.clearCookie(cookie)
  res.json({ ok: true })
})
auth.post('/password', async (req, res) => {
  const data = z.object({ current: z.string().max(256), password }).parse(req.body)
  const id = res.locals.user.id
  const old = String(db.prepare('SELECT password FROM users WHERE id=?').get(id)?.password)
  await verify(data.current, old)
  const changed = db
    .prepare('UPDATE users SET password=? WHERE id=? AND password=?')
    .run(await hash(data.password), id, old)
  if (!changed.changes) throw new Problem('Bitte erneut anmelden.', 401)
  db.prepare('DELETE FROM sessions WHERE user=?').run(id)
  grant(res, id)
})
export const admin = Router()
admin.use((_, res, next) => {
  if (res.locals.user.role !== 'admin') throw new Problem('Administratorrechte erforderlich.', 403)
  next()
})
admin.post('/users', async (req, res) => {
  const data = identity.extend({ role }).parse(req.body)
  add(data.name, data.role, await hash(data.password))
  res.json({ ok: true })
})
admin.post('/users/:id', async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id)
  if (id === res.locals.user.id)
    throw new Problem('Dein eigenes Konto bleibt aktiv. Das Passwort kannst du im Profil ändern.')
  const data = z
    .object({ remove: z.boolean().optional(), role: role.optional(), password: password.optional() })
    .parse(req.body)
  const hashed = data.password ? await hash(data.password) : null
  const user = db.prepare('SELECT name FROM users WHERE id=?').get(id)
  if (!user) throw new Problem('Konto nicht gefunden.', 404)
  if (data.remove) db.prepare('DELETE FROM users WHERE id=?').run(id)
  else {
    db.prepare('UPDATE users SET role=coalesce(?,role),password=coalesce(?,password) WHERE id=?').run(
      data.role || null,
      hashed,
      id,
    )
    db.prepare('DELETE FROM sessions WHERE user=?').run(id)
  }
  log('info', (data.remove ? 'Konto entfernt · ' : 'Konto geändert · ') + user.name)
  res.json({ ok: true })
})
