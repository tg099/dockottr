import http from 'node:http'
import { stripVTControlCharacters } from 'node:util'
import type { LogLine } from '../shared.ts'
import { Problem } from './store.ts'

export function decodeLogs(buffer: Buffer, tty: boolean, tail: number) {
  const lines: LogLine[] = []
  function append(stream: LogLine['stream'], bytes: Buffer) {
    if (!bytes.length) return
    const text = stripVTControlCharacters(bytes.toString('utf8')).replace(/\r?\n$/, '')
    for (const hit of text.matchAll(/([^\n]*)(?:\n|$)/g)) {
      if (!hit[0] && hit.index === text.length && text.length) break
      if (lines.length >= tail * 2) lines.splice(0, tail)
      lines.push({ stream, text: hit[1].replace(/\r$/, '') })
    }
  }
  if (tty) append('tty', buffer)
  else {
    // Docker multiplexes stdout and stderr into frames with an 8-byte header.
    let offset = 0
    while (offset < buffer.length) {
      if (offset + 8 > buffer.length || ![1, 2].includes(buffer[offset]))
        throw new Problem('Ungültiger Docker-Logstream.', 502)
      const end = offset + 8 + buffer.readUInt32BE(offset + 4)
      if (end > buffer.length) throw new Problem('Unvollständiger Docker-Logstream.', 502)
      append(buffer[offset] === 1 ? 'stdout' : 'stderr', buffer.subarray(offset + 8, end))
      offset = end
    }
  }
  return lines.slice(-tail)
}
export function readLogs(id: string, tty: boolean, tail: number) {
  return new Promise<LogLine[]>((resolve, reject) => {
    const failed = () =>
      reject(new Problem('Logs nicht verfügbar. Container und Log-Treiber prüfen.', 502))
    const req = http.get(
      {
        socketPath: process.env.DOCKER_SOCKET || '/var/run/docker.sock',
        path:
          '/v1.47/containers/' +
          encodeURIComponent(id) +
          '/logs?stdout=1&stderr=1&timestamps=1&tail=' +
          tail,
        signal: AbortSignal.timeout(8000),
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy()
          failed()
          return
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('error', failed)
        res.on('data', (b: Buffer) => {
          size += b.length
          if (size > 2 * 1024 * 1024) {
            reject(new Problem('Mehr als 2 MiB. Weniger Zeilen auswählen.', 413))
            res.destroy()
          } else chunks.push(b)
        })
        res.on('end', () => {
          try {
            resolve(decodeLogs(Buffer.concat(chunks), tty, tail))
          } catch (e) {
            reject(e)
          }
        })
      },
    )
    req.on('error', failed)
  })
}
