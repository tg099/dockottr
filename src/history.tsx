import { tr, locale, language, msg } from './language.ts'
import { useEffect, useState } from 'react'
import {
  Trash2,
  SlidersHorizontal,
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
  const status = level === 'error' ? tr('Fehler') : level === 'success' ? tr('Erfolg') : 'Information'
  const action =
    name && event.kind === 'available' ? name + ' · ' + tr(eventLabels.available) : msg(message)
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
  const [showFilters, setShowFilters] = useState(false)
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
        const params = new URLSearchParams({
          language,
          query,
          filter,
          since: String(since),
          page: String(page),
        })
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
  }, [query, filter, hours, page, latest, minute, language])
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
          <h1>{tr('Verlauf')}</h1>
          <p>
            {result
              ? tr(
                  '{} von {} Einträgen gespeichert',
                  result.total.toLocaleString(locale),
                  historyLimit.toLocaleString(locale),
                )
              : tr('Lade Verlauf …')}
          </p>
        </div>
        {admin && !!result?.total && (
          <button
            className="secondary clear-history"
            onClick={() =>
              open({
                kind: 'confirm',
                title: tr('Gesamten Verlauf löschen?'),
                label: tr('Verlauf löschen'),
                description: tr(
                  'Alle Einträge werden endgültig gelöscht, auch die ausgeblendeten. Die letzten Prüfergebnisse, Zeitpläne und Einstellungen bleiben erhalten.',
                ),
                submit: async () => {
                  await run('history/clear', { confirm: true }, tr('Verlauf gelöscht.'))
                  reset()
                },
              })
            }
          >
            <Trash2 /> {tr('Verlauf löschen')}
          </button>
        )}
      </header>
      <section className="panel">
        <div className={'toolbar history-filters' + (showFilters ? ' expanded' : '')}>
          <div className="search">
            <Search />
            <input
              type="search"
              placeholder={tr('Container, Image oder Meldung …')}
              maxLength={200}
              aria-label={tr('Verlauf durchsuchen')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
            />
          </div>
          <button
            className={
              'secondary history-filter ' + (showFilters || filter !== 'all' || hours ? 'chosen' : '')
            }
            aria-expanded={showFilters}
            onClick={() => setShowFilters(!showFilters)}
          >
            <SlidersHorizontal />
            Filter
          </button>
          <select
            aria-label={tr('Ereignisart')}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as HistoryFilter)
              setPage(1)
            }}
          >
            {Object.entries(historyFilters).map(([value, name]) => (
              <option key={value} value={value}>
                {tr(name)}
              </option>
            ))}
          </select>
          <select
            aria-label={tr('Zeitraum')}
            value={hours}
            onChange={(e) => {
              setHours(Number(e.target.value))
              setPage(1)
            }}
          >
            <option value={0}>{tr('Gesamter Zeitraum')}</option>
            <option value={1}>{tr('Letzte Stunde')}</option>
            <option value={24}>{tr('Letzte 24 Stunden')}</option>
            <option value={168}>{tr('Letzte 7 Tage')}</option>
            <option value={720}>{tr('Letzte 30 Tage')}</option>
          </select>
        </div>
        {result && (
          <div className="history-navigation">
            <span aria-live="polite">
              {result.matches.toLocaleString(locale)}{' '}
              {language === 'en' && result.matches === 1 ? 'match' : tr('Treffer')}
            </span>
            {(query || filter !== 'all' || hours > 0) && (
              <button className="textbtn" onClick={reset}>
                <RotateCcw /> {tr('Filter zurücksetzen')}
              </button>
            )}
            {result.pages > 1 && (
              <div className="acts">
                <button
                  className="icon"
                  aria-label={tr('Vorherige Seite')}
                  disabled={result.page === 1}
                  onClick={() => setPage(result.page - 1)}
                >
                  <ChevronLeft />
                </button>
                <span>
                  {tr('Seite')} {result.page} {tr('von')} {result.pages}
                </span>
                <button
                  className="icon"
                  aria-label={tr('Nächste Seite')}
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
            {msg(error)}
          </p>
        )}
        {!error &&
          events.map((e) => (
            <div className="listrow event" key={e.id}>
              <EventContent event={e} />
              <time dateTime={new Date(e.time).toISOString()}>
                {new Date(e.time).toLocaleString(locale)}
              </time>
            </div>
          ))}
        {!error && result && !events.length && (
          <p className="placeholder">
            {result.total
              ? tr('Keine passenden Einträge. Ändere die Filter oder die Suche.')
              : tr('Noch keine Einträge.')}
          </p>
        )}
      </section>
    </>
  )
}
