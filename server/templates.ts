import { argon2, randomBytes } from 'node:crypto'
import { promisify } from 'node:util'
import { storageBase, storageTargets, type StoreState } from '../shared.ts'
import type { AppInstall } from './apps.ts'

// Vaultwarden accepts an encoded Argon2id verifier in ADMIN_TOKEN.
async function adminHash(message: string) {
  const nonce = randomBytes(16)
  const hash = await promisify(argon2)('argon2id', {
    message,
    nonce,
    memory: 65536,
    passes: 3,
    parallelism: 4,
    tagLength: 32,
  })
  const encode = (buf: Buffer) => buf.toString('base64').replace(/=+$/, '')
  return '$argon2id$v=19$m=65536,t=3,p=4$' + encode(nonce) + '$' + encode(hash)
}

export type Service = {
  name: string
  image: string
  env?: string[]
  binds?: string[]
  probe?: string[]
  shm?: number
}
export async function services(
  input: AppInstall,
  state: StoreState,
  key: string,
): Promise<{ dependencies: Service[]; web: Service }> {
  const { app, storage } = input
  const photos = app === 'immich'
  const db = app + '-db'
  const cache = app + '-redis'
  const targets = storageTargets(state, storage)
  const config = storageBase(targets.config)
  const media = storageBase(targets.media)
  const postgres = storageBase(targets.postgres)
  const volume = (name: string, dest: string, root = config) =>
    (root ? root + '/' + app + '/' + key + '/' + name : 'dockottr-' + app + '-' + key + '-' + name) +
    ':' +
    dest
  const standalone = (service: Omit<Service, 'name'>) => ({
    dependencies: [],
    web: { name: app, ...service },
  })
  switch (input.app) {
    case 'nginx-proxy-manager':
      return standalone({
        image: 'jc21/nginx-proxy-manager:2.17.1',
        binds: [volume('data', '/data'), volume('letsencrypt', '/etc/letsencrypt')],
        probe: ['/usr/bin/check-health'],
      })
    case 'vaultwarden':
      return standalone({
        image: 'vaultwarden/server:latest',
        binds: [volume('data', '/data')],
        env: [
          'DOMAIN=' + new URL(input.domain).origin,
          'SIGNUPS_ALLOWED=false',
          'ADMIN_TOKEN=' + (await adminHash(input.password)),
        ],
        probe: ['/healthcheck.sh'],
      })
    case 'homeassistant':
      return standalone({
        image: 'ghcr.io/home-assistant/home-assistant:stable',
        binds: [volume('config', '/config')],
        probe: [
          'python3',
          '-c',
          "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8123/', timeout=7)",
        ],
      })
    case 'openspeedtest':
      return standalone({
        image: 'openspeedtest/latest:latest',
        probe: ['wget', '-q', '-O', '/dev/null', 'http://127.0.0.1:3000/'],
      })
    case 'ddns-updater':
      return standalone({
        image: 'qmcgaw/ddns-updater:latest',
        binds: [volume('config', '/updater/data')],
        env: ['PERIOD=' + input.ddns.minutes + 'm'],
      })
    case 'technitium':
      return standalone({
        image: 'technitium/dns-server:latest',
        binds: [volume('config', '/etc/dns')],
        env: [
          'DNS_SERVER_DOMAIN=' + input.domain,
          'DNS_SERVER_RECURSION=AllowOnlyForPrivateNetworks',
          ...(input.forwarders?.length
            ? [
                'DNS_SERVER_FORWARDERS=' + input.forwarders.join(','),
                'DNS_SERVER_FORWARDER_PROTOCOL=Udp',
              ]
            : []),
        ],
        probe: ['curl', '-fsS', 'http://127.0.0.1:5380/api/dnsClient/healthCheck'],
      })
  }
  const password = randomBytes(32).toString('hex')
  const dbEnv = ['POSTGRES_USER=postgres', 'POSTGRES_DB=' + app, 'POSTGRES_PASSWORD=' + password]
  const dependencies: Service[] = [
    {
      name: db,
      image: photos ? 'ghcr.io/immich-app/postgres:19-vectorchord1.5.0' : 'postgres:17-alpine',
      env: [...dbEnv, 'POSTGRES_INITDB_ARGS=--data-checksums'],
      binds: [volume('postgres', photos ? '/var/lib/postgresql' : '/var/lib/postgresql/data', postgres)],
      shm: 128 * 1024 * 1024,
      probe: ['pg_isready', '-h', '127.0.0.1', '-U', 'postgres', '-d', app],
    },
    {
      name: cache,
      image: photos ? 'valkey/valkey:9-alpine' : 'redis:8-alpine',
      binds: [volume('redis', '/data')],
      probe: [photos ? 'valkey-cli' : 'redis-cli', 'ping'],
    },
  ]
  if (photos)
    dependencies.push({
      name: 'immich-machine-learning',
      image: 'ghcr.io/immich-app/immich-machine-learning:v4',
      binds: [volume('models', '/cache')],
    })
  const web: Service = photos
    ? {
        name: app,
        image: 'ghcr.io/immich-app/immich-server:v4',
        env: [
          'DB_HOSTNAME=' + db,
          'DB_DATABASE_NAME=immich',
          'DB_USERNAME=postgres',
          'DB_PASSWORD=' + password,
          'REDIS_HOSTNAME=' + cache,
        ],
        binds: [volume('library', '/data', media), volume('cache', '/cache')],
      }
    : {
        name: app,
        image: 'nextcloud:35-apache',
        env: [...dbEnv, 'POSTGRES_HOST=' + db, 'REDIS_HOST=' + cache],
        binds: [volume('html', '/var/www/html'), volume('files', '/var/www/html/data', media)],
        probe: [
          'php',
          '-r',
          'exit((json_decode(file_get_contents("http://localhost/status.php"), true)["installed"] ?? false) ? 0 : 1);',
        ],
      }
  return { dependencies, web }
}

// Initial credentials go only to a short-lived helper sharing the unpublished
// setup container's network. Avoid NPM's password-logging INITIAL_ADMIN_* path.
export function createOwner(input: AppInstall) {
  if (input.app === 'homeassistant')
    return {
      entrypoint: [
        'python3',
        '-c',
        [
          'import json, os, urllib.request',
          "req = urllib.request.Request('http://127.0.0.1:8123/api/onboarding/users', os.environ['ACCOUNT'].encode(), {'Content-Type':'application/json'})",
          'result = json.load(urllib.request.urlopen(req,timeout=60))',
          "raise SystemExit(0 if result.get('auth_code') else 1)",
        ].join('\n'),
      ],
      account: {
        name: input.account,
        username: input.account,
        password: input.password,
        client_id: 'http://localhost:8123/',
        language: input.language,
      },
    }
  if (input.app !== 'nginx-proxy-manager' && input.app !== 'immich') return
  const proxy = input.app === 'nginx-proxy-manager'
  const path = proxy ? '81/api/users' : '2283/api/auth/admin-sign-up'
  const script = [
    "fetch('http://127.0.0.1:" + path + "', {",
    "  method:'POST', headers:{'Content-Type':'application/json'},",
    '  body:process.env.ACCOUNT, signal:AbortSignal.timeout(30000)',
    '}).then(async r=>{',
    '  const user=await r.json()',
    '  process.exit(r.ok && ' +
      (proxy ? "user.roles?.includes('admin')" : 'user.isAdmin===true') +
      ' ? 0 : 1)',
    '}).catch(()=>process.exit(1))',
  ].join('\n')
  return {
    entrypoint: ['node', '-e', script],
    account: proxy
      ? {
          name: 'Administrator',
          nickname: 'Admin',
          email: input.account,
          auth: { type: 'password', secret: input.password },
        }
      : { email: input.account, password: input.password, name: 'Admin' },
  }
}
