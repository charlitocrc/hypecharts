import { useEffect, useMemo, useRef, useState } from 'react'
import type { Datafeed, SymbolSearchFilters, SymbolSearchResult } from '../../../src/types'
import { extractBaseTicker, formatPrice, VENUES, type Venue, type WatchlistItem } from './superchartsConfig'
import type { TickerQuote } from './useWatchlistPrices'

type MarketCategory = 'ALL' | 'perp' | 'spot' | 'hip3' | 'outcome'

const MARKET_CATEGORIES: Array<{ key: MarketCategory, label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'perp', label: 'Perps' },
  { key: 'spot', label: 'Spot' },
  { key: 'hip3', label: 'HIP-3' },
  { key: 'outcome', label: 'Outcomes' }
]

const SUBCATEGORY_HEADING: Record<MarketCategory, string> = {
  ALL: '',
  perp: '',
  spot: 'Quote',
  hip3: 'DEX',
  outcome: 'Category'
}

interface SymbolSearchModalProps {
  open: boolean
  mode: 'switch' | 'add-watchlist'
  initialQuery?: string
  feed: Datafeed | null
  liveVenues: string[]
  watchlistIds: Set<string>
  recents: WatchlistItem[]
  quotes: Record<string, TickerQuote>
  onClose: () => void
  onSelectSymbol: (qualifiedName: string, item?: WatchlistItem) => void
  onToggleWatchlist: (item: WatchlistItem) => void
}

function formatCompactVol (v?: number): string {
  if (!v || !Number.isFinite(v) || v <= 0) return ''
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`
  return `$${v.toFixed(0)}`
}

function highlightMatch (text: string, q: string) {
  const needle = q.trim()
  if (!needle) return text
  const idx = text.toLowerCase().indexOf(needle.toLowerCase())
  if (idx < 0) return text
  return (
    <>
      {text.slice(0, idx)}
      <mark className="sc-hl">{text.slice(idx, idx + needle.length)}</mark>
      {text.slice(idx + needle.length)}
    </>
  )
}

export function SymbolSearchModal ({
  open,
  mode,
  initialQuery = '',
  feed,
  liveVenues,
  watchlistIds,
  recents,
  quotes,
  onClose,
  onSelectSymbol,
  onToggleWatchlist
}: SymbolSearchModalProps) {
  const [query, setQuery] = useState('')
  const [exchangeFilter, setExchangeFilter] = useState<string>('ALL')
  const [marketFilter, setMarketFilter] = useState<MarketCategory>('ALL')
  const [subFilter, setSubFilter] = useState<string>('ALL')
  const [results, setResults] = useState<SymbolSearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    setQuery(initialQuery)
    setExchangeFilter('ALL')
    setMarketFilter('ALL')
    setSubFilter('ALL')
    setActiveIndex(0)
    const t = setTimeout(() => {
      inputRef.current?.focus()
      if (initialQuery) inputRef.current?.select()
    }, 20)
    return () => clearTimeout(t)
  }, [open, initialQuery])

  useEffect(() => {
    if (!open || !feed?.searchSymbols) return
    let cancelled = false
    setLoading(true)
    const timer = setTimeout(() => {
      const filters: SymbolSearchFilters = {
        ...(exchangeFilter !== 'ALL' ? { exchange: exchangeFilter } : {}),
        ...(marketFilter !== 'ALL' ? { market: marketFilter, type: marketFilter } : {}),
        limit: 250
      }
      void feed.searchSymbols!(query.trim(), filters)
        .then(items => {
          if (cancelled) return
          setResults(items)
          setActiveIndex(0)
        })
        .catch(() => {
          if (!cancelled) setResults([])
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, query ? 70 : 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [open, query, exchangeFilter, marketFilter, feed])

  const venueMap = useMemo(() => new Map(VENUES.map(v => [v.key, v])), [])

  const availableMarkets = useMemo<Array<'perp' | 'spot' | 'hip3' | 'outcome'>>(() => {
    if (exchangeFilter !== 'ALL') {
      return venueMap.get(exchangeFilter as Venue['key'])?.markets ?? []
    }
    const set = new Set<'perp' | 'spot' | 'hip3' | 'outcome'>()
    for (const v of VENUES) {
      if (liveVenues.length === 0 || liveVenues.includes(v.key)) {
        for (const m of v.markets) set.add(m)
      }
    }
    return MARKET_CATEGORIES.filter(c => c.key !== 'ALL' && set.has(c.key)).map(c => c.key as 'perp' | 'spot' | 'hip3' | 'outcome')
  }, [exchangeFilter, liveVenues, venueMap])

  const effectiveMarket: MarketCategory = marketFilter !== 'ALL'
    ? marketFilter
    : (availableMarkets.length === 1 ? availableMarkets[0] : 'ALL')

  const subcategories = useMemo(() => {
    if (effectiveMarket === 'ALL' || effectiveMarket === 'perp') return []
    const stats = new Map<string, { count: number, vol: number }>()
    for (const item of results) {
      if (!item.subcategory) continue
      const cur = stats.get(item.subcategory) ?? { count: 0, vol: 0 }
      cur.count++
      cur.vol += item.volume24h ?? 0
      stats.set(item.subcategory, cur)
    }
    if (stats.size <= 1) return []
    return [...stats.entries()]
      .sort((a, b) => b[1].vol - a[1].vol || b[1].count - a[1].count)
      .slice(0, 12)
      .map(([name, s]) => [name, s.count] as [string, number])
  }, [results, effectiveMarket])

  const displayResults = useMemo(() => {
    const filtered = subFilter === 'ALL'
      ? results
      : results.filter(item => item.subcategory === subFilter)
    return filtered.slice(0, 100)
  }, [results, subFilter])

  const showRecents = !query.trim() && exchangeFilter === 'ALL' && marketFilter === 'ALL' && subFilter === 'ALL' && recents.length > 0

  const flatRows = useMemo(() => {
    const rows: Array<{ section?: string, item: SymbolSearchResult, id: string }> = []
    const seen = new Set<string>()
    if (showRecents) {
      recents.forEach((r, idx) => {
        if (liveVenues.length > 0 && !liveVenues.includes(r.exchange)) return
        seen.add(r.id)
        rows.push({
          section: idx === 0 ? 'Recent' : undefined,
          id: r.id,
          item: {
            exchange: r.exchange,
            ticker: r.ticker,
            symbol: r.ticker.includes(':') || r.ticker.startsWith('#') || r.ticker.includes('/')
              ? r.base
              : r.name.includes(' / ') ? r.name.replace(/\s*\/\s*/g, '/')
                : (venueMap.get(r.exchange)?.formatPair(r.base) ?? r.ticker),
            description: r.name,
            market: venueMap.get(r.exchange)?.badge.toLowerCase()
          }
        })
      })
    }
    let firstMain = true
    for (const item of displayResults) {
      const ex = (item.exchange?.toUpperCase() ?? 'HYPERLIQUID') as Venue['key']
      const id = `${ex}:${item.ticker}`
      if (seen.has(id)) continue
      seen.add(id)
      rows.push({
        section: showRecents && firstMain ? 'All Markets' : undefined,
        id,
        item
      })
      firstMain = false
    }
    return rows
  }, [showRecents, recents, liveVenues, displayResults, venueMap])

  useEffect(() => {
    setActiveIndex(i => Math.min(Math.max(0, flatRows.length - 1), i))
  }, [flatRows.length])

  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLElement>(`#sc-search-opt-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  if (!open) return null

  const availableExchangeTabs = ['ALL', ...VENUES.filter(v => liveVenues.length === 0 || liveVenues.includes(v.key)).map(v => v.key)]

  const toWatchlistItem = (item: SymbolSearchResult): WatchlistItem => {
    const ex = (item.exchange?.toUpperCase() ?? 'HYPERLIQUID') as Venue['key']
    const display = item.symbol ?? item.ticker
    return {
      id: `${ex}:${item.ticker}`,
      exchange: ex,
      ticker: item.ticker,
      base: item.market === 'outcome' || item.market === 'hip3' ? display : extractBaseTicker(display),
      name: item.description ?? display
    }
  }

  const commit = (item: SymbolSearchResult) => {
    const wl = toWatchlistItem(item)
    if (mode === 'add-watchlist') {
      onToggleWatchlist(wl)
    } else {
      onSelectSymbol(wl.id, wl)
      onClose()
    }
  }

  const moveIndex = (delta: number) => {
    const n = flatRows.length
    if (!n) return
    setActiveIndex(i => ((i + delta) % n + n) % n)
  }

  const selectExchange = (next: string) => {
    setExchangeFilter(next)
    setSubFilter('ALL')
    if (next !== 'ALL') {
      const supported = venueMap.get(next as Venue['key'])?.markets ?? []
      if (supported.length <= 1 || (marketFilter !== 'ALL' && !supported.includes(marketFilter))) {
        setMarketFilter('ALL')
      }
    }
  }

  const selectMarket = (m: MarketCategory) => {
    setMarketFilter(m)
    setSubFilter('ALL')
    if ((m === 'hip3' || m === 'outcome') && exchangeFilter !== 'ALL' && exchangeFilter !== 'HYPERLIQUID') {
      setExchangeFilter('HYPERLIQUID')
    }
  }

  return (
    <div className="sc-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div
        className="sc-modal"
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'add-watchlist' ? 'Add symbol to watchlist' : 'Symbol Search'}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.preventDefault()
            if (query) { setQuery(''); inputRef.current?.focus() }
            else onClose()
          } else if (e.key === 'ArrowDown') {
            e.preventDefault(); moveIndex(1)
          } else if (e.key === 'ArrowUp') {
            e.preventDefault(); moveIndex(-1)
          } else if (e.key === 'Home' && flatRows.length > 0) {
            e.preventDefault(); setActiveIndex(0)
          } else if (e.key === 'End' && flatRows.length > 0) {
            e.preventDefault(); setActiveIndex(flatRows.length - 1)
          } else if (e.key === 'Tab' && availableExchangeTabs.length > 1) {
            e.preventDefault()
            const cur = availableExchangeTabs.indexOf(exchangeFilter)
            const next = availableExchangeTabs[(cur + (e.shiftKey ? -1 : 1) + availableExchangeTabs.length) % availableExchangeTabs.length]
            selectExchange(next)
          } else if (e.key === 'Enter' && flatRows[activeIndex]) {
            e.preventDefault()
            commit(flatRows[activeIndex].item)
          }
        }}
      >
        <div className="sc-modal-head">
          <span className="sc-modal-title">
            {mode === 'add-watchlist' ? 'Add Symbol to Watchlist' : 'Symbol Search'}
            {!loading && <span className="sc-modal-count">{results.length}</span>}
          </span>
          <button type="button" className="sc-modal-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="sc-search-box">
          <svg className="sc-search-ico" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <line x1="10.6" y1="10.6" x2="14" y2="14" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            className="sc-search-input"
            placeholder="Search perps, spot, HIP-3 (xyz:NVDA), or outcomes…"
            aria-label="Search symbols"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          {loading && <span className="sc-search-spinner" aria-hidden="true">…</span>}
          {query && (
            <button type="button" className="sc-search-clear" onClick={() => { setQuery(''); inputRef.current?.focus() }} aria-label="Clear">✕</button>
          )}
        </div>

        <div className="sc-search-tabs-bar">
          <div className="sc-search-tabs" role="tablist" aria-label="Filter by exchange">
            <button
              type="button"
              role="tab"
              aria-selected={exchangeFilter === 'ALL'}
              className={`sc-tab${exchangeFilter === 'ALL' ? ' active' : ''}`}
              onClick={() => selectExchange('ALL')}
            >
              All
            </button>
            {VENUES.map(v => {
              const isLive = liveVenues.includes(v.key)
              return (
                <button
                  key={v.key}
                  type="button"
                  role="tab"
                  disabled={!isLive && liveVenues.length > 0}
                  aria-selected={exchangeFilter === v.key}
                  className={`sc-tab${exchangeFilter === v.key ? ' active' : ''}`}
                  onClick={() => selectExchange(v.key)}
                >
                  {v.label}
                </button>
              )
            })}
          </div>
          {availableMarkets.length > 1 && (
            <div className="sc-market-filters" role="group" aria-label="Filter by market category">
              {MARKET_CATEGORIES.filter(m => m.key === 'ALL' || availableMarkets.includes(m.key)).map(m => (
                <button
                  key={m.key}
                  type="button"
                  aria-pressed={marketFilter === m.key}
                  className={`sc-mfilter${marketFilter === m.key ? ' active' : ''}`}
                  onClick={() => selectMarket(m.key)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {subcategories.length > 0 && (
          <div className="sc-subfilter-bar" role="group" aria-label={`Filter by ${SUBCATEGORY_HEADING[effectiveMarket] || 'subcategory'}`}>
            <span className="sc-subfilter-label">{SUBCATEGORY_HEADING[effectiveMarket]}:</span>
            <button
              type="button"
              aria-pressed={subFilter === 'ALL'}
              className={`sc-subchip${subFilter === 'ALL' ? ' active' : ''}`}
              onClick={() => { setSubFilter('ALL'); setActiveIndex(0) }}
            >
              All
            </button>
            {subcategories.map(([name, count]) => (
              <button
                key={name}
                type="button"
                aria-pressed={subFilter === name}
                className={`sc-subchip${subFilter === name ? ' active' : ''}`}
                onClick={() => { setSubFilter(cur => cur === name ? 'ALL' : name); setActiveIndex(0) }}
              >
                {name} <span className="sc-subchip-n">{count}</span>
              </button>
            ))}
          </div>
        )}

        <div
          className="sc-search-list"
          role="listbox"
          ref={listRef}
          aria-activedescendant={flatRows[activeIndex] ? `sc-search-opt-${activeIndex}` : undefined}
        >
          {loading && flatRows.length === 0 && (
            <div className="sc-search-empty">Searching venues…</div>
          )}
          {!loading && flatRows.length === 0 && (
            <div className="sc-search-empty">
              No symbols matched {query ? `“${query}”` : 'the current filter'}.
              {(exchangeFilter !== 'ALL' || marketFilter !== 'ALL' || subFilter !== 'ALL') && (
                <button
                  type="button"
                  className="sc-search-reset-btn"
                  onClick={() => { setExchangeFilter('ALL'); setMarketFilter('ALL'); setSubFilter('ALL') }}
                >
                  Reset filters
                </button>
              )}
            </div>
          )}
          {flatRows.map(({ section, item, id }, idx) => {
            const ex = (item.exchange?.toUpperCase() ?? 'HYPERLIQUID') as Venue['key']
            const venue = venueMap.get(ex)
            const inWatchlist = watchlistIds.has(id)
            const quote = quotes[id]
            const up = quote ? quote.changePct >= 0 : true
            const marketTag = (item.market ?? venue?.badge ?? 'CRYPTO').toUpperCase()
            return (
              <div key={id}>
                {section && <div className="sc-search-section">{section}</div>}
                <div
                  id={`sc-search-opt-${idx}`}
                  role="option"
                  aria-selected={idx === activeIndex}
                  className={`sc-search-row${idx === activeIndex ? ' active' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => commit(item)}
                >
                  <div className="sc-search-row-main">
                    <span className="sc-search-ticker">{highlightMatch(item.symbol ?? item.ticker, query)}</span>
                    <span className="sc-search-desc">{highlightMatch(item.description ?? item.ticker, query)}</span>
                  </div>
                  <div className="sc-search-row-meta">
                    {quote && (
                      <span className="sc-search-quote">
                        <span className="sc-search-px">{formatPrice(quote.price)}</span>
                        <span className={`sc-search-chg ${up ? 'up' : 'down'}`}>
                          {up ? '+' : ''}{quote.changePct.toFixed(2)}%
                        </span>
                      </span>
                    )}
                    {formatCompactVol(item.volume24h) && (
                      <span className="sc-vol-pill" title="24h volume">{formatCompactVol(item.volume24h)}</span>
                    )}
                    {item.subcategory && (
                      <span className="sc-sub-pill">{item.subcategory}</span>
                    )}
                    <span className={`sc-market-pill m-${(item.market ?? '').toLowerCase()}`}>{marketTag}</span>
                    <span className="sc-venue-pill">{venue?.shortLabel ?? ex}</span>
                    <button
                      type="button"
                      className={`sc-star-btn${inWatchlist ? ' active' : ''}`}
                      title={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                      aria-label={inWatchlist ? `Remove ${id} from watchlist` : `Add ${id} to watchlist`}
                      aria-pressed={inWatchlist}
                      onClick={e => {
                        e.stopPropagation()
                        onToggleWatchlist(toWatchlistItem(item))
                      }}
                    >
                      {inWatchlist ? '★' : '☆'}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className="sc-modal-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
          <span><kbd>Tab</kbd> Exchange</span>
          <span><kbd>↵</kbd> {mode === 'add-watchlist' ? 'Toggle watchlist' : 'Open chart'}</span>
          <span><kbd>Esc</kbd> {query ? 'Clear' : 'Close'}</span>
        </div>
      </div>
    </div>
  )
}
