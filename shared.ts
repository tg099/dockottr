export const minPasswordLength = 8

export type Policy = { minutes: number; auto: boolean }
export type Rule = Policy & {
  id: string
  kind: 'container' | 'group' | 'folder' | 'match'
  folderId?: string
  name: string
  members: string[]
  updates?: 'allowed' | 'running' | 'blocked'
}
export type Folder = { id: string; name: string; members: string[] }
export type FolderView = { folders: Folder[]; error: string }
export type Settings = { defaults: Policy; rules: Rule[]; runningOnly: boolean }
export const defaults: Settings = {
  defaults: { minutes: 360, auto: false },
  rules: [],
  runningOnly: true,
}
// Persist only the reference. Resolve names and membership from the current
// inventory, including for the preview of an unsaved rule.
export function withFolders(config: Settings, view: FolderView) {
  const folders = new Map(view.folders.map((f) => [f.id, f]))
  const rules = config.rules.map((r) => {
    if (r.kind !== 'folder') return r
    const folder = folders.get(r.folderId || '')
    return { ...r, name: folder?.name ?? r.name, members: folder?.members ?? [] }
  })
  return { ...config, rules, folderError: rules.some((r) => r.kind === 'folder') && !!view.error }
}
export function applies(rule: Rule, name: string) {
  switch (rule.kind) {
    case 'container':
      return rule.name === name
    case 'folder':
    case 'group':
      return rule.members.includes(name)
    case 'match':
      return name.toLowerCase().includes(rule.name.toLowerCase())
  }
}
export function matchingRule(settings: Settings, name: string) {
  for (const kind of ['container', 'group', 'folder', 'match']) {
    const rule = settings.rules.find((r) => r.kind === kind && applies(r, name))
    if (rule) return rule
  }
}
export function restriction(
  settings: Settings & { folderError?: boolean },
  name: string,
  state: string,
  automatic: boolean,
) {
  const rule = matchingRule(settings, name)
  if (settings.folderError && rule?.kind !== 'container' && rule?.kind !== 'group')
    return 'FolderView2 ist nicht lesbar. Updates pausieren, bis die Ordnerregeln geprüft werden können.'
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
    folderLabel?: string
    icon?: string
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
  folderView: FolderView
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
