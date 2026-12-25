import type { KLineData } from 'klinecharts'
import { bucketStart } from '../aggregate'
import { ConnectionEvents } from '../dataRecovery'
import type { Datafeed, DatafeedConfiguration, DatafeedSubscribeCallback, Period, SymbolInfo, SymbolSearchFilters, SymbolSearchResult } from '../types'
import { parseSymbolName } from '../symbolSelect'
import { fetchJson, makePeriods, rankSearch } from './shared'
import { precisionFromStep } from './binance'

const REST_BASE = 'https://api.exchange.coinbase.com'
const WS_URL = 'wss://ws-feed.exchange.coinbase.com'
const MAX_CANDLES = 300
const QUOTE_RANK: Record<string, number> = { USD: 0, USDC: 1, USDT: 2, EUR: 3, BTC: 4 }

export const COINBASE_EXCHANGE = 'COINBASE'
export const COINBASE_INTERVAL_PERIODS: Period[] = makePeriods([
  [1, 'minute', '1m'], [5, 'minute', '5m'], [15, 'minute', '15m'],
  [1, 'hour', '1h'], [6, 'hour', '6h'], [1, 'day', '1d']
])

export function toCoinbaseGranularity (p: Period): number {
  if (p.timespan === 'minute') {
    if (p.multiplier <= 1) return 60
    if (p.multiplier <= 5) return 300
    return 900
  }
  if (p.timespan === 'hour') return p.multiplier >= 6 ? 21600 : 3600
  return 86400
}

export function toCoinbaseProductId (symbol: SymbolInfo): string {
  const raw = symbol.ticker.toUpperCase().replace('/', '-')
  return raw.includes('-') ? raw : `${raw}-USD`
}

/** Coinbase returns `[timeSec, low, high, open, close, volume]` newest-first. */
export function parseCoinbaseCandles (payload: unknown): KLineData[] {
  if (!Array.isArray(payload)) return []
  return payload
    .filter(Array.isArray)
    .map((r: unknown[]) => ({
      timestamp: Number(r[0]) * 1000,
      low: Number(r[1]),
      high: Number(r[2]),
      open: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5])
    }))
    .filter(k => Number.isFinite(k.timestamp))
    .sort((a, b) => a.timestamp - b.timestamp)
}

export interface CoinbaseSymbolMeta {
  ticker: string; base: string; quote: string; pricePrecision: number; volumePrecision: number; minPriceDelta: number
}

export function parseCoinbaseProducts (payload: unknown): CoinbaseSymbolMeta[] {
  if (!Array.isArray(payload)) return []
  const out: CoinbaseSymbolMeta[] = []
  for (const raw of payload as any[]) {
    if (raw?.status !== 'online' || raw?.trading_disabled === true || typeof raw.id !== 'string') continue
    const tick = typeof raw.quote_increment === 'string' ? raw.quote_increment : '0.01'
    const step = typeof raw.base_increment === 'string' ? raw.base_increment : '0.0001'
    out.push({
      ticker: raw.id,
      base: typeof raw.base_currency === 'string' ? raw.base_currency : '',
      quote: typeof raw.quote_currency === 'string' ? raw.quote_currency : '',
      pricePrecision: precisionFromStep(tick),
      volumePrecision: precisionFromStep(step),
      minPriceDelta: Number(tick) || 0.01
    })
  }
  return out.sort((a, b) => a.ticker.localeCompare(b.ticker))
}

export class CoinbaseDatafeed implements Datafeed {
  private connections = new ConnectionEvents()
  subscribeConnection = this.connections.subscribe
  private sockets = new Map<string, WebSocket>()
  private retries = new Map<string, ReturnType<typeof setTimeout>>()
  private subs = new Map<string, Set<DatafeedSubscribeCallback>>()
  private activeBars = new Map<string, KLineData>()
  private destroyed = false
  private metadata: Promise<CoinbaseSymbolMeta[]> | null = null

  config (): Promise<DatafeedConfiguration> {
    return Promise.resolve({
      exchanges: [{ key: COINBASE_EXCHANGE, name: 'Coinbase', markets: ['spot'] }],
      symbolTypes: [{ key: 'spot' }],
      intervals: COINBASE_INTERVAL_PERIODS,
      searchDelayMs: 250
    })
  }

  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
    if (filters?.exchange !== undefined && filters.exchange.toUpperCase() !== COINBASE_EXCHANGE) return Promise.resolve([])
    const mFilter = (filters?.market ?? filters?.type)?.toLowerCase()
    if (mFilter && mFilter !== 'crypto' && mFilter !== 'spot') return Promise.resolve([])
    return this.loadMetadata().then(meta => {
      const q = query.trim().toLowerCase()
      const matched = meta
        .filter(m => !q || m.ticker.toLowerCase().includes(q) || m.base.toLowerCase().includes(q))
        .sort((a, b) => (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9) || a.ticker.localeCompare(b.ticker))
        .map(m => ({
          ticker: m.ticker,
          symbol: `${m.base}/${m.quote}`,
          description: `${m.base} / ${m.quote}`,
          exchange: COINBASE_EXCHANGE,
          market: 'spot',
          type: 'spot',
          subcategory: m.quote
        }))
      return rankSearch(matched, q, r => r.ticker, filters?.limit)
    })
  }

  resolveSymbol (name: string): Promise<SymbolInfo> {
    const parsed = parseSymbolName(name)
    if (parsed.exchange !== undefined && parsed.exchange !== COINBASE_EXCHANGE) return Promise.reject({ name, code: 'unknown_exchange' })
    const upper = parsed.ticker.toUpperCase().replace('/', '-')
    return this.loadMetadata().then(list => {
      const m = list.find(c => c.ticker === upper)
        ?? list.filter(c => c.base === upper).sort((a, b) => (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9))[0]
      if (!m) return Promise.reject({ name, code: 'unknown_symbol' })
      return {
        ticker: m.ticker,
        name: `${m.base}/${m.quote}`,
        shortName: m.ticker,
        exchange: COINBASE_EXCHANGE,
        market: 'spot',
        type: 'spot',
        priceCurrency: m.quote,
        pricePrecision: m.pricePrecision,
        volumePrecision: m.volumePrecision,
        minPriceDelta: m.minPriceDelta,
        intervals: COINBASE_INTERVAL_PERIODS
      }
    })
  }

  async getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    const productId = toCoinbaseProductId(symbol)
    const gran = toCoinbaseGranularity(period)
    const maxSpanMs = gran * MAX_CANDLES * 1000
    const startMs = Math.max(from, to - maxSpanMs)
    const url = `${REST_BASE}/products/${encodeURIComponent(productId)}/candles?granularity=${gran}&start=${encodeURIComponent(new Date(startMs).toISOString())}&end=${encodeURIComponent(new Date(to).toISOString())}`
    const json = await fetchJson(url, 'Coinbase candles')
    const bars = parseCoinbaseCandles(json)
    if (bars.length) this.activeBars.set(`${productId}|${period.text}`, { ...bars[bars.length - 1] })
    return bars
  }

  subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const productId = toCoinbaseProductId(symbol)
    const key = `${productId}|${period.text}`
    const set = this.subs.get(key) ?? new Set()
    set.add(callback)
    this.subs.set(key, set)
    if (!this.sockets.has(key)) this.openSocket(key, productId, period, symbol)
  }

  unsubscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const key = `${toCoinbaseProductId(symbol)}|${period.text}`
    const set = this.subs.get(key)
    if (!set?.delete(callback) || set.size > 0) return
    this.subs.delete(key)
    this.activeBars.delete(key)
    this.closeSocket(key)
  }

  destroy (): void {
    this.destroyed = true
    this.subs.clear()
    this.activeBars.clear()
    for (const key of [...this.sockets.keys(), ...this.retries.keys()]) this.closeSocket(key)
  }

  private openSocket (key: string, productId: string, period: Period, symbol: SymbolInfo): void {
    if (this.destroyed || typeof WebSocket === 'undefined') return
    const ws = new WebSocket(WS_URL)
    this.sockets.set(key, ws)
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'subscribe', product_ids: [productId], channels: ['matches'] }))
      this.connections.emit({ status: 'connected', exchange: COINBASE_EXCHANGE, symbol })
    }
    ws.onmessage = e => {
      try {
        const msg = JSON.parse(String(e.data))
        if ((msg?.type !== 'match' && msg?.type !== 'last_match') || msg.product_id !== productId) return
        const price = Number(msg.price), size = Number(msg.size), ts = Date.parse(String(msg.time))
        if (!Number.isFinite(price) || !Number.isFinite(ts)) return
        const openTs = bucketStart(ts, period)
        const prev = this.activeBars.get(key)
        const next: KLineData = prev && prev.timestamp === openTs
          ? {
              ...prev,
              high: Math.max(prev.high, price),
              low: Math.min(prev.low, price),
              close: price,
              volume: (prev.volume ?? 0) + (Number.isFinite(size) ? size : 0)
            }
          : { timestamp: openTs, open: price, high: price, low: price, close: price, volume: Number.isFinite(size) ? size : 0 }
        this.activeBars.set(key, next)
        this.subs.get(key)?.forEach(cb => cb({ ...next }))
      } catch {}
    }
    ws.onclose = () => {
      this.sockets.delete(key)
      if (this.destroyed || !this.subs.has(key)) return
      this.connections.emit({ status: 'disconnected', exchange: COINBASE_EXCHANGE, symbol })
      const retry = setTimeout(() => { this.retries.delete(key); if (this.subs.has(key)) this.openSocket(key, productId, period, symbol) }, 2000)
      this.retries.set(key, retry)
    }
  }

  private closeSocket (key: string): void {
    const retry = this.retries.get(key)
    if (retry) { clearTimeout(retry); this.retries.delete(key) }
    const ws = this.sockets.get(key)
    if (ws) { this.sockets.delete(key); try { ws.close() } catch {} }
  }

  private loadMetadata (): Promise<CoinbaseSymbolMeta[]> {
    if (!this.metadata) {
      this.metadata = fetchJson(`${REST_BASE}/products`, 'Coinbase products')
        .then(parseCoinbaseProducts)
        .catch(err => { this.metadata = null; throw err })
    }
    return this.metadata
  }
}
