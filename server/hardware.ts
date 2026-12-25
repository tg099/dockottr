import { readFile, stat } from 'node:fs/promises'
import { z } from 'zod'
import type { Sample } from '../shared.ts'
import { diskStats } from './metrics.ts'

const gpu = z.object({
  gpu: z.number().min(0).max(100).optional(),
  vram: z.number().nonnegative().optional(),
  temp: z.number().min(-100).max(300).optional(),
})
export const gpuReport = z.object({
  time: z.number(),
  devices: z.array(gpu.extend({ name: z.string().regex(/^[\w .()-]{1,100}$/) })).max(128),
  containers: z.record(z.string().regex(/^[a-f0-9]{64}$/), gpu).default({}),
})
export class Hardware {
  disks: ReturnType<typeof diskStats>['disks'] = new Map()
  async read(time: number) {
    const warnings: string[] = [],
      devices: Sample[] = []
    let byId: z.infer<typeof gpuReport>['containers'] = {}
    try {
      const data = diskStats(
        await readFile(process.env.DISKSTATS_FILE || '/proc/diskstats', 'utf8'),
        this.disks,
      )
      this.disks = data.disks
      devices.push(...data.devices)
    } catch {
      this.disks.clear()
    }
    const path = process.env.GPU_FILE || '/run/dockottr/gpu.json'
    try {
      if ((await stat(path)).size > 1024 * 1024) throw Error()
      const report = gpuReport.parse(JSON.parse(await readFile(path, 'utf8')))
      if (Math.abs(time - report.time) > 30000) throw Error()
      for (const { name, ...values } of report.devices) devices.push({ name: '@gpu/' + name, values })
      byId = report.containers
    } catch (e) {
      if (process.env.GPU_FILE || (e as NodeJS.ErrnoException).code !== 'ENOENT')
        warnings.push('GPU-Export fehlt, ist ungültig oder älter als 30 Sekunden.')
    }
    return { devices, warnings, byId }
  }
}
