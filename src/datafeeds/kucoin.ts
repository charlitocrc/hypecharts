import type { KLineData } from 'klinecharts'
import { ConnectionEvents } from '../dataRecovery'
import type { Datafeed, DatafeedConfiguration, DatafeedSubscribeCallback, Period, SymbolInfo, SymbolSearchFilters, SymbolSearchResult } from '../types'
import { parseSymbolName } from '../symbolSelect'
import { fetchJson, makePeriods, rankSearch } from './shared'
import { precisionFromStep } from './binance'

const REST_BASE = 'https://api.kucoin.com'
const QUOTE_RANK: Record<string, number> = { USDT: 0, USDC: 1, BTC: 2, ETH: 3, EUR: 4 }

export const KUCOIN_EXCHANGE = 'KUCOIN'
export const KUCOIN_INTERVAL_PERIODS: Period[] = makePeriods([
  [1, 'minute', '1m'], [3, 'minute', '3m'], [5, 'minute', '5m'], [15, 'minute', '15m'], [30, 'minute', '30m'],
  [1, 'hour', '1h'], [2, 'hour', '2h'], [4, 'hour', '4h'], [6, 'hour', '6h'], [8, 'hour', '8h'], [12, 'hour', '12h'],
  [1, 'day', '1d'], [1, 'week', '1w']
])

export function toKucoinInterval (p: Period): string {
  if (p.timespan === 'minute') return `${p.multiplier}min`
  if (p.timespan === 'hour') return `${p.multiplier}hour`
  if (p.timespan === 'day') return `${p.multiplier}day`
  if (p.timespan === 'week') return `${p.multiplier}week`
  return '15min'
}

export function toKucoinSymbol (symbol: SymbolInfo): string {
  const raw = symbol.ticker.toUpperCase().replace('/', '-')
  return raw.includes('-') ? raw : `${raw}-USDT`
}

/** KuCoin candle rows: `[timeSec, open, close, high, low, volume, turnover]` newest-first. */
export function parseKucoinCandles (payload: unknown): KLineData[] {
  const rows = (payload as { data?: unknown } | null)?.data
  if (!Array.isArray(rows)) return []
  return rows
    .filter(Array.isArray)
    .map((r: unknown[]) => ({
      timestamp: Number(r[0]) * 1000,
      open: Number(r[1]),
      close: Number(r[2]),
      high: Number(r[3]),
      low: Number(r[4]),
      volume: Number(r[5])
    }))
    .filter(k => Number.isFinite(k.timestamp))
    .sort((a, b) => a.timestamp - b.timestamp)
}

export interface KucoinSymbolMeta {
  ticker: string; base: string; quote: string; pricePrecision: number; volumePrecision: number; minPriceDelta: number
}

export function parseKucoinSymbols (payload: unknown): KucoinSymbolMeta[] {
  const rows = (payload as { data?: unknown } | null)?.data
  if (!Array.isArray(rows)) return []
  const out: KucoinSymbolMeta[] = []
  for (const raw of rows as any[]) {
    if (raw?.enableTrading === false || typeof raw?.symbol !== 'string') continue
    const tick = typeof raw.priceIncrement === 'string' ? raw.priceIncrement : '0.01'
    const step = typeof raw.baseIncrement === 'string' ? raw.baseIncrement : '0.0001'
    out.push({
      ticker: raw.symbol,
      base: typeof raw.baseCurrency === 'string' ? raw.baseCurrency : '',
      quote: typeof raw.quoteCurrency === 'string' ? raw.quoteCurrency : '',
      pricePrecision: precisionFromStep(tick),
      volumePrecision: precisionFromStep(step),
      minPriceDelta: Number(tick) || 0.01
    })
  }
  return out.sort((a, b) => a.ticker.localeCompare(b.ticker))
}

export class KucoinDatafeed implements Datafeed {
  private connections = new ConnectionEvents()
  subscribeConnection = this.connections.subscribe
  private timers = new Map<string, ReturnType<typeof setInterval>>()
  private subs = new Map<string, Set<DatafeedSubscribeCallback>>()
  private destroyed = false
  private metadata: Promise<KucoinSymbolMeta[]> | null = null

  config (): Promise<DatafeedConfiguration> {
    return Promise.resolve({
      exchanges: [{ key: KUCOIN_EXCHANGE, name: 'KuCoin', markets: ['spot'] }],
      symbolTypes: [{ key: 'spot' }],
      intervals: KUCOIN_INTERVAL_PERIODS,
      searchDelayMs: 250
    })
  }

  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
    if (filters?.exchange !== undefined && filters.exchange.toUpperCase() !== KUCOIN_EXCHANGE) return Promise.resolve([])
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
          exchange: KUCOIN_EXCHANGE,
          market: 'spot',
          type: 'spot',
          subcategory: m.quote
        }))
      return rankSearch(matched, q, r => r.ticker, filters?.limit)
    })
  }

  resolveSymbol (name: string): Promise<SymbolInfo> {
    const parsed = parseSymbolName(name)
    if (parsed.exchange !== undefined && parsed.exchange !== KUCOIN_EXCHANGE) return Promise.reject({ name, code: 'unknown_exchange' })
    const upper = parsed.ticker.toUpperCase().replace('/', '-')
    return this.loadMetadata().then(list => {
      const m = list.find(c => c.ticker === upper)
        ?? list.filter(c => c.base === upper).sort((a, b) => (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9))[0]
      if (!m) return Promise.reject({ name, code: 'unknown_symbol' })
      return {
        ticker: m.ticker,
        name: `${m.base}/${m.quote}`,
        shortName: m.ticker,
        exchange: KUCOIN_EXCHANGE,
        market: 'spot',
        type: 'spot',
        priceCurrency: m.quote,
        pricePrecision: m.pricePrecision,
        volumePrecision: m.volumePrecision,
        minPriceDelta: m.minPriceDelta,
        intervals: KUCOIN_INTERVAL_PERIODS
      }
    })
  }

  async getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    const sym = toKucoinSymbol(symbol)
    const type = toKucoinInterval(period)
    const url = `${REST_BASE}/api/v1/market/candles?symbol=${encodeURIComponent(sym)}&type=${type}&startAt=${Math.floor(from / 1000)}&endAt=${Math.floor(to / 1000)}`
    const json = await fetchJson(url, 'KuCoin candles')
    return parseKucoinCandles(json)
  }

  subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const sym = toKucoinSymbol(symbol)
    const type = toKucoinInterval(period)
    const key = `${sym}|${type}`
    const set = this.subs.get(key) ?? new Set()
    set.add(callback)
    this.subs.set(key, set)
    if (this.timers.has(key) || this.destroyed) return
    const poll = () => {
      const now = Date.now()
      void this.getHistoryKLineData(symbol, period, now - 3600e3, now)
        .then(bars => {
          const last = bars[bars.length - 1]
          if (last) this.subs.get(key)?.forEach(cb => cb(last))
        })
        .catch(() => {})
    }
    this.connections.emit({ status: 'connected', exchange: KUCOIN_EXCHANGE, symbol })
    this.timers.set(key, setInterval(poll, 3000))
  }

  unsubscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const key = `${toKucoinSymbol(symbol)}|${toKucoinInterval(period)}`
    const set = this.subs.get(key)
    if (!set?.delete(callback) || set.size > 0) return
    this.subs.delete(key)
    const timer = this.timers.get(key)
    if (timer) { clearInterval(timer); this.timers.delete(key) }
  }

  destroy (): void {
    this.destroyed = true
    this.subs.clear()
    for (const timer of this.timers.values()) clearInterval(timer)
    this.timers.clear()
  }

  private loadMetadata (): Promise<KucoinSymbolMeta[]> {
    if (!this.metadata) {
      this.metadata = fetchJson(`${REST_BASE}/api/v1/symbols`, 'KuCoin symbols')
        .then(parseKucoinSymbols)
        .catch(err => { this.metadata = null; throw err })
    }
    return this.metadata
  }
}
