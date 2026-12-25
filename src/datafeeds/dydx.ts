import type { KLineData } from 'klinecharts'
import { ConnectionEvents } from '../dataRecovery'
import type { Datafeed, DatafeedConfiguration, DatafeedSubscribeCallback, Period, SymbolInfo, SymbolSearchFilters, SymbolSearchResult } from '../types'
import { parseSymbolName } from '../symbolSelect'
import { fetchJson, makePeriods, rankSearch } from './shared'
import { precisionFromStep } from './binance'

const REST_BASE = 'https://indexer.dydx.trade/v4'
const WS_URL = 'wss://indexer.dydx.trade/v4/ws'

export const DYDX_EXCHANGE = 'DYDX'
export const DYDX_INTERVAL_PERIODS: Period[] = makePeriods([
  [1, 'minute', '1m'], [5, 'minute', '5m'], [15, 'minute', '15m'], [30, 'minute', '30m'],
  [1, 'hour', '1h'], [4, 'hour', '4h'], [1, 'day', '1d']
])

export function toDydxResolution (p: Period): string {
  if (p.timespan === 'minute') return `${p.multiplier}MIN`
  if (p.timespan === 'hour') return p.multiplier >= 4 ? '4HOURS' : '1HOUR'
  if (p.timespan === 'day') return '1DAY'
  return '15MIN'
}

export function toDydxMarket (symbol: SymbolInfo): string {
  const raw = symbol.ticker.toUpperCase().replace('/', '-')
  return raw.includes('-') ? raw : `${raw}-USD`
}

export function parseDydxCandle (row: Record<string, unknown>): KLineData | null {
  const timestamp = Date.parse(String(row.startedAt ?? ''))
  if (!Number.isFinite(timestamp)) return null
  return {
    timestamp,
    open: Number(row.open),
    high: Number(row.high),
    low: Number(row.low),
    close: Number(row.close),
    volume: Number(row.baseTokenVolume ?? row.usdVolume ?? 0)
  }
}

export function parseDydxCandles (payload: unknown): KLineData[] {
  const rows = (payload as { candles?: unknown } | null)?.candles
  if (!Array.isArray(rows)) return []
  return rows
    .map(r => parseDydxCandle(r as Record<string, unknown>))
    .filter((k): k is KLineData => k !== null)
    .sort((a, b) => a.timestamp - b.timestamp)
}

export interface DydxMarketMeta {
  ticker: string; base: string; quote: string; pricePrecision: number; volumePrecision: number; minPriceDelta: number; volume24h?: number
}

export function parseDydxMarkets (payload: unknown): DydxMarketMeta[] {
  const markets = (payload as { markets?: Record<string, any> } | null)?.markets
  if (!markets || typeof markets !== 'object') return []
  const out: DydxMarketMeta[] = []
  for (const raw of Object.values(markets)) {
    if (raw?.status !== 'ACTIVE' || typeof raw?.ticker !== 'string') continue
    const parts = raw.ticker.split('-')
    const tick = typeof raw.tickSize === 'string' ? raw.tickSize : '0.1'
    const step = typeof raw.stepSize === 'string' ? raw.stepSize : '0.001'
    const vol = Number(raw.volume24H)
    out.push({
      ticker: raw.ticker,
      base: parts[0] ?? raw.ticker,
      quote: parts[1] ?? 'USD',
      pricePrecision: precisionFromStep(tick),
      volumePrecision: precisionFromStep(step),
      minPriceDelta: Number(tick) || 0.1,
      ...(Number.isFinite(vol) ? { volume24h: vol } : {})
    })
  }
  return out.sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0) || a.ticker.localeCompare(b.ticker))
}

export class DydxDatafeed implements Datafeed {
  private connections = new ConnectionEvents()
  subscribeConnection = this.connections.subscribe
  private sockets = new Map<string, WebSocket>()
  private retries = new Map<string, ReturnType<typeof setTimeout>>()
  private subs = new Map<string, Set<DatafeedSubscribeCallback>>()
  private destroyed = false
  private metadata: Promise<DydxMarketMeta[]> | null = null

  config (): Promise<DatafeedConfiguration> {
    return Promise.resolve({
      exchanges: [{ key: DYDX_EXCHANGE, name: 'dYdX', markets: ['perp'] }],
      symbolTypes: [{ key: 'perp' }],
      intervals: DYDX_INTERVAL_PERIODS,
      searchDelayMs: 250
    })
  }

  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
    if (filters?.exchange !== undefined && filters.exchange.toUpperCase() !== DYDX_EXCHANGE) return Promise.resolve([])
    const mFilter = (filters?.market ?? filters?.type)?.toLowerCase()
    if (mFilter && mFilter !== 'crypto' && mFilter !== 'perp') return Promise.resolve([])
    return this.loadMetadata().then(meta => {
      const q = query.trim().toLowerCase()
      const matched = meta
        .filter(m => !q || m.ticker.toLowerCase().includes(q) || m.base.toLowerCase().includes(q))
        .map(m => ({
          ticker: m.ticker,
          symbol: `${m.base}-PERP`,
          description: `${m.base} / ${m.quote} Perpetual`,
          exchange: DYDX_EXCHANGE,
          market: 'perp',
          type: 'perp',
          subcategory: m.quote,
          volume24h: m.volume24h
        }))
      return rankSearch(matched, q, r => r.ticker, filters?.limit)
    })
  }

  resolveSymbol (name: string): Promise<SymbolInfo> {
    const parsed = parseSymbolName(name)
    if (parsed.exchange !== undefined && parsed.exchange !== DYDX_EXCHANGE) return Promise.reject({ name, code: 'unknown_exchange' })
    const upper = parsed.ticker.toUpperCase().replace('/', '-')
    return this.loadMetadata().then(list => {
      const m = list.find(c => c.ticker === upper || c.base === upper)
      if (!m) return Promise.reject({ name, code: 'unknown_symbol' })
      return {
        ticker: m.ticker,
        name: `${m.base}-PERP`,
        shortName: m.ticker,
        exchange: DYDX_EXCHANGE,
        market: 'perp',
        type: 'perp',
        priceCurrency: m.quote,
        pricePrecision: m.pricePrecision,
        volumePrecision: m.volumePrecision,
        minPriceDelta: m.minPriceDelta,
        intervals: DYDX_INTERVAL_PERIODS
      }
    })
  }

  async getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    const market = toDydxMarket(symbol)
    const res = toDydxResolution(period)
    const url = `${REST_BASE}/candles/perpetualMarkets/${encodeURIComponent(market)}?resolution=${res}&fromISO=${encodeURIComponent(new Date(from).toISOString())}&toISO=${encodeURIComponent(new Date(to).toISOString())}&limit=100`
    const json = await fetchJson(url, 'dYdX candles')
    return parseDydxCandles(json)
  }

  subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const id = `${toDydxMarket(symbol)}/${toDydxResolution(period)}`
    const set = this.subs.get(id) ?? new Set()
    set.add(callback)
    this.subs.set(id, set)
    if (!this.sockets.has(id)) this.openSocket(id, symbol)
  }

  unsubscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const id = `${toDydxMarket(symbol)}/${toDydxResolution(period)}`
    const set = this.subs.get(id)
    if (!set?.delete(callback) || set.size > 0) return
    this.subs.delete(id)
    this.closeSocket(id)
  }

  destroy (): void {
    this.destroyed = true
    this.subs.clear()
    for (const key of [...this.sockets.keys(), ...this.retries.keys()]) this.closeSocket(key)
  }

  private openSocket (id: string, symbol: SymbolInfo): void {
    if (this.destroyed || typeof WebSocket === 'undefined') return
    const ws = new WebSocket(WS_URL)
    this.sockets.set(id, ws)
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'subscribe', channel: 'v4_candles', id }))
      this.connections.emit({ status: 'connected', exchange: DYDX_EXCHANGE, symbol })
    }
    ws.onmessage = e => {
      try {
        const msg = JSON.parse(String(e.data))
        if (msg?.channel !== 'v4_candles' || msg?.id !== id) return
        const bar = msg?.contents && typeof msg.contents === 'object' ? parseDydxCandle(msg.contents) : null
        if (bar) this.subs.get(id)?.forEach(cb => cb(bar))
      } catch {}
    }
    ws.onclose = () => {
      this.sockets.delete(id)
      if (this.destroyed || !this.subs.has(id)) return
      this.connections.emit({ status: 'disconnected', exchange: DYDX_EXCHANGE, symbol })
      const retry = setTimeout(() => { this.retries.delete(id); if (this.subs.has(id)) this.openSocket(id, symbol) }, 2000)
      this.retries.set(id, retry)
    }
  }

  private closeSocket (id: string): void {
    const retry = this.retries.get(id)
    if (retry) { clearTimeout(retry); this.retries.delete(id) }
    const ws = this.sockets.get(id)
    if (ws) { this.sockets.delete(id); try { ws.close() } catch {} }
  }

  private loadMetadata (): Promise<DydxMarketMeta[]> {
    if (!this.metadata) {
      this.metadata = fetchJson(`${REST_BASE}/perpetualMarkets`, 'dYdX markets')
        .then(parseDydxMarkets)
        .catch(err => { this.metadata = null; throw err })
    }
    return this.metadata
  }
}
