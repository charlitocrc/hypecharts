import type { KLineData } from 'klinecharts'
import { ConnectionEvents } from '../dataRecovery'
import type { Datafeed, DatafeedConfiguration, DatafeedSubscribeCallback, Period, SymbolInfo, SymbolSearchFilters, SymbolSearchResult } from '../types'
import { isCalendar } from '../aggregate'
import { parseSymbolName } from '../symbolSelect'
import { createAggregatingDatafeed } from './aggregate'
import { SECOND_PERIOD, TradeBarBuilder, barsFromTrades, isSecondIntervalText, isSecondPeriod, type TradeTick } from './tradeBars'
import { fetchJson, klineFromObj, makePeriods, parseOhlcv, rankSearch, toInterval } from './shared'

const HL_INFO_URL = 'https://api.hyperliquid.xyz/info'
const HL_WS_URL = 'wss://api.hyperliquid.xyz/ws'
export const HL_EXCHANGE = 'HYPERLIQUID'

export const HL_CANDLE_PERIODS: Period[] = makePeriods([
  [1, 'minute', '1m'], [3, 'minute', '3m'], [5, 'minute', '5m'], [15, 'minute', '15m'], [30, 'minute', '30m'],
  [1, 'hour', '1h'], [2, 'hour', '2h'], [4, 'hour', '4h'], [8, 'hour', '8h'], [12, 'hour', '12h'],
  [1, 'day', '1d'], [3, 'day', '3d'], [1, 'week', '1w'], [1, 'month', '1M']
])
export const HL_INTERVAL_PERIODS: Period[] = [SECOND_PERIOD, ...HL_CANDLE_PERIODS]
export const toHlInterval = toInterval
export const parseCandleSnapshot = parseOhlcv

export const parseHlTrade = (row: Record<string, unknown>): TradeTick | null => {
  const price = Number(row?.px), size = Number(row?.sz), time = Number(row?.time)
  return Number.isFinite(price) && Number.isFinite(time) ? { price, size, time } : null
}

export const hlSubscription = (coin: string, interval: string): Record<string, unknown> =>
  isSecondIntervalText(interval) ? { type: 'trades', coin } : { type: 'candle', coin, interval }

export interface HlMetaAsset { name: string; szDecimals?: number }

export const parseHlUniverse = (meta: unknown): HlMetaAsset[] => {
  const u = (meta as { universe?: unknown } | null)?.universe
  return Array.isArray(u)
    ? u.map((r: any) => ({ name: typeof r?.name === 'string' ? r.name : '', szDecimals: Number(r?.szDecimals) })).filter(a => a.name.length > 0)
    : []
}

export const hlPricePrecision = (szDecimals: number): number => Math.min(6, Math.max(0, 6 - szDecimals))

const symbolInfoFor = (a: HlMetaAsset): SymbolInfo => ({
  ticker: a.name, name: a.name, shortName: `${a.name}-PERP`, description: `${a.name} perpetual`,
  exchange: HL_EXCHANGE, market: 'perp', type: 'crypto', pricePrecision: hlPricePrecision(a.szDecimals ?? 2),
  volumePrecision: 2, session: '24x7', timezone: 'Etc/UTC', intervals: HL_INTERVAL_PERIODS, dataStatus: 'streaming'
})
const subKey = (s: SymbolInfo, p: Period) => `${s.ticker}|${toHlInterval(p)}`
const postInfo = (body: unknown, label: string) => fetchJson(HL_INFO_URL, label, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export class HyperliquidDatafeed implements Datafeed {
  private connections = new ConnectionEvents()
  subscribeConnection = this.connections.subscribe
  private opened = false
  private ws: WebSocket | null = null
  private subs = new Map<string, Set<DatafeedSubscribeCallback>>()
  private builders = new Map<string, TradeBarBuilder>()
  private pingTimer: ReturnType<typeof setInterval> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private destroyed = false
  private universe: Promise<HlMetaAsset[]> | null = null
  private calendar = createAggregatingDatafeed({
    getHistoryKLineData: (s, p, f, t) => this.getCandles(s, p, f, t),
    subscribe: (s, p, cb) => this.addListener(subKey(s, p), cb),
    unsubscribe: (s, p, cb) => this.removeListener(subKey(s, p), cb),
    config: async () => ({ exchanges: [], intervals: [{ multiplier: 1, timespan: 'day', text: '1d' }] })
  })

  constructor () { void this.calendar.config() }

  config (): Promise<DatafeedConfiguration> {
    return Promise.resolve({ exchanges: [{ key: HL_EXCHANGE, name: 'Hyperliquid', markets: ['perp'] }], symbolTypes: [{ key: 'crypto' }], intervals: HL_INTERVAL_PERIODS, searchDelayMs: 250 })
  }

  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
    if (filters?.exchange !== undefined && filters.exchange !== HL_EXCHANGE) return Promise.resolve([])
    return this.loadUniverse().then(u => {
      const q = query.trim().toLowerCase()
      const matched = u.filter(a => !q || a.name.toLowerCase().includes(q)).map(a => {
        const i = symbolInfoFor(a)
        return { ticker: i.ticker, symbol: i.shortName, description: i.description, exchange: HL_EXCHANGE, market: i.market, type: i.type }
      })
      return rankSearch(matched, q, r => r.ticker, filters?.limit)
    })
  }

  resolveSymbol (name: string): Promise<SymbolInfo> {
    const parsed = parseSymbolName(name)
    if (parsed.exchange !== undefined && parsed.exchange !== HL_EXCHANGE) return Promise.reject({ name, code: 'unknown_exchange' })
    const ticker = parsed.ticker.replace(/-PERP$/i, '').toLowerCase()
    return this.loadUniverse().then(u => {
      const a = u.find(c => c.name.toLowerCase() === ticker)
      return a ? symbolInfoFor(a) : Promise.reject({ name, code: 'unknown_symbol' })
    })
  }

  private loadUniverse (): Promise<HlMetaAsset[]> {
    this.universe ??= postInfo({ type: 'meta' }, 'Hyperliquid meta').then(parseHlUniverse).catch(err => { this.universe = null; throw err })
    return this.universe
  }

  async getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    if (isSecondPeriod(period)) {
      const rows = await postInfo({ type: 'recentTrades', coin: symbol.ticker }, 'Hyperliquid recentTrades')
      const trades = (Array.isArray(rows) ? rows : []).map(r => parseHlTrade(r as Record<string, unknown>)).filter((x): x is TradeTick => x !== null)
      return barsFromTrades(trades).filter(k => k.timestamp >= from && k.timestamp <= to)
    }
    if (isCalendar(period)) return this.calendar.getHistoryKLineData(symbol, period, from, to)
    return this.getCandles(symbol, period, from, to)
  }

  private async getCandles (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    const rows = await postInfo({ type: 'candleSnapshot', req: { coin: symbol.ticker, interval: toHlInterval(period), startTime: from, endTime: to } }, 'Hyperliquid history')
    return Array.isArray(rows) ? parseCandleSnapshot(rows).filter(k => k.timestamp >= from && k.timestamp <= to) : []
  }

  subscribe (s: SymbolInfo, p: Period, cb: DatafeedSubscribeCallback): void {
    isCalendar(p) ? this.calendar.subscribe(s, p, cb) : this.addListener(subKey(s, p), cb)
  }

  unsubscribe (s: SymbolInfo, p: Period, cb: DatafeedSubscribeCallback): void {
    isCalendar(p) ? this.calendar.unsubscribe(s, p, cb) : this.removeListener(subKey(s, p), cb)
  }

  private addListener (key: string, cb: DatafeedSubscribeCallback): void {
    const set = this.subs.get(key)
    if (set) { set.add(cb); return }
    this.subs.set(key, new Set([cb]))
    if (this.ws?.readyState !== WebSocket.OPEN) { this.connect(); return }
    const [coin, interval] = key.split('|')
    this.ws.send(JSON.stringify({ method: 'subscribe', subscription: hlSubscription(coin, interval) }))
  }

  private removeListener (key: string, cb: DatafeedSubscribeCallback): void {
    const set = this.subs.get(key)
    if (!set?.delete(cb) || set.size > 0) return
    this.subs.delete(key); this.builders.delete(key)
    if (this.ws?.readyState === WebSocket.OPEN) {
      const [coin, interval] = key.split('|')
      this.ws.send(JSON.stringify({ method: 'unsubscribe', subscription: hlSubscription(coin, interval) }))
    }
    if (this.subs.size === 0) this.closeWs()
  }

  destroy (): void {
    this.destroyed = true; this.connections.clear(); this.subs.clear(); this.builders.clear(); this.closeWs()
  }

  private connect (): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return
    const ws = (this.ws = new WebSocket(HL_WS_URL))
    ws.onopen = () => {
      if (this.ws !== ws || this.destroyed) return
      const status = this.opened ? 'reconnected' : 'connected'
      this.opened = true
      if (this.pingTimer) clearInterval(this.pingTimer)
      this.pingTimer = setInterval(() => { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ method: 'ping' })) }, 30000)
      this.subs.forEach((_, k) => { const [coin, interval] = k.split('|'); ws.send(JSON.stringify({ method: 'subscribe', subscription: hlSubscription(coin, interval) })) })
      this.connections.emit({ status, exchange: HL_EXCHANGE })
    }
    ws.onmessage = event => {
      if (this.ws !== ws || this.destroyed) return
      let msg: { channel?: string; data?: unknown }
      try { msg = JSON.parse(event.data) } catch { return }
      if (msg?.channel === 'trades' && Array.isArray(msg.data)) {
        for (const row of msg.data as Record<string, unknown>[]) {
          const trade = parseHlTrade(row), key = `${row?.coin}|1s`, listeners = this.subs.get(key)
          if (!trade || !listeners) continue
          const bar = (this.builders.get(key) ?? this.builders.set(key, new TradeBarBuilder()).get(key)!).push(trade)
          if (bar) listeners.forEach(l => l({ ...bar }))
        }
        return
      }
      if (msg?.channel !== 'candle' || !msg.data) return
      const d = msg.data as Record<string, unknown>, bar = klineFromObj(d)
      this.subs.get(`${d.s}|${d.i}`)?.forEach(l => l({ ...bar }))
    }
    ws.onclose = event => {
      if (this.ws !== ws) return
      if (this.pingTimer) clearInterval(this.pingTimer); this.pingTimer = null
      this.connections.emit({ status: 'disconnected', exchange: HL_EXCHANGE, cause: event })
      if (!this.destroyed && this.subs.size > 0) this.reconnectTimer = setTimeout(() => this.connect(), 2000)
    }
  }

  private closeWs (): void {
    this.opened = false
    if (this.pingTimer) clearInterval(this.pingTimer); this.pingTimer = null
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer); this.reconnectTimer = null
    if (this.ws) { this.ws.onclose = null; this.ws.close(); this.ws = null }
  }
}
