import { useEffect, useMemo, useRef, useState } from 'react'
import type { Datafeed, SymbolSearchResult } from '../../../src/types'
import { extractBaseTicker, VENUES, type Venue, type WatchlistItem } from './superchartsConfig'

interface SymbolSearchModalProps {
  open: boolean
  mode: 'switch' | 'add-watchlist'
  feed: Datafeed | null
  liveVenues: string[]
  watchlistIds: Set<string>
  onClose: () => void
  onSelectSymbol: (qualifiedName: string) => void
  onToggleWatchlist: (item: WatchlistItem) => void
}

export function SymbolSearchModal ({
  open,
  mode,
  feed,
  liveVenues,
  watchlistIds,
  onClose,
  onSelectSymbol,
  onToggleWatchlist
}: SymbolSearchModalProps) {
  const [query, setQuery] = useState('')
  const [exchangeFilter, setExchangeFilter] = useState<string>('ALL')
  const [results, setResults] = useState<SymbolSearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActiveIndex(0)
    const t = setTimeout(() => inputRef.current?.focus(), 20)
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open || !feed?.searchSymbols) return
    let cancelled = false
    setLoading(true)
    const timer = setTimeout(() => {
      const filters = exchangeFilter !== 'ALL' ? { exchange: exchangeFilter } : undefined
      void feed.searchSymbols!(query.trim(), filters)
        .then(items => {
          if (cancelled) return
          setResults(items.slice(0, 60))
          setActiveIndex(0)
        })
        .catch(() => {
          if (!cancelled) setResults([])
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 90)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [open, query, exchangeFilter, feed])

  const venueMap = useMemo(() => new Map(VENUES.map(v => [v.key, v])), [])

  if (!open) return null

  const toWatchlistItem = (item: SymbolSearchResult): WatchlistItem => {
    const ex = (item.exchange?.toUpperCase() ?? 'HYPERLIQUID') as Venue['key']
    return {
      id: `${ex}:${item.ticker}`,
      exchange: ex,
      ticker: item.ticker,
      base: extractBaseTicker(item.shortName ?? item.ticker),
      name: item.name ?? item.shortName ?? item.ticker
    }
  }

  const commit = (item: SymbolSearchResult) => {
    const ex = item.exchange?.toUpperCase() ?? 'HYPERLIQUID'
    const qualified = `${ex}:${item.ticker}`
    if (mode === 'add-watchlist') {
      onToggleWatchlist(toWatchlistItem(item))
    } else {
      onSelectSymbol(qualified)
      onClose()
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
          if (e.key === 'Escape') { e.preventDefault(); onClose() }
          else if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActiveIndex(i => Math.min(results.length - 1, i + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActiveIndex(i => Math.max(0, i - 1))
          } else if (e.key === 'Enter' && results[activeIndex]) {
            e.preventDefault()
            commit(results[activeIndex])
          }
        }}
      >
        <div className="sc-modal-head">
          <span className="sc-modal-title">
            {mode === 'add-watchlist' ? 'Add Symbol to Watchlist' : 'Symbol Search'}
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
            placeholder="Search symbol or pair (e.g. BTC, ETH, SOL, HYPE)…"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          {query && (
            <button type="button" className="sc-search-clear" onClick={() => setQuery('')} aria-label="Clear">✕</button>
          )}
        </div>

        <div className="sc-search-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={exchangeFilter === 'ALL'}
            className={`sc-tab${exchangeFilter === 'ALL' ? ' active' : ''}`}
            onClick={() => setExchangeFilter('ALL')}
          >
            All Exchanges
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
                onClick={() => setExchangeFilter(v.key)}
              >
                {v.label}
              </button>
            )
          })}
        </div>

        <div className="sc-search-list" role="listbox">
          {loading && results.length === 0 && (
            <div className="sc-search-empty">Searching venues…</div>
          )}
          {!loading && results.length === 0 && (
            <div className="sc-search-empty">No symbols matched “{query}”.</div>
          )}
          {results.map((item, idx) => {
            const ex = (item.exchange?.toUpperCase() ?? 'HYPERLIQUID') as Venue['key']
            const venue = venueMap.get(ex)
            const id = `${ex}:${item.ticker}`
            const inWatchlist = watchlistIds.has(id)
            return (
              <div
                key={id}
                role="option"
                aria-selected={idx === activeIndex}
                className={`sc-search-row${idx === activeIndex ? ' active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => commit(item)}
              >
                <div className="sc-search-row-main">
                  <span className="sc-search-ticker">{item.shortName ?? item.ticker}</span>
                  <span className="sc-search-desc">{item.name ?? item.ticker}</span>
                </div>
                <div className="sc-search-row-meta">
                  <span className="sc-venue-pill">{venue?.shortLabel ?? ex}</span>
                  <span className="sc-market-pill">{(item.market ?? venue?.badge ?? 'CRYPTO').toUpperCase()}</span>
                  <button
                    type="button"
                    className={`sc-star-btn${inWatchlist ? ' active' : ''}`}
                    title={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                    onClick={e => {
                      e.stopPropagation()
                      onToggleWatchlist(toWatchlistItem(item))
                    }}
                  >
                    {inWatchlist ? '★' : '☆'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        <div className="sc-modal-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
          <span><kbd>Enter</kbd> {mode === 'add-watchlist' ? 'Toggle watchlist' : 'Open chart'}</span>
          <span><kbd>Esc</kbd> Close</span>
        </div>
      </div>
    </div>
  )
}
