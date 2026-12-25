import type { KLineData } from 'klinecharts'
import { ConnectionEvents } from '../dataRecovery'
import type { Datafeed, DatafeedConfiguration, DatafeedSubscribeCallback, Period, SymbolInfo, SymbolSearchFilters, SymbolSearchResult } from '../types'
import { parseSymbolName } from '../symbolSelect'
import { fetchJson, makePeriods, parseOhlcv, rankSearch } from './shared'
import { precisionFromStep } from './binance'

const REST_BASE = 'https://www.okx.com'
const WS_URL = 'wss://ws.okx.com:8443/ws/v5/business'
const PAGE_LIMIT = 300
const QUOTE_RANK: Record<string, number> = { USDT: 0, USDC: 1, USD: 2, BTC: 3, ETH: 4 }

export type OkxMarket = 'SPOT' | 'SWAP'
export const OKX_EXCHANGE = 'OKX'
export const OKX_INTERVAL_PERIODS: Period[] = makePeriods([
  [1, 'minute', '1m'], [3, 'minute', '3m'], [5, 'minute', '5m'], [15, 'minute', '15m'], [30, 'minute', '30m'],
  [1, 'hour', '1h'], [2, 'hour', '2h'], [4, 'hour', '4h'], [6, 'hour', '6h'], [12, 'hour', '12h'],
  [1, 'day', '1d'], [1, 'week', '1w'], [1, 'month', '1M']
])

export function toOkxBar (p: Period): string {
  if (p.timespan === 'minute') return `${p.multiplier}m`
  if (p.timespan === 'hour') return `${p.multiplier}H`
  if (p.timespan === 'day') return `${p.multiplier}D`
  if (p.timespan === 'week') return `${p.multiplier}W`
  if (p.timespan === 'month') return `${p.multiplier}M`
  return '15m'
}

export function toOkxInstId (symbol: SymbolInfo, market: OkxMarket = 'SPOT'): string {
  const raw = symbol.ticker.toUpperCase().replace('/', '-')
  if (raw.includes('-')) return market === 'SWAP' && !raw.endsWith('-SWAP') ? `${raw}-SWAP` : raw
  return market === 'SWAP' ? `${raw}-USDT-SWAP` : `${raw}-USDT`
}

export function parseOkxCandles (payload: unknown): KLineData[] {
  const rows = (payload as { data?: unknown } | null)?.data
  return Array.isArray(rows) ? parseOhlcv(rows) : []
}

export interface OkxSymbolMeta {
  ticker: string; base: string; quote: string; pricePrecision: number; volumePrecision: number; minPriceDelta: number
}

export function parseOkxInstruments (payload: unknown): OkxSymbolMeta[] {
  const rows = (payload as { data?: unknown } | null)?.data
  if (!Array.isArray(rows)) return []
  const out: OkxSymbolMeta[] = []
  for (const raw of rows as any[]) {
    if (raw?.state !== 'live' || typeof raw.instId !== 'string') continue
    const tick = typeof raw.tickSz === 'string' ? raw.tickSz : '0.01'
    const lot = typeof raw.lotSz === 'string' ? raw.lotSz : '0.001'
    const parts = raw.instId.split('-')
    const base = typeof raw.baseCcy === 'string' && raw.baseCcy ? raw.baseCcy : (parts[0] ?? '')
    const quote = typeof raw.quoteCcy === 'string' && raw.quoteCcy ? raw.quoteCcy : (parts[1] ?? 'USDT')
    out.push({
      ticker: raw.instId,
      base,
      quote,
      pricePrecision: precisionFromStep(tick),
      volumePrecision: precisionFromStep(lot),
      minPriceDelta: Number(tick) || 0.01
    })
  }
  return out.sort((a, b) => a.ticker.localeCompare(b.ticker))
}

export class OkxDatafeed implements Datafeed {
  private connections = new ConnectionEvents()
  subscribeConnection = this.connections.subscribe
  private sockets = new Map<string, WebSocket>()
  private pings = new Map<string, ReturnType<typeof setInterval>>()
  private retries = new Map<string, ReturnType<typeof setTimeout>>()
  private subs = new Map<string, Set<DatafeedSubscribeCallback>>()
  private destroyed = false
  private metadata: Promise<OkxSymbolMeta[]> | null = null

  constructor (private market: OkxMarket = 'SPOT') {}

  config (): Promise<DatafeedConfiguration> {
    const marketKey = this.market === 'SWAP' ? 'perp' : 'spot'
    return Promise.resolve({
      exchanges: [{ key: OKX_EXCHANGE, name: 'OKX', markets: [marketKey] }],
      symbolTypes: [{ key: marketKey }],
      intervals: OKX_INTERVAL_PERIODS,
      searchDelayMs: 250
    })
  }

  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
    if (filters?.exchange !== undefined && filters.exchange.toUpperCase() !== OKX_EXCHANGE) return Promise.resolve([])
    const marketKey = this.market === 'SWAP' ? 'perp' : 'spot'
    const mFilter = (filters?.market ?? filters?.type)?.toLowerCase()
    if (mFilter && mFilter !== 'crypto' && mFilter !== marketKey && mFilter !== this.market.toLowerCase()) return Promise.resolve([])
    return this.loadMetadata().then(meta => {
      const q = query.trim().toLowerCase()
      const matched = meta
        .filter(m => !q || m.ticker.toLowerCase().includes(q) || m.base.toLowerCase().includes(q))
        .sort((a, b) => (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9) || a.ticker.localeCompare(b.ticker))
        .map(m => ({
          ticker: m.ticker,
          symbol: `${m.base}/${m.quote}`,
          description: `${m.base} / ${m.quote}`,
          exchange: OKX_EXCHANGE,
          market: marketKey,
          type: marketKey,
          subcategory: m.quote
        }))
      return rankSearch(matched, q, r => r.ticker, filters?.limit)
    })
  }

  resolveSymbol (name: string): Promise<SymbolInfo> {
    const parsed = parseSymbolName(name)
    if (parsed.exchange !== undefined && parsed.exchange !== OKX_EXCHANGE) return Promise.reject({ name, code: 'unknown_exchange' })
    const upper = parsed.ticker.toUpperCase().replace('/', '-')
    const marketKey = this.market === 'SWAP' ? 'perp' : 'spot'
    return this.loadMetadata().then(list => {
      const m = list.find(c => c.ticker === upper)
        ?? list.filter(c => c.base === upper).sort((a, b) => (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9))[0]
      if (!m) return Promise.reject({ name, code: 'unknown_symbol' })
      return {
        ticker: m.ticker,
        name: `${m.base}/${m.quote}`,
        shortName: m.ticker,
        exchange: OKX_EXCHANGE,
        market: marketKey,
        type: marketKey,
        priceCurrency: m.quote,
        pricePrecision: m.pricePrecision,
        volumePrecision: m.volumePrecision,
        minPriceDelta: m.minPriceDelta,
        intervals: OKX_INTERVAL_PERIODS
      }
    })
  }

  async getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    const instId = toOkxInstId(symbol, this.market)
    const bar = toOkxBar(period)
    const endpoint = to < Date.now() - 86400e3 ? 'history-candles' : 'candles'
    const url = `${REST_BASE}/api/v5/market/${endpoint}?instId=${encodeURIComponent(instId)}&bar=${bar}&after=${Math.floor(to + 1)}&limit=${PAGE_LIMIT}`
    const json = await fetchJson(url, 'OKX candles')
    return parseOkxCandles(json).filter(b => b.timestamp >= from && b.timestamp <= to)
  }

  subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const instId = toOkxInstId(symbol, this.market)
    const channel = `candle${toOkxBar(period)}`
    const key = `${channel}|${instId}`
    const set = this.subs.get(key) ?? new Set()
    set.add(callback)
    this.subs.set(key, set)
    if (!this.sockets.has(key)) this.openSocket(key, channel, instId, symbol)
  }

  unsubscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const key = `candle${toOkxBar(period)}|${toOkxInstId(symbol, this.market)}`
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

  private openSocket (key: string, channel: string, instId: string, symbol: SymbolInfo): void {
    if (this.destroyed || typeof WebSocket === 'undefined') return
    const ws = new WebSocket(WS_URL)
    this.sockets.set(key, ws)
    ws.onopen = () => {
      ws.send(JSON.stringify({ op: 'subscribe', args: [{ channel, instId }] }))
      this.connections.emit({ status: 'connected', exchange: OKX_EXCHANGE, symbol })
      const ping = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send('ping') }, 20_000)
      this.pings.set(key, ping)
    }
    ws.onmessage = e => {
      if (e.data === 'pong') return
      try {
        const msg = JSON.parse(String(e.data))
        if (msg?.arg?.channel !== channel || msg?.arg?.instId !== instId) return
        const bars = parseOkxCandles(msg)
        for (const bar of bars) this.subs.get(key)?.forEach(cb => cb(bar))
      } catch {}
    }
    ws.onclose = () => {
      const ping = this.pings.get(key)
      if (ping) { clearInterval(ping); this.pings.delete(key) }
      this.sockets.delete(key)
      if (this.destroyed || !this.subs.has(key)) return
      this.connections.emit({ status: 'disconnected', exchange: OKX_EXCHANGE, symbol })
      const retry = setTimeout(() => { this.retries.delete(key); if (this.subs.has(key)) this.openSocket(key, channel, instId, symbol) }, 2000)
      this.retries.set(key, retry)
    }
  }

  private closeSocket (key: string): void {
    const retry = this.retries.get(key)
    if (retry) { clearTimeout(retry); this.retries.delete(key) }
    const ping = this.pings.get(key)
    if (ping) { clearInterval(ping); this.pings.delete(key) }
    const ws = this.sockets.get(key)
    if (ws) { this.sockets.delete(key); try { ws.close() } catch {} }
  }

  private loadMetadata (): Promise<OkxSymbolMeta[]> {
    if (!this.metadata) {
      this.metadata = fetchJson(`${REST_BASE}/api/v5/public/instruments?instType=${this.market}`, 'OKX instruments')
        .then(parseOkxInstruments)
        .catch(err => { this.metadata = null; throw err })
    }
    return this.metadata
  }
}
