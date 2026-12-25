import type { KLineData } from 'klinecharts'
import { bucketStart } from '../aggregate'
import { ConnectionEvents } from '../dataRecovery'
import type { Datafeed, DatafeedConfiguration, DatafeedSubscribeCallback, Period, SymbolInfo, SymbolSearchFilters, SymbolSearchResult } from '../types'
import { parseSymbolName } from '../symbolSelect'
import { fetchJson, makePeriods, rankSearch } from './shared'

const REST_BASE = 'https://mainnet.zklighter.elliot.ai'
const WS_URL = 'wss://mainnet.zklighter.elliot.ai/stream'

export const LIGHTER_EXCHANGE = 'LIGHTER'
export const LIGHTER_INTERVAL_PERIODS: Period[] = makePeriods([
  [1, 'minute', '1m'], [5, 'minute', '5m'], [15, 'minute', '15m'], [30, 'minute', '30m'],
  [1, 'hour', '1h'], [4, 'hour', '4h'], [12, 'hour', '12h'], [1, 'day', '1d']
])

export function toLighterResolution (p: Period): string {
  if (p.timespan === 'minute') return `${p.multiplier}m`
  if (p.timespan === 'hour') return `${p.multiplier}h`
  if (p.timespan === 'day') return '1d'
  return '15m'
}

export interface LighterMarketMeta {
  marketId: number
  ticker: string
  marketType: 'perp' | 'spot'
  pricePrecision: number
  volumePrecision: number
  volume24h?: number
}

export function parseLighterMarkets (payload: unknown): LighterMarketMeta[] {
  const root = payload as { order_book_details?: unknown; spot_order_book_details?: unknown } | null
  const perpList = Array.isArray(root?.order_book_details) ? root!.order_book_details : []
  const spotList = Array.isArray(root?.spot_order_book_details) ? root!.spot_order_book_details : []
  const out: LighterMarketMeta[] = []
  for (const [list, fallbackType] of [[perpList, 'perp'], [spotList, 'spot']] as const) {
    for (const raw of list as any[]) {
      const marketId = Number(raw?.market_id)
      if (!Number.isInteger(marketId) || typeof raw?.symbol !== 'string') continue
      const vol = Number(raw?.daily_quote_token_volume ?? raw?.daily_base_token_volume)
      out.push({
        marketId,
        ticker: raw.symbol.toUpperCase(),
        marketType: raw.market_type === 'spot' ? 'spot' : fallbackType,
        pricePrecision: typeof raw.price_decimals === 'number' ? raw.price_decimals : 2,
        volumePrecision: typeof raw.size_decimals === 'number' ? raw.size_decimals : 4,
        ...(Number.isFinite(vol) ? { volume24h: vol } : {})
      })
    }
  }
  return out.sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0) || a.ticker.localeCompare(b.ticker))
}

/** Lighter `/api/v1/candles` returns `{ c: [{ t, o, h, l, c, v }] }` or `{ candlesticks: [...] }`. */
export function parseLighterCandles (payload: unknown): KLineData[] {
  const root = payload as { c?: unknown; candlesticks?: unknown; candles?: unknown } | null
  const rows = Array.isArray(root?.c)
    ? root!.c
    : Array.isArray(root?.candlesticks)
      ? root!.candlesticks
      : Array.isArray(root?.candles)
        ? root!.candles
        : []
  return (rows as Array<Record<string, unknown>>)
    .map(r => {
      const rawTs = Number(r.t ?? r.timestamp)
      const timestamp = rawTs < 1e12 ? rawTs * 1000 : rawTs
      return {
        timestamp,
        open: Number(r.o ?? r.open),
        high: Number(r.h ?? r.high),
        low: Number(r.l ?? r.low),
        close: Number(r.c ?? r.close),
        volume: Number(r.v ?? r.volume0 ?? r.volume ?? 0)
      }
    })
    .filter(k => Number.isFinite(k.timestamp) && Number.isFinite(k.close))
    .sort((a, b) => a.timestamp - b.timestamp)
}

export class LighterDatafeed implements Datafeed {
  private connections = new ConnectionEvents()
  subscribeConnection = this.connections.subscribe
  private sockets = new Map<string, WebSocket>()
  private retries = new Map<string, ReturnType<typeof setTimeout>>()
  private subs = new Map<string, Set<DatafeedSubscribeCallback>>()
  private activeBars = new Map<string, KLineData>()
  private destroyed = false
  private metadata: Promise<LighterMarketMeta[]> | null = null

  config (): Promise<DatafeedConfiguration> {
    return Promise.resolve({
      exchanges: [{ key: LIGHTER_EXCHANGE, name: 'Lighter', markets: ['perp', 'spot'] }],
      symbolTypes: [{ key: 'perp' }, { key: 'spot' }],
      intervals: LIGHTER_INTERVAL_PERIODS,
      searchDelayMs: 250
    })
  }

  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
    if (filters?.exchange !== undefined && filters.exchange.toUpperCase() !== LIGHTER_EXCHANGE) return Promise.resolve([])
    const mFilter = (filters?.market ?? filters?.type)?.toLowerCase()
    return this.loadMetadata().then(meta => {
      const q = query.trim().toLowerCase()
      const matched = meta
        .filter(m => (!mFilter || mFilter === 'crypto' || mFilter === m.marketType) && (!q || m.ticker.toLowerCase().includes(q)))
        .map(m => ({
          ticker: m.ticker,
          symbol: m.marketType === 'perp' ? `${m.ticker}-PERP` : m.ticker,
          description: `Lighter ${m.ticker} ${m.marketType === 'perp' ? 'Perpetual' : 'Spot'}`,
          exchange: LIGHTER_EXCHANGE,
          market: m.marketType,
          type: m.marketType,
          volume24h: m.volume24h
        }))
      return rankSearch(matched, q, r => r.ticker, filters?.limit)
    })
  }

  resolveSymbol (name: string): Promise<SymbolInfo> {
    const parsed = parseSymbolName(name)
    if (parsed.exchange !== undefined && parsed.exchange !== LIGHTER_EXCHANGE) return Promise.reject({ name, code: 'unknown_exchange' })
    const upper = parsed.ticker.toUpperCase().replace(/-PERP$/i, '').replace(/USDT?$/i, '')
    return this.loadMetadata().then(list => {
      const m = list.find(c => c.ticker === parsed.ticker.toUpperCase()) ?? list.find(c => c.ticker === upper)
      if (!m) return Promise.reject({ name, code: 'unknown_symbol' })
      return {
        ticker: m.ticker,
        name: m.marketType === 'perp' ? `${m.ticker}-PERP` : m.ticker,
        shortName: m.ticker,
        exchange: LIGHTER_EXCHANGE,
        market: m.marketType,
        type: m.marketType,
        priceCurrency: 'USD',
        pricePrecision: m.pricePrecision,
        volumePrecision: m.volumePrecision,
        minPriceDelta: 10 ** -m.pricePrecision,
        intervals: LIGHTER_INTERVAL_PERIODS
      }
    })
  }

  async getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    const market = await this.findMarket(symbol)
    if (!market) return []
    const res = toLighterResolution(period)
    const url = `${REST_BASE}/api/v1/candles?market_id=${market.marketId}&resolution=${res}&start_timestamp=${Math.floor(from)}&end_timestamp=${Math.floor(to)}&count_back=500`
    const json = await fetchJson(url, 'Lighter candles')
    const bars = parseLighterCandles(json)
    if (bars.length) this.activeBars.set(`${market.marketId}|${period.text}`, { ...bars[bars.length - 1] })
    return bars
  }

  subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    void this.findMarket(symbol).then(market => {
      if (!market || this.destroyed) return
      const key = `${market.marketId}|${period.text}`
      const set = this.subs.get(key) ?? new Set()
      set.add(callback)
      this.subs.set(key, set)
      if (!this.sockets.has(key)) this.openSocket(key, market.marketId, period, symbol)
    }).catch(() => {})
  }

  unsubscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    void this.findMarket(symbol).then(market => {
      if (!market) return
      const key = `${market.marketId}|${period.text}`
      const set = this.subs.get(key)
      if (!set?.delete(callback) || set.size > 0) return
      this.subs.delete(key)
      this.activeBars.delete(key)
      this.closeSocket(key)
    }).catch(() => {})
  }

  destroy (): void {
    this.destroyed = true
    this.subs.clear()
    this.activeBars.clear()
    for (const key of [...this.sockets.keys(), ...this.retries.keys()]) this.closeSocket(key)
  }

  private openSocket (key: string, marketId: number, period: Period, symbol: SymbolInfo): void {
    if (this.destroyed || typeof WebSocket === 'undefined') return
    const ws = new WebSocket(WS_URL)
    this.sockets.set(key, ws)
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'subscribe', channel: `trade/${marketId}` }))
      this.connections.emit({ status: 'connected', exchange: LIGHTER_EXCHANGE, symbol })
    }
    ws.onmessage = e => {
      try {
        const msg = JSON.parse(String(e.data))
        const trades = Array.isArray(msg?.trades) ? msg.trades : []
        for (const tr of trades) {
          const price = Number(tr?.price), size = Number(tr?.size ?? 0)
          const rawTs = Number(tr?.timestamp ?? Date.now())
          const ts = rawTs < 1e12 ? rawTs * 1000 : rawTs
          if (!Number.isFinite(price) || !Number.isFinite(ts)) continue
          const openTs = bucketStart(ts, period)
          const prev = this.activeBars.get(key)
          const next: KLineData = prev && prev.timestamp === openTs
            ? { ...prev, high: Math.max(prev.high, price), low: Math.min(prev.low, price), close: price, volume: (prev.volume ?? 0) + (Number.isFinite(size) ? size : 0) }
            : { timestamp: openTs, open: price, high: price, low: price, close: price, volume: Number.isFinite(size) ? size : 0 }
          this.activeBars.set(key, next)
          this.subs.get(key)?.forEach(cb => cb({ ...next }))
        }
      } catch {}
    }
    ws.onclose = () => {
      this.sockets.delete(key)
      if (this.destroyed || !this.subs.has(key)) return
      this.connections.emit({ status: 'disconnected', exchange: LIGHTER_EXCHANGE, symbol })
      const retry = setTimeout(() => { this.retries.delete(key); if (this.subs.has(key)) this.openSocket(key, marketId, period, symbol) }, 2000)
      this.retries.set(key, retry)
    }
  }

  private closeSocket (key: string): void {
    const retry = this.retries.get(key)
    if (retry) { clearTimeout(retry); this.retries.delete(key) }
    const ws = this.sockets.get(key)
    if (ws) { this.sockets.delete(key); try { ws.close() } catch {} }
  }

  private async findMarket (symbol: SymbolInfo): Promise<LighterMarketMeta | undefined> {
    const list = await this.loadMetadata()
    const raw = symbol.ticker.toUpperCase()
    const clean = raw.replace(/-PERP$/i, '').replace(/USDT?$/i, '')
    return list.find(m => m.ticker === raw) ?? list.find(m => m.ticker === clean)
  }

  private loadMetadata (): Promise<LighterMarketMeta[]> {
    if (!this.metadata) {
      this.metadata = fetchJson(`${REST_BASE}/api/v1/orderBookDetails`, 'Lighter orderBookDetails')
        .then(parseLighterMarkets)
        .catch(err => { this.metadata = null; throw err })
    }
    return this.metadata
  }
}
