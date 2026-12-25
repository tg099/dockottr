import { tr, msg } from './language.ts'
import { useEffect, useState } from 'react'
import { api, errorText } from './ui.tsx'
import { clock } from './measurements.ts'
import type { Live } from '../shared.ts'
export function usePoll<T>(path: string, ms: number) {
  const [state, set] = useState<{ path: string; data?: T; error?: string }>({ path })
  useEffect(() => {
    if (!path) return
    let stopped = false,
      timer: number,
      busy = false
    async function refresh() {
      if (busy) return
      clearTimeout(timer)
      if (!document.hidden) {
        busy = true
        try {
          const data = await api<T>(path)
          if (!stopped) set({ path, data })
        } catch (e) {
          if (!stopped) set({ path, error: errorText(e) })
        } finally {
          busy = false
        }
      }
      if (!stopped) timer = window.setTimeout(refresh, ms)
    }
    const resume = () => {
      if (!document.hidden) void refresh()
    }
    document.addEventListener('visibilitychange', resume)
    void refresh()
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [path, ms])
  return state.path === path ? state : { path }
}
export function useLive(ms = 1000) {
  return usePoll<Live>('live', ms)
}
export function param(key = 'name') {
  return new URLSearchParams(location.hash.split('?')[1]).get(key) || ''
}
export const link = (page: string, name: string) => '#' + page + '?name=' + encodeURIComponent(name)
export function LiveStatus({ live }: { live: ReturnType<typeof useLive> }) {
  return (
    <>
      {live.error && (
        <p role="alert" className="notice red">
          {msg(live.error)}
        </p>
      )}
      {live.data?.warnings.map((w) => (
        <p className="notice warning" key={msg(w)}>
          {msg(w)}
        </p>
      ))}
      {!live.error && !live.data?.time && (
        <p className="notice">{tr('Warte auf die erste Docker-Messung …')}</p>
      )}
    </>
  )
}
export function Updated({ data }: { data?: Live }) {
  return data?.time ? (
    <span className="updated">
      <i className={'dot ' + (data.warnings.length ? 'off' : '')} />
      <span>
        {tr('Stand')} {clock(data.time)}
        <span className="cadence">
          {' '}
          · {data.interval / 1000} {tr('s Takt')}
        </span>
      </span>
    </span>
  ) : null
}
