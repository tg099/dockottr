import { useEffect, useState } from 'react'
import {
  Trash2,
  CheckCircle2,
  AlertCircle,
  Info,
  Search,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import {
  eventLabels,
  historyFilters,
  historyLimit,
  type EventItem,
  type HistoryFilter,
  type HistoryPage,
} from '../shared.ts'
import { api, ContainerMark, errorText, useApp } from './ui.tsx'

export function EventContent({ event }: { event: EventItem }) {
  const { data } = useApp()
  const { containerName: name, image, level, message } = event
  const container = name && data.containers.find((c) => c.name === name && (!image || c.image === image))
  const Icon = level === 'error' ? AlertCircle : level === 'success' ? CheckCircle2 : Info
  const tone = level === 'error' ? 'red' : level === 'success' ? 'green' : 'blue'
  const status = level === 'error' ? 'Fehler' : level === 'success' ? 'Erfolg' : 'Information'
  const action = name && event.kind === 'available' ? name + ' · ' + eventLabels.available : message
  return (
    <>
      <span className="symbol" role="img" aria-label={status}>
        {name && <ContainerMark container={container || { image: image || name }} />}
        <span className={(name ? 'event-status ' : 'metric-icon ') + tone}>
          <Icon />
        </span>
      </span>
      <span className="grow event-text">
        <strong>
          {name && !action.startsWith(name + ' ') ? name + ' · ' : ''}
          {action}
        </strong>
        {image && <small>{image}</small>}
      </span>
    </>
  )
}

export function HistoryView() {
  const { data, admin, open, run } = useApp()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<HistoryFilter>('all')
  const [hours, setHours] = useState(0)
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<HistoryPage>()
  const [error, setError] = useState('')
  const latest = data.events[0]?.id
  const minute = hours ? Math.floor(Date.now() / 60000) : 0
  useEffect(() => {
    let active = true
    const timer = setTimeout(
      async () => {
        const since = hours ? Date.now() - hours * 3600000 : 0
        const params = new URLSearchParams({ query, filter, since: String(since), page: String(page) })
        try {
          const history = await api<HistoryPage>('history?' + params)
          if (active) {
            setResult(history)
            setError('')
          }
        } catch (e) {
          if (active) setError(errorText(e))
        }
      },
      query ? 180 : 0,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, filter, hours, page, latest, minute])
  const events = result?.entries ?? []
  function reset() {
    setQuery('')
    setFilter('all')
    setHours(0)
    setPage(1)
  }
  return (
    <>
      <header className="page-title">
        <div>
          <h1>Verlauf</h1>
          <p>
            {result
              ? `${result.total.toLocaleString('de-DE')} von ${historyLimit.toLocaleString('de-DE')} Einträgen gespeichert`
              : 'Lade Verlauf …'}
          </p>
        </div>
        {admin && (
          <button
            className="secondary clear-history"
            disabled={!result?.total}
            onClick={() =>
              open({
                kind: 'confirm',
                title: 'Gesamten Verlauf löschen?',
                label: 'Verlauf löschen',
                description:
                  'Alle Einträge werden endgültig gelöscht, auch die ausgeblendeten. Die letzten Prüfergebnisse, Zeitpläne und Einstellungen bleiben erhalten.',
                submit: async () => {
                  await run('history/clear', { confirm: true }, 'Verlauf gelöscht.')
                  reset()
                },
              })
            }
          >
            <Trash2 /> Verlauf löschen
          </button>
        )}
      </header>
      <section className="panel">
        <div className="toolbar history-filters">
          <div className="search">
            <Search />
            <input
              type="search"
              placeholder="Container, Image oder Meldung …"
              maxLength={200}
              aria-label="Verlauf durchsuchen"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
            />
          </div>
          <select
            aria-label="Ereignisart"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as HistoryFilter)
              setPage(1)
            }}
          >
            {Object.entries(historyFilters).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Zeitraum"
            value={hours}
            onChange={(e) => {
              setHours(Number(e.target.value))
              setPage(1)
            }}
          >
            <option value={0}>Gesamter Zeitraum</option>
            <option value={1}>Letzte Stunde</option>
            <option value={24}>Letzte 24 Stunden</option>
            <option value={168}>Letzte 7 Tage</option>
            <option value={720}>Letzte 30 Tage</option>
          </select>
        </div>
        {result && (
          <div className="history-navigation">
            <span aria-live="polite">{result.matches.toLocaleString('de-DE')} Treffer</span>
            {(query || filter !== 'all' || hours > 0) && (
              <button className="textbtn" onClick={reset}>
                <RotateCcw /> Filter zurücksetzen
              </button>
            )}
            {result.pages > 1 && (
              <div className="acts">
                <button
                  className="icon"
                  aria-label="Vorherige Seite"
                  disabled={result.page === 1}
                  onClick={() => setPage(result.page - 1)}
                >
                  <ChevronLeft />
                </button>
                <span>
                  Seite {result.page} von {result.pages}
                </span>
                <button
                  className="icon"
                  aria-label="Nächste Seite"
                  disabled={result.page === result.pages}
                  onClick={() => setPage(result.page + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
        )}
        {error && (
          <p className="placeholder" role="alert">
            {error}
          </p>
        )}
        {!error &&
          events.map((e) => (
            <div className="listrow event" key={e.id}>
              <EventContent event={e} />
              <time dateTime={new Date(e.time).toISOString()}>
                {new Date(e.time).toLocaleString('de-DE')}
              </time>
            </div>
          ))}
        {!error && result && !events.length && (
          <p className="placeholder">
            {result.total
              ? 'Keine passenden Einträge. Ändere die Filter oder die Suche.'
              : 'Noch keine Einträge.'}
          </p>
        )}
      </section>
    </>
  )
}
