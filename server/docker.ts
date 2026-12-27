import http from 'node:http'
import { readFileSync } from 'node:fs'
import { Problem } from './store.ts'

type Endpoint = {
  IPAddress?: string
  GlobalIPv6Address?: string
  IPAMConfig?: object
  Links?: string[]
  Aliases?: string[]
  DriverOpts?: object
  GwPriority?: number
  MacAddress?: string
}
type Mount = {
  Type: string
  Source: string
  Name?: string
  Destination: string
  Mode: string
  RW: boolean
}
export type Config = {
  Image: string
  Hostname: string
  Env?: string[]
  Labels?: Record<string, string>
  [key: string]: unknown
}
export type Inspect = {
  Id: string
  Image: string
  Name: string
  Config: Config
  RestartCount: number
  State: {
    Running: boolean
    Status: string
    StartedAt?: string
    ExitCode?: number
    OOMKilled?: boolean
    Health?: { Status: string; Log?: { Start: string; End: string; ExitCode: number }[] }
  }
  HostConfig: {
    NetworkMode: string
    AutoRemove: boolean
    Binds?: string[]
    Mounts?: { Type: string; Target: string; Source?: string }[]
    VolumesFrom?: string[]
    ContainerIDFile?: string
  }
  NetworkSettings: { Networks: Record<string, Endpoint> }
  Mounts: Mount[]
}
export type Listed = {
  Id: string
  Names: string[]
  Mounts?: Pick<Mount, 'Type' | 'Source' | 'Name' | 'Destination'>[]
  SizeRw?: number
  Ports?: import('../shared.ts').Port[]
  NetworkSettings?: { Networks: Record<string, Endpoint> }
  Image: string
  ImageID: string
  State: string
  Labels?: Record<string, string>
  HostConfig: { NetworkMode: string }
}
export type Image = {
  Id: string
  RepoDigests?: string[]
  Config: Config
  Os: string
  Architecture: string
}
type Distribution = {
  Descriptor: { digest: string }
  Platforms?: { os: string; architecture: string }[]
}
export type Engine = typeof docker

function registryHeader(image: string) {
  const path = process.env.GHCR_AUTH_FILE
  if (!path || !image.startsWith('ghcr.io/')) return {}
  const { auth } = JSON.parse(readFileSync(path, 'utf8'))
  const pair = Buffer.from(auth, 'base64').toString('utf8')
  const cut = pair.indexOf(':')
  if (cut < 1) throw new Problem('GHCR-Zugang ist unvollständig.')
  const spec = { username: pair.slice(0, cut), password: pair.slice(cut + 1), serveraddress: 'ghcr.io' }
  return { 'X-Registry-Auth': Buffer.from(JSON.stringify(spec)).toString('base64') }
}
export class TemporaryDockerError extends Problem {
  limited: boolean
  retryAfter?: number
  constructor(message: string, limited: boolean, retryAfter?: string) {
    super(message, 502)
    this.limited = limited
    if (retryAfter) {
      const ms = /^\d+$/.test(retryAfter)
        ? Number(retryAfter) * 1000
        : Date.parse(retryAfter) - Date.now()
      if (ms > 0) this.retryAfter = ms
    }
  }
}

function dockerError(status: number, body: string, retryAfter?: string) {
  if (/port is already allocated|address already in use|cannot assign requested address/i.test(body))
    return new Problem(
      'IP-Adresse oder Port nicht verfügbar. Bitte die Bindung auf dem Docker-Host prüfen.',
      502,
    )
  // Docker can wrap a registry response in an HTTP 500.
  if (
    status === 429 ||
    /toomanyrequests|too many requests|rate limit|(?:status(?: code)?|http)[: ]+429\b/i.test(body)
  )
    return new TemporaryDockerError(
      'Registry-Limit erreicht. Später erneut versuchen.',
      true,
      retryAfter,
    )
  if (status === 401 || status === 403 || /unauthorized|denied|authentication required/i.test(body))
    return new Problem('Registry verweigert den Zugriff. Zugang prüfen.', 502)
  if (status === 404 || /manifest unknown|manifest_unknown/i.test(body))
    return new Problem('Image oder Tag nicht gefunden.', status === 404 ? 404 : 502)
  const message = 'Docker-Anfrage fehlgeschlagen (HTTP ' + status + ').'
  if ([408, 500, 502, 503, 504].includes(status))
    return new TemporaryDockerError(message, false, retryAfter)
  return new Problem(message, 502)
}
export function request<T = void>(
  path: string,
  method = 'GET',
  body?: unknown,
  image?: string,
  pull = false,
  timeout?: number,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath: process.env.DOCKER_SOCKET || '/var/run/docker.sock',
        path: '/v1.47' + path,
        method,
        headers: { 'Content-Type': 'application/json', ...(image ? registryHeader(image) : {}) },
        signal: AbortSignal.timeout(timeout ?? (pull ? 1800000 : method === 'GET' ? 30000 : 180000)),
      },
      (res) => {
        let buffer = ''
        res.setEncoding('utf8')
        res.on('error', reject)
        res.on('data', (chunk) => {
          buffer += chunk
          if (pull && res.statusCode === 200) {
            const lines = buffer.split('\n')
            buffer = lines.pop() || ''
            for (const line of lines)
              if (/"error(Detail)?"\s*:/.test(line)) reject(dockerError(500, line))
          }
          if (buffer.length > 16e6) req.destroy(new Error('Response too large'))
        })
        res.on('end', () => {
          const status = res.statusCode || 500
          if (status >= 300 && status !== 304)
            return reject(dockerError(status, buffer, res.headers['retry-after']))
          if (pull && /"error(Detail)?"\s*:/.test(buffer)) return reject(dockerError(500, buffer))
          try {
            resolve(buffer && !pull ? JSON.parse(buffer) : undefined)
          } catch {
            reject(new Problem('Unerwartete Antwort von Docker.'))
          }
        })
      },
    )
    req.on('error', () =>
      reject(new Problem('Docker antwortet nicht. Socket und Berechtigungen prüfen.', 503)),
    )
    req.end(body ? JSON.stringify(body) : undefined)
  })
}
export function splitImage(image: string) {
  const i = image.lastIndexOf(':')
  return i > image.lastIndexOf('/')
    ? { repo: image.slice(0, i), tag: image.slice(i + 1) }
    : { repo: image, tag: 'latest' }
}
export function pinned(image: string) {
  return (
    image.includes('@') ||
    /^(sha256:)?[0-9a-f]{64}$/.test(image) ||
    !/^(?:[a-z0-9][a-z0-9._-]*(?::[0-9]+)?\/)*[a-z0-9][a-z0-9._-]*(?::[a-zA-Z0-9_][a-zA-Z0-9_.-]*)?$/.test(
      image,
    )
  )
}
const esc = encodeURIComponent
const ref = (name: string) => name.split('/').map(esc).join('/')
export const docker = {
  list: () => request<Listed[]>('/containers/json?all=1'),
  inspect: (id: string) => request<Inspect>('/containers/' + esc(id) + '/json'),
  image: (id: string) => request<Image>('/images/' + ref(id) + '/json'),
  distribution: (image: string) =>
    request<Distribution>('/distribution/' + ref(image) + '/json', 'GET', undefined, image),
  pull: (image: string) => {
    const { repo, tag } = splitImage(image)
    return request(
      '/images/create?fromImage=' + esc(repo) + '&tag=' + esc(tag),
      'POST',
      undefined,
      image,
      true,
    )
  },
  rename: (id: string, name: string) =>
    request('/containers/' + esc(id) + '/rename?name=' + esc(name), 'POST'),
  create: (name: string, config: object) =>
    request<{ Id: string }>('/containers/create?name=' + esc(name), 'POST', config),
  // Only for the TTY storage helper, which emits one JSON document and exits.
  helperOutput: (id: string) =>
    request<unknown>(
      '/containers/' + esc(id) + '/logs?stdout=1&follow=1',
      'GET',
      undefined,
      undefined,
      false,
      15000,
    ),
  stop: (id: string) => request('/containers/' + esc(id) + '/stop', 'POST'),
  start: (id: string) => request('/containers/' + esc(id) + '/start', 'POST'),
  restart: (id: string) => request('/containers/' + esc(id) + '/restart', 'POST'),
  pause: (id: string) => request('/containers/' + esc(id) + '/pause', 'POST'),
  unpause: (id: string) => request('/containers/' + esc(id) + '/unpause', 'POST'),
  remove: (id: string) => request('/containers/' + esc(id), 'DELETE'),
  createNetwork: (name: string, labels: Record<string, string>, ipv6 = false) =>
    request<{ Id: string }>('/networks/create', 'POST', {
      Name: name,
      Driver: 'bridge',
      EnableIPv6: ipv6 || undefined,
      Labels: labels,
    }),
  removeNetwork: (id: string) => request('/networks/' + esc(id), 'DELETE'),
  // Only for new Store containers. Docker retains all named volumes and bind mounts.
  discard: (id: string) => request('/containers/' + esc(id) + '?force=1&v=1', 'DELETE'),
}

export function isSelf(c: Listed) {
  return (
    c.Labels?.['io.dockottr.self'] === 'true' &&
    (c.Id.startsWith(process.env.HOSTNAME || '---') ||
      c.Names.includes('/' + (process.env.SELF_NAME || process.env.HOST_CONTAINERNAME || '---')))
  )
}
export function blocked(c: Listed) {
  if (c.Labels?.['io.dockottr.self'] === 'true' && !isSelf(c))
    return 'Eine andere DockOttr-Instanz bitte separat aktualisieren.'
  if (isSelf(c) && !c.Labels?.['com.docker.swarm.service.name'])
    return c.State === 'running' ? '' : 'DockOttr muss für ein Selbstupdate laufen.'
  if (c.Labels?.['com.docker.compose.project'] || c.Labels?.['com.docker.swarm.service.name'])
    return 'Diesen Dienst über Compose oder Swarm aktualisieren.'
  if (c.HostConfig.NetworkMode.startsWith('container:'))
    return 'Geteilten Netzwerkstack extern aktualisieren.'
  if (!['running', 'exited', 'created'].includes(c.State))
    return 'Container ist gerade nicht aktualisierbar.'
  return ''
}
