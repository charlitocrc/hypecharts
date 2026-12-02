import { useMemo, useState } from 'react'
import { formatPrice, VENUES, type WatchlistItem } from './superchartsConfig'
import type { TickerQuote } from './useWatchlistPrices'

interface WatchlistPanelProps {
  items: WatchlistItem[]
  quotes: Record<string, TickerQuote>
  activeSymbolId: string
  liveVenues: string[]
  onSelect: (item: WatchlistItem) => void
  onRemove: (id: string) => void
  onOpenAdd: () => void
  onClose: () => void
}

export function WatchlistPanel ({
  items,
  quotes,
  activeSymbolId,
  liveVenues,
  onSelect,
  onRemove,
  onOpenAdd,
  onClose
}: WatchlistPanelProps) {
  const [filterExchange, setFilterExchange] = useState<string>('ALL')
  const [quickFilter, setQuickFilter] = useState('')

  const venueMap = useMemo(() => new Map(VENUES.map(v => [v.key, v])), [])

  const filtered = useMemo(() => {
    const q = quickFilter.trim().toUpperCase()
    return items.filter(item => {
      if (filterExchange !== 'ALL' && item.exchange !== filterExchange) return false
      if (q && !item.ticker.toUpperCase().includes(q) && !item.base.includes(q) && !item.name.toUpperCase().includes(q)) {
        return false
      }
      return true
    })
  }, [items, filterExchange, quickFilter])

  return (
    <aside className="sc-watchlist" aria-label="Watchlist">
      <div className="sc-wl-head">
        <span className="sc-wl-title">Watchlist</span>
        <div className="sc-wl-actions">
          <button type="button" className="sc-wl-icon-btn" onClick={onOpenAdd} title="Add symbol to watchlist">+</button>
          <button type="button" className="sc-wl-icon-btn" onClick={onClose} title="Hide watchlist (W)">✕</button>
        </div>
      </div>

      <div className="sc-wl-filter">
        <input
          type="text"
          className="sc-wl-input"
          placeholder="Filter watchlist…"
          value={quickFilter}
          onChange={e => setQuickFilter(e.target.value)}
        />
      </div>

      <div className="sc-wl-tabs" role="tablist">
        <button
          type="button"
          className={`sc-wl-tab${filterExchange === 'ALL' ? ' active' : ''}`}
          onClick={() => setFilterExchange('ALL')}
        >
          All
        </button>
        {VENUES.map(v => (
          <button
            key={v.key}
            type="button"
            className={`sc-wl-tab${filterExchange === v.key ? ' active' : ''}`}
            onClick={() => setFilterExchange(v.key)}
          >
            {v.shortLabel}
          </button>
        ))}
      </div>

      <div className="sc-wl-cols" aria-hidden="true">
        <span>Symbol</span>
        <span>Last</span>
        <span>Chg %</span>
      </div>

      <div className="sc-wl-list" role="list">
        {filtered.length === 0 && (
          <div className="sc-wl-empty">
            No matching symbols.
            <button type="button" className="sc-wl-add-link" onClick={onOpenAdd}>+ Add symbol</button>
          </div>
        )}
        {filtered.map(item => {
          const quote = quotes[item.id]
          const isActive = activeSymbolId.toUpperCase() === item.id.toUpperCase()
          const reachable = liveVenues.length === 0 || liveVenues.includes(item.exchange)
          const venue = venueMap.get(item.exchange)
          const up = quote ? quote.changePct >= 0 : true
          return (
            <div
              key={item.id}
              role="listitem"
              className={`sc-wl-row${isActive ? ' active' : ''}${!reachable ? ' dim' : ''}`}
              onClick={() => reachable && onSelect(item)}
              title={`${item.name} (${venue?.label ?? item.exchange})`}
            >
              <div className="sc-wl-sym">
                <span className="sc-wl-base">{item.base}</span>
                <span className="sc-wl-venue">{venue?.shortLabel ?? item.exchange}</span>
              </div>
              <span className="sc-wl-price">{quote ? formatPrice(quote.price) : '—'}</span>
              <div className="sc-wl-chg-wrap">
                <span className={`sc-wl-chg ${quote ? (up ? 'up' : 'down') : ''}`}>
                  {quote ? `${up ? '+' : ''}${quote.changePct.toFixed(2)}%` : '—'}
                </span>
                <button
                  type="button"
                  className="sc-wl-remove"
                  title="Remove from watchlist"
                  aria-label={`Remove ${item.id}`}
                  onClick={e => {
                    e.stopPropagation()
                    onRemove(item.id)
                  }}
                >
                  ×
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </aside>
  )
}
