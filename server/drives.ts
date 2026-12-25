import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { isSelf, type Engine, type Listed } from './docker.ts'
import { Problem } from './store.ts'
import { validFolder, type StorageTarget } from '../shared.ts'

const driveSchema = z.strictObject({
  path: z.string().refine((path) => path.startsWith('/mnt/') && validFolder(path.slice(5))),
  filesystem: z.string().min(1).max(64),
  total: z.number().positive(),
  free: z.number().nonnegative(),
})

export async function scanDrives(api: Engine, rows: Listed[], targets: StorageTarget[] = []) {
  const self = rows.find(isSelf)
  if (!self)
    throw new Problem(
      'Laufwerkserkennung benötigt den DockOttr-Container. Weitere Speicherorte über STORE_DRIVES festlegen.',
    )
  let id: string | undefined
  let report
  try {
    // Use this installation's image by ID. No network, Docker socket or data volume.
    const helper = await api.create('dockottr-drives-' + randomUUID(), {
      Image: self.ImageID,
      Entrypoint: ['node'],
      Cmd: ['server/scan-drives.ts'],
      Env: ['TARGETS=' + JSON.stringify(targets)],
      Labels: { 'io.dockottr.helper': 'true', 'io.dockottr.self': 'false' },
      Healthcheck: { Test: ['NONE'] },
      Tty: true,
      HostConfig: {
        NetworkMode: 'none',
        ReadonlyRootfs: true,
        CapDrop: ['ALL'],
        SecurityOpt: ['no-new-privileges:true'],
        LogConfig: { Type: 'local' },
        Mounts: [
          {
            Type: 'bind',
            Source: '/mnt',
            Target: '/mnt',
            ReadOnly: true,
            BindOptions: { ReadOnlyForceRecursive: true },
          },
        ],
      },
    })
    id = helper.Id
    await api.start(id)
    report = z
      .strictObject({ drives: z.array(driveSchema).max(512), invalid: z.boolean() })
      .parse(await api.helperOutput(id))
  } catch {
    throw new Problem(
      'Laufwerke konnten nicht gelesen werden. Prüfe /mnt auf dem Docker-Host oder verwende STORE_DRIVES.',
      503,
    )
  } finally {
    if (id) await api.discard(id)
  }
  if (report.invalid)
    throw new Problem('Wähle einen Unterordner ohne Verknüpfungen oder weitere Laufwerke.')
  return report.drives.sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }))
}
