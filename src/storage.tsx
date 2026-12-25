import { useState } from 'react'
import { HardDrive, RefreshCw, SlidersHorizontal } from 'lucide-react'
import {
  databaseDrive,
  storageBase,
  storageTargets,
  storageKinds,
  validFolder,
  type AppId,
  type AppStorage,
  type StorageTarget,
  type StoreDrive,
  type StoreState,
} from '../shared.ts'
import { msg, tr } from './language.ts'
import { api, errorText, useApp } from './ui.tsx'
import { bytes } from './measurements.ts'

function destinations(store: StoreState, drives: StoreDrive[], database: boolean) {
  const paths = database ? [] : store.roots
  return [
    ...new Set([
      '',
      ...paths,
      ...drives.filter((d) => !database || databaseDrive(d)).map((d) => d.path),
    ]),
  ]
}

export function useStorage(store: StoreState, app: AppId) {
  const [storage, setStorage] = useState<AppStorage>({})
  const [result, setResult] = useState<StoreDrive[]>()
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const drives = result ?? store.drives ?? []
  async function scan() {
    setScanning(true)
    setError('')
    try {
      setResult(await api<StoreDrive[]>('store/drives', {}))
    } catch (e) {
      setResult([])
      setError(errorText(e))
    } finally {
      setScanning(false)
    }
  }
  function change(kind: keyof AppStorage, target: StorageTarget) {
    setStorage((current) => ({ ...current, [kind]: target }))
  }
  const targets = storageTargets(store, storage)
  const invalid = storageKinds(app).some((kind) => {
    const target = targets[kind]
    return (
      !destinations(store, drives, kind === 'postgres').includes(target.root) ||
      drives.find((d) => d.path === target.root)?.free === 0 ||
      (!!target.folder && !validFolder(target.folder))
    )
  })
  return {
    storage,
    targets,
    change,
    scan,
    scanning,
    error,
    drives,
    scanned: !!(result ?? store.drives),
    invalid,
  }
}

export function StorageFields({ app, options }: { app: AppId; options: ReturnType<typeof useStorage> }) {
  const { data } = useApp()
  const store = data.store!
  const { targets, change, scan, scanning, error, drives, scanned } = options
  const config: Record<AppId, [string, string]> = {
    nextcloud: [tr('Konfiguration und Cache'), 'html, redis'],
    immich: [tr('Cache und KI-Modelle'), 'cache, models, redis'],
    'nginx-proxy-manager': [tr('Daten und Zertifikate'), 'data, letsencrypt'],
    vaultwarden: [tr('Tresore und Anhänge'), 'data'],
    homeassistant: [tr('Konfiguration und Verlauf'), 'config'],
    technitium: [tr('DNS-Zonen und Einstellungen'), 'config'],
    'ddns-updater': [tr('Konfiguration und IP-Verlauf'), 'config'],
    openspeedtest: ['', ''],
  }
  const sections = {
    media: app === 'immich' ? [tr('Fotos und Videos'), 'library'] : [tr('Dateien'), 'files'],
    config: config[app],
    postgres: ['PostgreSQL', 'postgres'],
  }
  const kinds = storageKinds(app)
  if (!kinds.length) return null
  return (
    <section className="store-drives">
      <header>
        <h3>
          <HardDrive />
          {tr('Speicherorte')}
        </h3>
        <button
          type="button"
          className="textbtn"
          onClick={scan}
          disabled={scanning || data.offline || !!data.busy}
        >
          <RefreshCw className={scanning ? 'spin' : ''} />
          {scanning ? tr('Suche Laufwerke …') : scanned ? tr('Neu einlesen') : tr('Laufwerke erkennen')}
        </button>
      </header>
      {error ? (
        <small role="alert" className="red">
          {msg(error)}
        </small>
      ) : scanned && !drives.length ? (
        <small role="status">
          {tr(
            'Keine Laufwerke unter /mnt erkannt. Weitere Ordner lassen sich über STORE_DRIVES freigeben.',
          )}
        </small>
      ) : null}
      {kinds.map((kind) => {
        const [label, folders] = sections[kind]
        const target = targets[kind]
        const drive = drives.find((d) => d.path === target.root)
        const roots = destinations(store, drives, kind === 'postgres')
        const missing = !roots.includes(target.root)
        const invalid = !!target.folder && !validFolder(target.folder)
        return (
          <div key={kind} className="store-target">
            <label>
              <span>
                {label}
                {drive && <small>{tr('{} frei', bytes(drive.free))}</small>}
              </span>
              <select
                value={target.root}
                disabled={scanning}
                onChange={(e) => change(kind, { root: e.target.value })}
              >
                {missing && (
                  <option value={target.root} disabled>
                    {target.root} · {tr('Nicht verfügbar')}
                  </option>
                )}
                {roots.map((path) => {
                  const volume = drives.find((d) => d.path === path)
                  return (
                    <option key={path} value={path} disabled={volume?.free === 0}>
                      {path || tr('Docker-Volume')}
                      {volume ? ' · ' + volume.filesystem : ''}
                    </option>
                  )
                })}
              </select>
            </label>
            {target.root && !missing && (
              <>
                {drive && (
                  <meter
                    min={0}
                    max={drive.total}
                    value={drive.total - drive.free}
                    aria-label={tr('Belegter Speicher · {}', label)}
                    title={tr('{} von {} belegt', bytes(drive.total - drive.free), bytes(drive.total))}
                  />
                )}
                <input
                  aria-label={tr('Unterordner · {}', label)}
                  placeholder={tr('Unterordner (optional)')}
                  value={target.folder ?? ''}
                  maxLength={160}
                  aria-invalid={invalid}
                  autoComplete="off"
                  onChange={(e) =>
                    change(kind, { root: target.root, folder: e.target.value || undefined })
                  }
                />
                {invalid ? (
                  <small className="red" role="alert">
                    {tr(
                      'Gib einen relativen Ordner ohne Punktsegmente oder abschließenden Schrägstrich ein.',
                    )}
                  </small>
                ) : (
                  <code>
                    {storageBase(target)}/{app}/…/{folders}
                  </code>
                )}
              </>
            )}
            {(missing || drive?.free === 0) && (
              <small role="alert" className="red">
                {tr('Wähle einen verfügbaren Speicherort mit freiem Platz.')}
              </small>
            )}
          </div>
        )
      })}
      <small>
        {kinds.includes('postgres')
          ? tr('PostgreSQL benötigt ein lokales Laufwerk. Docker-Volumes werden neu angelegt.')
          : tr('DockOttr erstellt einen eigenen Ordner oder ein neues Docker-Volume.')}
      </small>
    </section>
  )
}

const zones = ['UTC', ...Intl.supportedValuesOf('timeZone')]
export function AdvancedSettings() {
  return (
    <details
      className="store-storage"
      onInvalidCapture={(event) => {
        event.currentTarget.open = true
      }}
    >
      <summary>
        <SlidersHorizontal />
        {tr('Erweiterte Einstellungen')}
      </summary>
      <div className="store-options">
        <label>
          {tr('Zeitzone')}
          <select name="timeZone">
            <option value="">{tr('Vorgabe des Images')}</option>
            {zones.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
        </label>
        <label>
          {tr('Neustart der Dienste')}
          <select name="restart">
            <option value="unless-stopped">{tr('Außer bei manuellem Stopp')}</option>
            <option value="always">{tr('Immer')}</option>
            <option value="on-failure">{tr('Nur bei Fehlern')}</option>
            <option value="no">{tr('Nie')}</option>
          </select>
        </label>
        <label>
          {tr('CPU-Kerne')}
          <input
            type="number"
            min={0.25}
            max={256}
            step={0.25}
            name="cpu"
            placeholder={tr('Unbegrenzt')}
          />
        </label>
        <label>
          {tr('RAM (MiB)')}
          <input type="number" min={512} max={1048576} name="memory" placeholder={tr('Unbegrenzt')} />
        </label>
        <small>
          {tr(
            'CPU- und RAM-Limits gelten nur für den Webdienst. Zu niedrige Werte können den Start verhindern.',
          )}
        </small>
      </div>
    </details>
  )
}
