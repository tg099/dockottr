export const minPasswordLength = 8

export type Policy = { minutes: number; auto: boolean }
export type Rule = Policy & {
  id: string
  kind: 'container' | 'group' | 'match'
  name: string
  members: string[]
  updates?: 'allowed' | 'running' | 'blocked'
}
export type Settings = { defaults: Policy; rules: Rule[]; runningOnly: boolean }
export const defaults: Settings = {
  defaults: { minutes: 360, auto: false },
  rules: [],
  runningOnly: true,
}
export function applies(rule: Rule, name: string) {
  switch (rule.kind) {
    case 'container':
      return rule.name === name
    case 'group':
      return rule.members.includes(name)
    case 'match':
      return name.toLowerCase().includes(rule.name.toLowerCase())
  }
}
export function matchingRule(settings: Settings, name: string) {
  for (const kind of ['container', 'group', 'match']) {
    const rule = settings.rules.find((r) => r.kind === kind && applies(r, name))
    if (rule) return rule
  }
}
export function restriction(settings: Settings, name: string, state: string, automatic: boolean) {
  const rule = matchingRule(settings, name)
  if (rule?.updates === 'blocked')
    return 'Updates sind durch die Prüfregel gesperrt. Die Prüfung bleibt unabhängig davon möglich.'
  if (
    automatic &&
    state !== 'running' &&
    (settings.runningOnly !== false || rule?.updates === 'running')
  )
    return 'Auto-Updates sind auf laufende Container beschränkt.'
  return ''
}
export function resolve(settings: Settings, name: string) {
  const rule = matchingRule(settings, name)
  if (rule) {
    return { minutes: rule.minutes, auto: rule.auto && rule.updates !== 'blocked', source: rule.id }
  }
  return { ...settings.defaults, source: '' }
}
export function autoEnabled(config: Settings, c: { name: string; self?: boolean }) {
  const rule = matchingRule(config, c.name)
  return !!rule?.auto && rule.updates !== 'blocked' && (!c.self || rule.kind === 'container')
}
export const services = ['Discord', 'ntfy', 'Gotify', 'Telegram'] as const
export type Channel = {
  id: string
  service: (typeof services)[number]
  name: string
  enabled: boolean
  url: string
  target: string
  secret: string
}
export type PublicChannel = Omit<Channel, 'secret' | 'url'>
export type User = { id: number; name: string; role: 'admin' | 'viewer' }
export type Session = { setup: boolean; restricted: boolean; user: User | null }
export type Check = {
  status: 'current' | 'available' | 'error' | 'fixed' | 'pending'
  time: number
  digest: string
  detail: string
}
export const parallelUpdates = 3
export type UpdatePhase = 'queued' | 'checking' | 'installing'
export type UpdateTarget = { id: string; digest: string }
export type Container = Check &
  ReturnType<typeof resolve> & {
    id: string
    name: string
    image: string
    imageId: string
    state: string
    blocked: string
    self?: boolean
    technicalBlock?: string
    updatePhase?: UpdatePhase
    autoPaused?: boolean
    local: string
  }
export type EventItem = {
  id: number
  time: number
  level: 'error' | 'success' | 'info'
  message: string
}
export type Snapshot = {
  containers: Container[]
  settings: Settings
  events: EventItem[]
  busy: string
  installing: boolean
  checking: boolean
  restarting: boolean
  offline: boolean
  channels: PublicChannel[]
  users: User[]
}
