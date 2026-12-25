import { RequestError } from './ui.tsx'
import { useState } from 'react'
import { dnsProviders, validHostname, type DnsProvider } from '../shared.ts'
import { tr } from './language.ts'

export function ddnsValues(form: Record<string, string>) {
  const domains = form.domains
    .split(/[,\s]+/)
    .filter(Boolean)
    .map((d) => d.toLowerCase())
  if (
    !domains.length ||
    domains.length > 20 ||
    domains.some((d) => !validHostname(d)) ||
    new Set(domains).size !== domains.length
  )
    throw new RequestError(tr('Gib bis zu 20 unterschiedliche, vollständige Domains ein.'))
  const account: Record<string, string | boolean> = { provider: form.provider }
  for (const key of [
    'zone_identifier',
    'api_key',
    'token',
    'key',
    'password',
    'username',
    'customer_number',
  ])
    if (form[key]) account[key] = form[key]
  if (form.provider === 'cloudflare') account.proxied = !!form.proxied
  return { account, domains, family: form.family, minutes: Number(form.minutes) }
}

export function DdnsFields() {
  const [provider, select] = useState<DnsProvider>('cloudflare')
  return (
    <>
      <label>
        {tr('DynDNS-Anbieter')}
        <select name="provider" value={provider} onChange={(e) => select(e.target.value as DnsProvider)}>
          {Object.entries(dnsProviders).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div key={provider} className="store-access">
        <label>
          {tr('Domains, durch Kommas getrennt')}
          <input
            required
            name="domains"
            placeholder={
              provider === 'duckdns' ? 'nas.duckdns.org' : 'nas.example.com, cloud.example.com'
            }
            autoComplete="off"
          />
        </label>
        {provider === 'cloudflare' && (
          <>
            <label>
              {tr('Zonen-ID')}
              <input
                required
                name="zone_identifier"
                pattern="[a-fA-F0-9]{32}"
                placeholder={tr('32 Zeichen')}
                autoComplete="off"
              />
            </label>
            <label className="store-check">
              <input name="proxied" type="checkbox" />
              {tr('Cloudflare-Proxy aktivieren')}
            </label>
          </>
        )}
        {provider === 'netcup' && (
          <label>
            {tr('Kundennummer')}
            <input required inputMode="numeric" name="customer_number" pattern="[0-9]{1,20}" />
          </label>
        )}
        {provider === 'noip' && (
          <label>
            {tr('Benutzername')}
            <input required name="username" maxLength={1024} autoComplete="off" />
          </label>
        )}
        {(provider === 'netcup' || provider === 'ionos') && (
          <label>
            {tr('API-Schlüssel')}
            <input
              required
              type="password"
              maxLength={1024}
              name="api_key"
              placeholder={provider === 'ionos' ? tr('Präfix.Schlüssel') : undefined}
              autoComplete="new-password"
            />
          </label>
        )}
        {provider === 'netcup' || provider === 'noip' || provider === 'strato' ? (
          <label>
            {provider === 'netcup' ? tr('API-Passwort') : tr('DynDNS-Passwort')}
            <input
              required
              type="password"
              name="password"
              maxLength={1024}
              autoComplete="new-password"
            />
          </label>
        ) : (
          provider !== 'ionos' && (
            <label>
              {provider === 'ipv64' ? tr('API-Schlüssel') : 'API-Token'}
              <input
                required
                type="password"
                maxLength={1024}
                name={provider === 'ipv64' ? 'key' : 'token'}
                autoComplete="new-password"
              />
            </label>
          )
        )}
        <div className="store-pair">
          <label>
            {tr('IP-Version')}
            <select name="family">
              <option value="ipv4">IPv4</option>
              <option value="ipv6">IPv6</option>
              <option value="both">IPv4 + IPv6</option>
            </select>
          </label>
          <label>
            {tr('Intervall (Min.)')}
            <input type="number" defaultValue="5" min="5" max="1440" name="minutes" required />
          </label>
        </div>
        <label className="store-check">
          <input type="checkbox" required />
          {tr('DDNS Updater darf diese DNS-Einträge ab dem Start ändern.')}
        </label>
      </div>
    </>
  )
}
