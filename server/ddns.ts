import { z } from 'zod'
import { validHostname } from '../shared.ts'

// Only built-in providers are supported. Each one receives exactly the fields it needs.
const secret = z
  .string()
  .min(1)
  .max(1024)
  .regex(/^[^\0\r\n]+$/)
  .refine((v) => !!v.trim())
const account = z.discriminatedUnion('provider', [
  z.strictObject({
    provider: z.literal('cloudflare'),
    token: secret,
    zone_identifier: z.string().regex(/^[0-9a-f]{32}$/i),
    proxied: z.boolean(),
  }),
  z.strictObject({ provider: z.literal('duckdns'), token: secret }),
  z.strictObject({ provider: z.literal('desec'), token: secret }),
  z.strictObject({ provider: z.literal('strato'), password: secret }),
  z.strictObject({ provider: z.literal('ionos'), api_key: secret }),
  z.strictObject({ provider: z.literal('hetznercloud'), token: secret }),
  z.strictObject({ provider: z.literal('ipv64'), key: secret }),
  z.strictObject({
    provider: z.literal('netcup'),
    customer_number: z.string().regex(/^\d{1,20}$/),
    api_key: secret,
    password: secret,
  }),
  z.strictObject({ provider: z.literal('noip'), username: secret, password: secret }),
])
export const ddnsSchema = z
  .strictObject({
    account,
    domains: z
      .array(z.string().trim().toLowerCase().refine(validHostname))
      .min(1)
      .max(20)
      .refine((list) => new Set(list).size === list.length),
    family: z.enum(['ipv4', 'ipv6', 'both']),
    minutes: z.int().min(5).max(1440),
  })
  .refine(
    ({ account, domains }) =>
      account.provider !== 'duckdns' || domains.every((d) => /^[^.]+\.duckdns\.org$/.test(d)),
    'Bitte die vollständige DuckDNS-Adresse angeben.',
  )
export function ddnsConfig({ account, domains, family }: z.infer<typeof ddnsSchema>) {
  const versions = family === 'both' ? ['ipv4', 'ipv6'] : [family]
  return JSON.stringify({
    settings: domains.flatMap((domain) =>
      versions.map((ip_version) => ({
        ...account,
        domain,
        ip_version,
        ...(account.provider === 'cloudflare' ? { ttl: 1 } : {}),
      })),
    ),
  })
}

// Initialize a fresh bind mount or Docker volume. The running updater gets no
// credentials in its Docker environment. Its image runs as 1000:1000.
export const writeDnsConfig = [
  "import fs from 'node:fs'",
  "const path='/seed/config.json'",
  "fs.writeFileSync(path,process.env.SETTINGS,{mode:0o600,flag:'wx'})",
  'fs.chownSync(path,1000,1000)',
  "fs.chownSync('/seed',1000,1000)",
].join('\n')

// The image checks DNS propagation. A pending DNS change must not roll back an
// otherwise working installation. Check the local web UI in its network instead.
export const checkDnsWeb = [
  'const until=Date.now()+45000',
  'while(Date.now()<until){',
  "  const r=await fetch('http://127.0.0.1:8000/',{signal:AbortSignal.timeout(3000),redirect:'manual'}).catch(()=>null)",
  '  if(r && r.status<400) process.exit(0)',
  '  await new Promise(resolve=>setTimeout(resolve,1000))',
  '}',
  'process.exit(1)',
].join('\n')
