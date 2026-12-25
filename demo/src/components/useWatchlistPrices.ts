import { useEffect, useState } from 'react'
import type { WatchlistItem } from './superchartsConfig'

export interface TickerQuote {
  price: number
  changePct: number
}

/**
 * Lightweight live ticker poller for the Supercharts watchlist.
 * Fetches 24h price + % change across Hyperliquid, Binance Spot, and Binance Futures
 * every 10s while the tab is visible; fails silently when offline or geo-blocked.
 */
export function useWatchlistPrices (items: WatchlistItem[], liveVenues: string[]): Record<string, TickerQuote> {
  const [quotes, setQuotes] = useState<Record<string, TickerQuote>>({})
  const polledVenuesKey = liveVenues
    .filter(v => v === 'HYPERLIQUID' || v === 'BINANCE' || v === 'BINANCE_FUTURES')
    .sort()
    .join(',')
  const hasHlSpot = items.some(i => i.exchange === 'HYPERLIQUID' && (i.ticker.includes('/') || i.ticker.startsWith('@')))

  useEffect(() => {
    if (!polledVenuesKey) return
    const activeVenues = new Set(polledVenuesKey.split(','))
    let cancelled = false

    const poll = async () => {
      if (document.hidden || cancelled) return
      const next: Record<string, TickerQuote> = {}
      const tasks: Array<Promise<void>> = []

      if (activeVenues.has('HYPERLIQUID')) {
        tasks.push(
          fetch('https://api.hyperliquid.xyz/info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'metaAndAssetCtxs' })
          })
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
              if (!Array.isArray(data) || data.length < 2) return
              const universe = (data[0]?.universe ?? []) as Array<{ name: string }>
              const ctxs = (data[1] ?? []) as Array<{ markPx?: string, midPx?: string, prevDayPx?: string }>
              for (let i = 0; i < universe.length && i < ctxs.length; i++) {
                const name = universe[i]?.name
                const ctx = ctxs[i]
                const price = Number(ctx?.midPx ?? ctx?.markPx)
                const prev = Number(ctx?.prevDayPx)
                if (name && Number.isFinite(price)) {
                  const changePct = Number.isFinite(prev) && prev > 0 ? ((price - prev) / prev) * 100 : 0
                  next[`HYPERLIQUID:${name}`] = { price, changePct }
                }
              }
            })
            .catch(() => {})
        )
        if (hasHlSpot) {
          tasks.push(
            fetch('https://api.hyperliquid.xyz/info', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ type: 'spotMetaAndAssetCtxs' })
            })
              .then(r => (r.ok ? r.json() : null))
              .then(data => {
                if (!Array.isArray(data) || data.length < 2) return
                const ctxs = (data[1] ?? []) as Array<{ coin?: string, markPx?: string, midPx?: string, prevDayPx?: string }>
                for (const ctx of ctxs) {
                  const coin = ctx?.coin
                  const price = Number(ctx?.midPx ?? ctx?.markPx)
                  const prev = Number(ctx?.prevDayPx)
                  if (coin && Number.isFinite(price)) {
                    const changePct = Number.isFinite(prev) && prev > 0 ? ((price - prev) / prev) * 100 : 0
                    next[`HYPERLIQUID:${coin}`] = { price, changePct }
                  }
                }
              })
              .catch(() => {})
          )
        }
      }

      if (activeVenues.has('BINANCE')) {
        const spotSymbols = [...new Set(items.filter(i => i.exchange === 'BINANCE').map(i => i.ticker))]
        if (spotSymbols.length > 0) {
          const query = encodeURIComponent(JSON.stringify(spotSymbols))
          tasks.push(
            fetch(`https://api.binance.com/api/v3/ticker/24hr?symbols=${query}`)
              .then(r => (r.ok ? r.json() : null))
              .then(rows => {
                if (!Array.isArray(rows)) return
                for (const row of rows) {
                  const price = Number(row?.lastPrice)
                  const changePct = Number(row?.priceChangePercent)
                  if (row?.symbol && Number.isFinite(price)) {
                    next[`BINANCE:${row.symbol}`] = {
                      price,
                      changePct: Number.isFinite(changePct) ? changePct : 0
                    }
                  }
                }
              })
              .catch(() => {})
          )
        }
      }

      if (activeVenues.has('BINANCE_FUTURES')) {
        const futSet = new Set(items.filter(i => i.exchange === 'BINANCE_FUTURES').map(i => i.ticker))
        if (futSet.size > 0) {
          tasks.push(
            fetch('https://fapi.binance.com/fapi/v1/ticker/24hr')
              .then(r => (r.ok ? r.json() : null))
              .then(rows => {
                if (!Array.isArray(rows)) return
                for (const row of rows) {
                  if (!futSet.has(row?.symbol)) continue
                  const price = Number(row?.lastPrice)
                  const changePct = Number(row?.priceChangePercent)
                  if (Number.isFinite(price)) {
                    next[`BINANCE_FUTURES:${row.symbol}`] = {
                      price,
                      changePct: Number.isFinite(changePct) ? changePct : 0
                    }
                  }
                }
              })
              .catch(() => {})
          )
        }
      }

      await Promise.all(tasks)
      if (!cancelled && Object.keys(next).length > 0) {
        setQuotes(prev => ({ ...prev, ...next }))
      }
    }

    void poll()
    const timer = setInterval(() => { void poll() }, 10_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [items, polledVenuesKey, hasHlSpot])

  return quotes
}
