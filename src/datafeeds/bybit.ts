import type { KLineData } from 'klinecharts'
import { ConnectionEvents } from '../dataRecovery'
import type { Datafeed, DatafeedConfiguration, DatafeedSubscribeCallback, Period, SymbolInfo, SymbolSearchFilters, SymbolSearchResult } from '../types'
import { parseSymbolName } from '../symbolSelect'
import { fetchJson, makePeriods, parseOhlcv, rankSearch } from './shared'
import { precisionFromStep } from './binance'

const REST_BASE = 'https://api.bybit.com'
const WS_BASE = { spot: 'wss://stream.bybit.com/v5/public/spot', linear: 'wss://stream.bybit.com/v5/public/linear' } as const
const PAGE_LIMIT = 1000
const QUOTE_RANK: Record<string, number> = { USDT: 0, USDC: 1, USD: 2, BTC: 3, ETH: 4 }

export type BybitMarket = keyof typeof WS_BASE
export const BYBIT_EXCHANGE = 'BYBIT'
export const BYBIT_INTERVAL_PERIODS: Period[] = makePeriods([
  [1, 'minute', '1m'], [3, 'minute', '3m'], [5, 'minute', '5m'], [15, 'minute', '15m'], [30, 'minute', '30m'],
  [1, 'hour', '1h'], [2, 'hour', '2h'], [4, 'hour', '4h'], [6, 'hour', '6h'], [12, 'hour', '12h'],
  [1, 'day', '1d'], [1, 'week', '1w'], [1, 'month', '1M']
])

export function toBybitInterval (p: Period): string {
  if (p.timespan === 'minute') return String(p.multiplier)
  if (p.timespan === 'hour') return String(p.multiplier * 60)
  if (p.timespan === 'day') return 'D'
  if (p.timespan === 'week') return 'W'
  if (p.timespan === 'month') return 'M'
  return '15'
}

export const toBybitSymbol = (symbol: SymbolInfo): string => {
  const clean = symbol.ticker.replace(/[-/]/g, '').toUpperCase()
  return clean.endsWith('USDT') || clean.endsWith('USDC') || clean.endsWith('USD') ? clean : `${clean}USDT`
}

export function parseBybitKlines (payload: unknown): KLineData[] {
  const list = (payload as { result?: { list?: unknown } } | null)?.result?.list
  return Array.isArray(list) ? parseOhlcv(list) : []
}

export function parseBybitWsKline (msg: unknown): KLineData | null {
  const row = (msg as { data?: Array<Record<string, unknown>> } | null)?.data?.[0]
  if (!row) return null
  const timestamp = Number(row.start)
  if (!Number.isFinite(timestamp)) return null
  return {
    timestamp,
    open: Number(row.open),
    high: Number(row.high),
    low: Number(row.low),
    close: Number(row.close),
    volume: Number(row.volume)
  }
}

export interface BybitSymbolMeta {
  ticker: string; base: string; quote: string; pricePrecision: number; volumePrecision: number; minPriceDelta: number
}

export function parseBybitInstruments (payload: unknown): BybitSymbolMeta[] {
  const list = (payload as { result?: { list?: unknown } } | null)?.result?.list
  if (!Array.isArray(list)) return []
  const out: BybitSymbolMeta[] = []
  for (const raw of list as any[]) {
    if (raw?.status !== 'Trading' || typeof raw.symbol !== 'string') continue
    const tick = typeof raw.priceFilter?.tickSize === 'string' ? raw.priceFilter.tickSize : '0.01'
    const step = typeof raw.lotSizeFilter?.qtyStep === 'string'
      ? raw.lotSizeFilter.qtyStep
      : (typeof raw.lotSizeFilter?.basePrecision === 'string' ? raw.lotSizeFilter.basePrecision : '0.001')
    out.push({
      ticker: raw.symbol,
      base: typeof raw.baseCoin === 'string' ? raw.baseCoin : '',
      quote: typeof raw.quoteCoin === 'string' ? raw.quoteCoin : '',
      pricePrecision: precisionFromStep(tick),
      volumePrecision: precisionFromStep(step),
      minPriceDelta: Number(tick) || 0.01
    })
  }
  return out.sort((a, b) => a.ticker.localeCompare(b.ticker))
}

export class BybitDatafeed implements Datafeed {
  private connections = new ConnectionEvents()
  subscribeConnection = this.connections.subscribe
  private sockets = new Map<string, WebSocket>()
  private pings = new Map<string, ReturnType<typeof setInterval>>()
  private retries = new Map<string, ReturnType<typeof setTimeout>>()
  private subs = new Map<string, Set<DatafeedSubscribeCallback>>()
  private destroyed = false
  private metadata: Promise<BybitSymbolMeta[]> | null = null

  constructor (private market: BybitMarket = 'linear') {}

  config (): Promise<DatafeedConfiguration> {
    const marketKey = this.market === 'linear' ? 'perp' : 'spot'
    return Promise.resolve({
      exchanges: [{ key: BYBIT_EXCHANGE, name: 'Bybit', markets: [marketKey] }],
      symbolTypes: [{ key: marketKey }],
      intervals: BYBIT_INTERVAL_PERIODS,
      searchDelayMs: 250
    })
  }

  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
    if (filters?.exchange !== undefined && filters.exchange.toUpperCase() !== BYBIT_EXCHANGE) return Promise.resolve([])
    const marketKey = this.market === 'linear' ? 'perp' : 'spot'
    const mFilter = (filters?.market ?? filters?.type)?.toLowerCase()
    if (mFilter && mFilter !== 'crypto' && mFilter !== marketKey && mFilter !== this.market) return Promise.resolve([])
    return this.loadMetadata().then(meta => {
      const q = query.trim().toLowerCase()
      const matched = meta
        .filter(m => !q || m.ticker.toLowerCase().includes(q) || m.base.toLowerCase().includes(q))
        .sort((a, b) => (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9) || a.ticker.localeCompare(b.ticker))
        .map(m => ({
          ticker: m.ticker,
          symbol: `${m.base}/${m.quote}`,
          description: `${m.base} / ${m.quote}`,
          exchange: BYBIT_EXCHANGE,
          market: marketKey,
          type: marketKey,
          subcategory: m.quote
        }))
      return rankSearch(matched, q, r => r.ticker, filters?.limit)
    })
  }

  resolveSymbol (name: string): Promise<SymbolInfo> {
    const parsed = parseSymbolName(name)
    if (parsed.exchange !== undefined && parsed.exchange !== BYBIT_EXCHANGE) return Promise.reject({ name, code: 'unknown_exchange' })
    const upper = parsed.ticker.replace(/[-/]/g, '').toUpperCase()
    const marketKey = this.market === 'linear' ? 'perp' : 'spot'
    return this.loadMetadata().then(list => {
      const m = list.find(c => c.ticker === upper)
        ?? list.filter(c => c.base === upper).sort((a, b) => (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9))[0]
      if (!m) return Promise.reject({ name, code: 'unknown_symbol' })
      return {
        ticker: m.ticker,
        name: `${m.base}/${m.quote}`,
        shortName: m.ticker,
        exchange: BYBIT_EXCHANGE,
        market: marketKey,
        type: marketKey,
        priceCurrency: m.quote,
        pricePrecision: m.pricePrecision,
        volumePrecision: m.volumePrecision,
        minPriceDelta: m.minPriceDelta,
        intervals: BYBIT_INTERVAL_PERIODS
      }
    })
  }

  async getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    const sym = toBybitSymbol(symbol)
    const interval = toBybitInterval(period)
    const url = `${REST_BASE}/v5/market/kline?category=${this.market}&symbol=${encodeURIComponent(sym)}&interval=${interval}&start=${Math.floor(from)}&end=${Math.floor(to)}&limit=${PAGE_LIMIT}`
    const json = await fetchJson(url, 'Bybit kline')
    return parseBybitKlines(json)
  }

  subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const sym = toBybitSymbol(symbol)
    const interval = toBybitInterval(period)
    const key = `kline.${interval}.${sym}`
    const set = this.subs.get(key) ?? new Set()
    set.add(callback)
    this.subs.set(key, set)
    if (!this.sockets.has(key)) this.openSocket(key, symbol)
  }

  unsubscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const key = `kline.${toBybitInterval(period)}.${toBybitSymbol(symbol)}`
    const set = this.subs.get(key)
    if (!set?.delete(callback) || set.size > 0) return
    this.subs.delete(key)
    this.closeSocket(key)
  }

  destroy (): void {
    this.destroyed = true
    this.subs.clear()
    for (const key of [...this.sockets.keys(), ...this.retries.keys()]) this.closeSocket(key)
  }

  private openSocket (topic: string, symbol: SymbolInfo): void {
    if (this.destroyed || typeof WebSocket === 'undefined') return
    const ws = new WebSocket(WS_BASE[this.market])
    this.sockets.set(topic, ws)
    ws.onopen = () => {
      ws.send(JSON.stringify({ op: 'subscribe', args: [topic] }))
      this.connections.emit({ status: 'connected', exchange: BYBIT_EXCHANGE, symbol })
      const ping = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 'ping' })) }, 20_000)
      this.pings.set(topic, ping)
    }
    ws.onmessage = e => {
      try {
        const msg = JSON.parse(String(e.data))
        if (msg?.topic !== topic) return
        const bar = parseBybitWsKline(msg)
        if (bar) this.subs.get(topic)?.forEach(cb => cb(bar))
      } catch {}
    }
    ws.onclose = () => {
      const ping = this.pings.get(topic)
      if (ping) { clearInterval(ping); this.pings.delete(topic) }
      this.sockets.delete(topic)
      if (this.destroyed || !this.subs.has(topic)) return
      this.connections.emit({ status: 'disconnected', exchange: BYBIT_EXCHANGE, symbol })
      const retry = setTimeout(() => { this.retries.delete(topic); if (this.subs.has(topic)) this.openSocket(topic, symbol) }, 2000)
      this.retries.set(topic, retry)
    }
  }

  private closeSocket (topic: string): void {
    const retry = this.retries.get(topic)
    if (retry) { clearTimeout(retry); this.retries.delete(topic) }
    const ping = this.pings.get(topic)
    if (ping) { clearInterval(ping); this.pings.delete(topic) }
    const ws = this.sockets.get(topic)
    if (ws) { this.sockets.delete(topic); try { ws.close() } catch {} }
  }

  private loadMetadata (): Promise<BybitSymbolMeta[]> {
    if (!this.metadata) {
      this.metadata = fetchJson(`${REST_BASE}/v5/market/instruments-info?category=${this.market}&limit=1000`, 'Bybit instruments')
        .then(parseBybitInstruments)
        .catch(err => { this.metadata = null; throw err })
    }
    return this.metadata
  }
}
