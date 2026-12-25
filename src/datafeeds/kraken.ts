import type { KLineData } from 'klinecharts'
import { ConnectionEvents } from '../dataRecovery'
import type { Datafeed, DatafeedConfiguration, DatafeedSubscribeCallback, Period, SymbolInfo, SymbolSearchFilters, SymbolSearchResult } from '../types'
import { parseSymbolName } from '../symbolSelect'
import { fetchJson, makePeriods, rankSearch } from './shared'

const REST_BASE = 'https://api.kraken.com'
const WS_URL = 'wss://ws.kraken.com/v2'
const QUOTE_RANK: Record<string, number> = { USD: 0, USDT: 1, USDC: 2, EUR: 3, BTC: 4 }

export const KRAKEN_EXCHANGE = 'KRAKEN'
export const KRAKEN_INTERVAL_PERIODS: Period[] = makePeriods([
  [1, 'minute', '1m'], [5, 'minute', '5m'], [15, 'minute', '15m'], [30, 'minute', '30m'],
  [1, 'hour', '1h'], [4, 'hour', '4h'], [1, 'day', '1d'], [1, 'week', '1w']
])

export function toKrakenInterval (p: Period): number {
  if (p.timespan === 'minute') return p.multiplier
  if (p.timespan === 'hour') return p.multiplier * 60
  if (p.timespan === 'day') return 1440
  if (p.timespan === 'week') return 10080
  return 15
}

const normalizeKrakenBase = (code: string): string => (code === 'XBT' ? 'BTC' : code)

export function toKrakenWsSymbol (symbol: SymbolInfo): string {
  const raw = symbol.ticker.toUpperCase().replace('-', '/')
  if (raw.includes('/')) {
    const [b, q] = raw.split('/')
    return `${normalizeKrakenBase(b)}/${q}`
  }
  return `${normalizeKrakenBase(raw)}/USD`
}

export function toKrakenRestPair (symbol: SymbolInfo): string {
  return toKrakenWsSymbol(symbol).replace('/', '')
}

/** Kraken OHLC rows: `[timeSec, open, high, low, close, vwap, volume, count]`. */
export function parseKrakenOhlc (payload: unknown): KLineData[] {
  const result = (payload as { result?: Record<string, unknown> } | null)?.result
  if (!result || typeof result !== 'object') return []
  const rows = Object.entries(result).find(([k, v]) => k !== 'last' && Array.isArray(v))?.[1]
  if (!Array.isArray(rows)) return []
  return rows
    .filter(Array.isArray)
    .map((r: unknown[]) => ({
      timestamp: Number(r[0]) * 1000,
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[6])
    }))
    .filter(k => Number.isFinite(k.timestamp))
    .sort((a, b) => a.timestamp - b.timestamp)
}

export function parseKrakenWsOhlc (msg: unknown): KLineData | null {
  const row = (msg as { data?: Array<Record<string, unknown>> } | null)?.data?.[0]
  if (!row) return null
  const timestamp = Date.parse(String(row.interval_begin ?? ''))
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

export interface KrakenSymbolMeta {
  ticker: string; restPair: string; base: string; quote: string; pricePrecision: number; volumePrecision: number
}

export function parseKrakenPairs (payload: unknown): KrakenSymbolMeta[] {
  const result = (payload as { result?: Record<string, any> } | null)?.result
  if (!result || typeof result !== 'object') return []
  const out: KrakenSymbolMeta[] = []
  for (const [key, raw] of Object.entries(result)) {
    if (raw?.status && raw.status !== 'online') continue
    if (typeof raw?.wsname !== 'string' || !raw.wsname.includes('/')) continue
    const [rawBase, quote] = raw.wsname.split('/')
    const base = normalizeKrakenBase(rawBase)
    out.push({
      ticker: `${base}/${quote}`,
      restPair: typeof raw.altname === 'string' ? raw.altname : key,
      base,
      quote,
      pricePrecision: typeof raw.pair_decimals === 'number' ? raw.pair_decimals : 2,
      volumePrecision: typeof raw.lot_decimals === 'number' ? raw.lot_decimals : 4
    })
  }
  return out.sort((a, b) => a.ticker.localeCompare(b.ticker))
}

export class KrakenDatafeed implements Datafeed {
  private connections = new ConnectionEvents()
  subscribeConnection = this.connections.subscribe
  private sockets = new Map<string, WebSocket>()
  private retries = new Map<string, ReturnType<typeof setTimeout>>()
  private subs = new Map<string, Set<DatafeedSubscribeCallback>>()
  private destroyed = false
  private metadata: Promise<KrakenSymbolMeta[]> | null = null

  config (): Promise<DatafeedConfiguration> {
    return Promise.resolve({
      exchanges: [{ key: KRAKEN_EXCHANGE, name: 'Kraken', markets: ['spot'] }],
      symbolTypes: [{ key: 'spot' }],
      intervals: KRAKEN_INTERVAL_PERIODS,
      searchDelayMs: 250
    })
  }

  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
    if (filters?.exchange !== undefined && filters.exchange.toUpperCase() !== KRAKEN_EXCHANGE) return Promise.resolve([])
    const mFilter = (filters?.market ?? filters?.type)?.toLowerCase()
    if (mFilter && mFilter !== 'crypto' && mFilter !== 'spot') return Promise.resolve([])
    return this.loadMetadata().then(meta => {
      const q = query.trim().toLowerCase()
      const matched = meta
        .filter(m => !q || m.ticker.toLowerCase().includes(q) || m.base.toLowerCase().includes(q))
        .sort((a, b) => (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9) || a.ticker.localeCompare(b.ticker))
        .map(m => ({
          ticker: m.ticker,
          symbol: m.ticker,
          description: `${m.base} / ${m.quote}`,
          exchange: KRAKEN_EXCHANGE,
          market: 'spot',
          type: 'spot',
          subcategory: m.quote
        }))
      return rankSearch(matched, q, r => r.ticker, filters?.limit)
    })
  }

  resolveSymbol (name: string): Promise<SymbolInfo> {
    const parsed = parseSymbolName(name)
    if (parsed.exchange !== undefined && parsed.exchange !== KRAKEN_EXCHANGE) return Promise.reject({ name, code: 'unknown_exchange' })
    const upper = parsed.ticker.toUpperCase().replace('-', '/')
    return this.loadMetadata().then(list => {
      const m = list.find(c => c.ticker === upper || c.restPair === upper)
        ?? list.filter(c => c.base === normalizeKrakenBase(upper)).sort((a, b) => (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9))[0]
      if (!m) return Promise.reject({ name, code: 'unknown_symbol' })
      return {
        ticker: m.ticker,
        name: m.ticker,
        shortName: m.ticker,
        exchange: KRAKEN_EXCHANGE,
        market: 'spot',
        type: 'spot',
        priceCurrency: m.quote,
        pricePrecision: m.pricePrecision,
        volumePrecision: m.volumePrecision,
        minPriceDelta: 10 ** -m.pricePrecision,
        intervals: KRAKEN_INTERVAL_PERIODS
      }
    })
  }

  async getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    const pair = toKrakenRestPair(symbol)
    const interval = toKrakenInterval(period)
    const since = Math.max(0, Math.floor(from / 1000))
    const url = `${REST_BASE}/0/public/OHLC?pair=${encodeURIComponent(pair)}&interval=${interval}&since=${since}`
    const json = await fetchJson(url, 'Kraken OHLC')
    return parseKrakenOhlc(json).filter(b => b.timestamp >= from && b.timestamp <= to)
  }

  subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const wsSymbol = toKrakenWsSymbol(symbol)
    const interval = toKrakenInterval(period)
    const key = `${wsSymbol}|${interval}`
    const set = this.subs.get(key) ?? new Set()
    set.add(callback)
    this.subs.set(key, set)
    if (!this.sockets.has(key)) this.openSocket(key, wsSymbol, interval, symbol)
  }

  unsubscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const key = `${toKrakenWsSymbol(symbol)}|${toKrakenInterval(period)}`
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

  private openSocket (key: string, wsSymbol: string, interval: number, symbol: SymbolInfo): void {
    if (this.destroyed || typeof WebSocket === 'undefined') return
    const ws = new WebSocket(WS_URL)
    this.sockets.set(key, ws)
    ws.onopen = () => {
      ws.send(JSON.stringify({ method: 'subscribe', params: { channel: 'ohlc', symbol: [wsSymbol], interval } }))
      this.connections.emit({ status: 'connected', exchange: KRAKEN_EXCHANGE, symbol })
    }
    ws.onmessage = e => {
      try {
        const msg = JSON.parse(String(e.data))
        if (msg?.channel !== 'ohlc') return
        const bar = parseKrakenWsOhlc(msg)
        if (bar) this.subs.get(key)?.forEach(cb => cb(bar))
      } catch {}
    }
    ws.onclose = () => {
      this.sockets.delete(key)
      if (this.destroyed || !this.subs.has(key)) return
      this.connections.emit({ status: 'disconnected', exchange: KRAKEN_EXCHANGE, symbol })
      const retry = setTimeout(() => { this.retries.delete(key); if (this.subs.has(key)) this.openSocket(key, wsSymbol, interval, symbol) }, 2000)
      this.retries.set(key, retry)
    }
  }

  private closeSocket (key: string): void {
    const retry = this.retries.get(key)
    if (retry) { clearTimeout(retry); this.retries.delete(key) }
    const ws = this.sockets.get(key)
    if (ws) { this.sockets.delete(key); try { ws.close() } catch {} }
  }

  private loadMetadata (): Promise<KrakenSymbolMeta[]> {
    if (!this.metadata) {
      this.metadata = fetchJson(`${REST_BASE}/0/public/AssetPairs`, 'Kraken pairs')
        .then(parseKrakenPairs)
        .catch(err => { this.metadata = null; throw err })
    }
    return this.metadata
  }
}
