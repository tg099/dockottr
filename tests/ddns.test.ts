import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ddnsConfig, ddnsSchema } from '../server/ddns.ts'
import { dnsProviders, type DnsProvider } from '../shared.ts'

const accounts: Record<DnsProvider, Record<string, string | boolean>> = {
  cloudflare: { zone_identifier: 'a'.repeat(32), token: 'token', proxied: false },
  duckdns: { token: 'token' },
  desec: { token: 'token' },
  hetznercloud: { token: 'token' },
  strato: { password: 'password' },
  netcup: { customer_number: '123456', api_key: 'key', password: 'password' },
  ionos: { api_key: 'prefix.key' },
  noip: { username: 'user', password: 'password' },
  ipv64: { key: 'key' },
}

test('every selectable provider receives its own credentials and canonical hostnames', () => {
  for (const provider of Object.keys(dnsProviders) as DnsProvider[]) {
    const account = { provider, ...accounts[provider] }
    const domain = provider === 'duckdns' ? 'nas.duckdns.org' : 'nas.example.org'
    const request = { account, domains: [domain.toUpperCase()], family: 'ipv6', minutes: 5 }
    const result = JSON.parse(ddnsConfig(ddnsSchema.parse(request)))
    assert.deepEqual(result.settings, [
      { ...account, domain, ip_version: 'ipv6', ...(provider === 'cloudflare' ? { ttl: 1 } : {}) },
    ])
    for (const field of Object.keys(accounts[provider])) {
      assert.equal(
        ddnsSchema.safeParse({ ...request, account: { ...account, [field]: undefined } }).success,
        false,
      )
    }
    assert.equal(
      ddnsSchema.safeParse({ ...request, account: { ...account, url: 'https://example.net/' } }).success,
      false,
    )
  }
})

test('DDNS rejects control characters, empty credentials, duplicate records and unsafe intervals', () => {
  const base = {
    account: { provider: 'duckdns', token: 'secret' },
    domains: ['nas.duckdns.org'],
    family: 'ipv4',
    minutes: 5,
  }
  for (const bad of [
    ...['', '\r', ' ', 'api\nkey', 'token\0'].map((token) => ({
      account: { provider: 'duckdns', token },
    })),
    { domains: ['nas.example.org'] },
    { domains: ['NAS.duckdns.org', 'nas.duckdns.org'] },
    { domains: ['127.0.0.1'] },
    { domains: [] },
    { domains: Array.from({ length: 21 }, (_, i) => 'host' + i + '.duckdns.org') },
    { minutes: 4 },
    { minutes: 1441 },
    { minutes: 7.5 },
  ])
    assert.equal(ddnsSchema.safeParse({ ...base, ...bad }).success, false)
})
