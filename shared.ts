export type Policy = { minutes: number; auto: boolean }
export type Rule = Policy & {
  id: string
  kind: 'container' | 'group' | 'match'
  name: string
  members: string[]
}
export type Settings = { defaults: Policy; rules: Rule[] }
export const defaults: Settings = { defaults: { minutes: 360, auto: false }, rules: [] }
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
export function resolve(settings: Settings, name: string) {
  for (const kind of ['container', 'group', 'match']) {
    const rule = settings.rules.find((r) => r.kind === kind && applies(r, name))
    if (rule) return { minutes: rule.minutes, auto: rule.auto, source: rule.id }
  }
  return { ...settings.defaults, source: '' }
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
export type Container = Check &
  ReturnType<typeof resolve> & {
    id: string
    name: string
    image: string
    imageId: string
    state: string
    blocked: string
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
  offline: boolean
  channels: PublicChannel[]
  users: User[]
}
