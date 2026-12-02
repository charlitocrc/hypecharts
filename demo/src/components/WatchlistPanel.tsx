import { useEffect, useMemo, useRef, useState } from 'react'
import { formatPrice, VENUES, type WatchlistItem } from './superchartsConfig'
import type { TickerQuote } from './useWatchlistPrices'

type SortField = 'symbol' | 'price' | 'change'
type SortDir = 'asc' | 'desc'

interface WatchlistPanelProps {
  items: WatchlistItem[]
  quotes: Record<string, TickerQuote>
  activeSymbolId: string
  liveVenues: string[]
  onSelect: (item: WatchlistItem) => void
  onRemove: (id: string) => void
  onReorder: (fromId: string, toId: string) => void
  onReset: () => void
  onOpenAdd: (initialQuery?: string) => void
  onClose: () => void
}

const SHORT_TAB_LABEL: Record<string, string> = {
  HYPERLIQUID: 'HL',
  BINANCE: 'Spot',
  BINANCE_FUTURES: 'Fut'
}

export function WatchlistPanel ({
  items,
  quotes,
  activeSymbolId,
  liveVenues,
  onSelect,
  onRemove,
  onReorder,
  onReset,
  onOpenAdd,
  onClose
}: WatchlistPanelProps) {
  const [filterExchange, setFilterExchange] = useState<string>('ALL')
  const [quickFilter, setQuickFilter] = useState('')
  const [sort, setSort] = useState<{ field: SortField, dir: SortDir } | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const filterRef = useRef<HTMLInputElement | null>(null)

  const venueMap = useMemo(() => new Map(VENUES.map(v => [v.key, v])), [])

  const venueCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: items.length }
    for (const item of items) counts[item.exchange] = (counts[item.exchange] ?? 0) + 1
    return counts
  }, [items])

  const filtered = useMemo(() => {
    const q = quickFilter.trim().toUpperCase()
    const list = items.filter(item => {
      if (filterExchange !== 'ALL' && item.exchange !== filterExchange) return false
      if (q && !item.ticker.toUpperCase().includes(q) && !item.base.includes(q) && !item.name.toUpperCase().includes(q)) {
        return false
      }
      return true
    })
    if (!sort) return list
    const mult = sort.dir === 'asc' ? 1 : -1
    return list.slice().sort((a, b) => {
      if (sort.field === 'symbol') return a.base.localeCompare(b.base) * mult || a.exchange.localeCompare(b.exchange) * mult
      const qa = quotes[a.id], qb = quotes[b.id]
      const va = sort.field === 'price' ? qa?.price : qa?.changePct
      const vb = sort.field === 'price' ? qb?.price : qb?.changePct
      if (va === undefined && vb === undefined) return 0
      if (va === undefined) return 1
      if (vb === undefined) return -1
      return (va - vb) * mult
    })
  }, [items, filterExchange, quickFilter, sort, quotes])

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>('.sc-wl-row.active')
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [activeSymbolId])

  const toggleSort = (field: SortField) => {
    setSort(cur => {
      if (!cur || cur.field !== field) return { field, dir: field === 'symbol' ? 'asc' : 'desc' }
      const nextDir: SortDir = cur.dir === 'desc' ? 'asc' : 'desc'
      if ((field === 'symbol' && cur.dir === 'desc') || (field !== 'symbol' && cur.dir === 'asc')) return null
      return { field, dir: nextDir }
    })
  }

  const sortIndicator = (field: SortField) =>
    sort?.field === field ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''

  const canDrag = !sort && !quickFilter.trim() && filterExchange === 'ALL'

  const focusRow = (index: number) => {
    const rows = listRef.current?.querySelectorAll<HTMLElement>('.sc-wl-row')
    if (!rows?.length) return
    const target = rows[Math.max(0, Math.min(rows.length - 1, index))]
    target?.focus()
  }

  return (
    <aside className="sc-watchlist" aria-label="Watchlist">
      <div className="sc-wl-head">
        <span className="sc-wl-title">Watchlist <span className="sc-wl-count">{items.length}</span></span>
        <div className="sc-wl-actions">
          <button type="button" className="sc-wl-icon-btn" onClick={() => onOpenAdd(quickFilter.trim() || undefined)} title="Add symbol to watchlist">+</button>
          <button type="button" className="sc-wl-icon-btn" onClick={onReset} title="Reset default watchlist">↺</button>
          <button type="button" className="sc-wl-icon-btn" onClick={onClose} title="Hide watchlist (W)">✕</button>
        </div>
      </div>

      <div className="sc-wl-filter">
        <div className="sc-wl-input-wrap">
          <input
            ref={filterRef}
            type="text"
            className="sc-wl-input"
            placeholder="Filter watchlist… (↵ to open)"
            aria-label="Filter watchlist"
            value={quickFilter}
            onChange={e => setQuickFilter(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape' && quickFilter) {
                e.stopPropagation()
                setQuickFilter('')
              } else if (e.key === 'ArrowDown' && filtered.length > 0) {
                e.preventDefault()
                focusRow(0)
              } else if (e.key === 'Enter') {
                e.preventDefault()
                const firstReachable = filtered.find(i => liveVenues.length === 0 || liveVenues.includes(i.exchange))
                if (firstReachable) onSelect(firstReachable)
                else if (quickFilter.trim()) onOpenAdd(quickFilter.trim())
              }
            }}
          />
          {quickFilter && (
            <button
              type="button"
              className="sc-wl-clear"
              aria-label="Clear filter"
              onClick={() => { setQuickFilter(''); filterRef.current?.focus() }}
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="sc-wl-tabs" role="tablist" aria-label="Filter watchlist by exchange">
        <button
          type="button"
          role="tab"
          aria-selected={filterExchange === 'ALL'}
          className={`sc-wl-tab${filterExchange === 'ALL' ? ' active' : ''}`}
          onClick={() => setFilterExchange('ALL')}
        >
          All <span className="sc-wl-tab-n">{venueCounts.ALL ?? 0}</span>
        </button>
        {VENUES.map(v => (
          <button
            key={v.key}
            type="button"
            role="tab"
            aria-selected={filterExchange === v.key}
            className={`sc-wl-tab${filterExchange === v.key ? ' active' : ''}`}
            title={v.label}
            onClick={() => setFilterExchange(v.key)}
          >
            {SHORT_TAB_LABEL[v.key] ?? v.shortLabel} <span className="sc-wl-tab-n">{venueCounts[v.key] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="sc-wl-cols">
        <button
          type="button"
          className={`sc-wl-col-btn${sort?.field === 'symbol' ? ' sorted' : ''}`}
          onClick={() => toggleSort('symbol')}
          title="Sort by symbol"
        >
          Symbol{sortIndicator('symbol')}
        </button>
        <button
          type="button"
          className={`sc-wl-col-btn right${sort?.field === 'price' ? ' sorted' : ''}`}
          onClick={() => toggleSort('price')}
          title="Sort by last price"
        >
          Last{sortIndicator('price')}
        </button>
        <button
          type="button"
          className={`sc-wl-col-btn right${sort?.field === 'change' ? ' sorted' : ''}`}
          onClick={() => toggleSort('change')}
          title="Sort by 24h % change"
        >
          Chg %{sortIndicator('change')}
        </button>
      </div>

      <div className="sc-wl-list" role="list" ref={listRef}>
        {filtered.length === 0 && (
          <div className="sc-wl-empty">
            <span>{quickFilter.trim() ? `No “${quickFilter.trim()}” in watchlist.` : 'Watchlist is empty.'}</span>
            <button type="button" className="sc-wl-add-link" onClick={() => onOpenAdd(quickFilter.trim() || undefined)}>
              {quickFilter.trim() ? `+ Search “${quickFilter.trim()}” across venues` : '+ Add symbol'}
            </button>
            {items.length === 0 && (
              <button type="button" className="sc-wl-reset-link" onClick={onReset}>Restore defaults</button>
            )}
          </div>
        )}
        {filtered.map((item, idx) => {
          const quote = quotes[item.id]
          const isActive = activeSymbolId.toUpperCase() === item.id.toUpperCase()
          const reachable = liveVenues.length === 0 || liveVenues.includes(item.exchange)
          const venue = venueMap.get(item.exchange)
          const up = quote ? quote.changePct >= 0 : true
          return (
            <div
              key={item.id}
              role="listitem"
              tabIndex={0}
              draggable={canDrag}
              onDragStart={() => setDragId(item.id)}
              onDragOver={e => { if (canDrag && dragId && dragId !== item.id) { e.preventDefault(); setDragOverId(item.id) } }}
              onDragLeave={() => { if (dragOverId === item.id) setDragOverId(null) }}
              onDrop={e => {
                e.preventDefault()
                if (canDrag && dragId && dragId !== item.id) onReorder(dragId, item.id)
                setDragId(null); setDragOverId(null)
              }}
              onDragEnd={() => { setDragId(null); setDragOverId(null) }}
              className={`sc-wl-row${isActive ? ' active' : ''}${!reachable ? ' dim' : ''}${dragOverId === item.id ? ' drag-over' : ''}`}
              onClick={() => reachable && onSelect(item)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (reachable) onSelect(item) }
                else if (e.key === 'ArrowDown') { e.preventDefault(); focusRow(idx + 1) }
                else if (e.key === 'ArrowUp') { e.preventDefault(); if (idx === 0) filterRef.current?.focus(); else focusRow(idx - 1) }
                else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onRemove(item.id) }
              }}
              title={`${item.name} (${venue?.label ?? item.exchange})${canDrag ? ' · Drag to reorder' : ''}`}
            >
              <div className="sc-wl-sym">
                <span className="sc-wl-base">{item.base}</span>
                <span className="sc-wl-venue">{SHORT_TAB_LABEL[item.exchange] ?? venue?.shortLabel ?? item.exchange} · {venue?.badge ?? 'CRYPTO'}</span>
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
