import type { KLineData } from 'klinecharts'
import { ConnectionEvents } from '../dataRecovery'
import type { Datafeed, DatafeedConfiguration, DatafeedSubscribeCallback, Period, SymbolInfo, SymbolSearchFilters, SymbolSearchResult } from '../types'
import { parseSymbolName } from '../symbolSelect'
import { SECOND_PERIOD, TradeBarBuilder, barsFromTrades, isSecondIntervalText, isSecondPeriod, type TradeTick } from './tradeBars'
import { fetchJson, klineFromObj, makePeriods, parseOhlcv, rankSearch, toInterval } from './shared'

const HISTORY_PAGE_SIZE = 500
const REST_BASE = { spot: 'https://api.binance.com', usdm: 'https://fapi.binance.com' } as const
const REST_PATH = { spot: '/api/v3/klines', usdm: '/fapi/v1/klines' } as const
const AGG_TRADES_PATH = { spot: '/api/v3/aggTrades', usdm: '/fapi/v1/aggTrades' } as const
const EXCHANGE_INFO_PATH = { spot: '/api/v3/exchangeInfo?symbolStatus=TRADING&permissions=SPOT', usdm: '/fapi/v1/exchangeInfo' } as const
const TICKER_24HR_PATH = { spot: '/api/v3/ticker/24hr?type=MINI', usdm: '/fapi/v1/ticker/24hr' } as const
const WS_BASE = { spot: 'wss://stream.binance.com:9443', usdm: 'wss://fstream.binance.com' } as const
const QUOTE_RANK: Record<string, number> = { USDT: 0, USDC: 1, FDUSD: 2, BTC: 3, ETH: 4, EUR: 5 }
const USD_QUOTES = new Set(['USDT', 'USDC', 'FDUSD', 'USD1', 'TUSD', 'DAI', 'USDP', 'BUSD'])

export type BinanceMarket = keyof typeof REST_BASE
export const BINANCE_EXCHANGE = 'BINANCE'
export const BINANCE_INTERVAL_PERIODS: Period[] = [
  SECOND_PERIOD,
  ...makePeriods([
    [1, 'minute', '1m'], [3, 'minute', '3m'], [5, 'minute', '5m'], [15, 'minute', '15m'], [30, 'minute', '30m'],
    [1, 'hour', '1h'], [2, 'hour', '2h'], [4, 'hour', '4h'], [6, 'hour', '6h'], [8, 'hour', '8h'], [12, 'hour', '12h'],
    [1, 'day', '1d'], [3, 'day', '3d'], [1, 'week', '1w'], [1, 'month', '1M']
  ])
]
export const toBinanceInterval = toInterval
export const parseKlines = parseOhlcv

export const toBinanceSymbol = (symbol: SymbolInfo, _market: BinanceMarket = 'spot'): string =>
  symbol.ticker.includes('/') ? symbol.ticker.replace('/', '')
    : (symbol.priceCurrency && symbol.ticker.endsWith(symbol.priceCurrency)) || symbol.ticker.endsWith('USDT') || symbol.ticker.endsWith('USDC')
      ? symbol.ticker : `${symbol.ticker}USDT`

export const parseTradeMessage = (msg: Record<string, unknown>): TradeTick | null => {
  const price = Number(msg?.p), size = Number(msg?.q), time = Number(msg?.T)
  return Number.isFinite(price) && Number.isFinite(time) ? { price, size, time } : null
}

export const parseAggTrades = (rows: unknown[]): TradeTick[] =>
  rows.map(r => parseTradeMessage({ p: (r as unknown[])[4], q: (r as unknown[])[5], T: (r as unknown[])[6] })).filter((x): x is TradeTick => x !== null)

export const binanceStreamName = (symbol: string, interval: string, market: BinanceMarket = 'spot'): string =>
  `${symbol.toLowerCase()}@${isSecondIntervalText(interval) ? (market === 'spot' ? 'trade' : 'aggTrade') : `kline_${interval}`}`

export const precisionFromStep = (step: string): number => {
  const s = String(step).replace(/0+$/, ''), dot = s.indexOf('.')
  return dot === -1 ? 0 : s.length - dot - 1
}

export interface BinanceSymbolMeta {
  ticker: string; base: string; quote: string; pricePrecision: number; volumePrecision: number; minPriceDelta: number; volume24h?: number
}

export function parseExchangeInfo (info: unknown, market: BinanceMarket): BinanceSymbolMeta[] {
  const symbols = (info as { symbols?: unknown } | null)?.symbols
  if (!Array.isArray(symbols)) return []
  const out: BinanceSymbolMeta[] = []
  for (const raw of symbols as any[]) {
    if (raw?.status !== 'TRADING' || typeof raw.symbol !== 'string') continue
    if (market === 'spot' && raw.isSpotTradingAllowed === false) continue
    if (market === 'usdm' && raw.contractType !== undefined && raw.contractType !== 'PERPETUAL') continue
    const fs = Array.isArray(raw.filters) ? raw.filters : []
    const tick = fs.find((f: any) => f?.filterType === 'PRICE_FILTER')?.tickSize
    const step = fs.find((f: any) => f?.filterType === 'LOT_SIZE')?.stepSize
    out.push({
      ticker: raw.symbol, base: typeof raw.baseAsset === 'string' ? raw.baseAsset : '', quote: typeof raw.quoteAsset === 'string' ? raw.quoteAsset : '',
      pricePrecision: precisionFromStep(typeof tick === 'string' ? tick : '0.01'),
      volumePrecision: precisionFromStep(typeof step === 'string' ? step : '0.001'),
      minPriceDelta: Number(typeof tick === 'string' ? tick : 0.01)
    })
  }
  return out.sort((a, b) => a.ticker.localeCompare(b.ticker))
}

export class BinanceDatafeed implements Datafeed {
  private connections = new ConnectionEvents()
  subscribeConnection = this.connections.subscribe
  private reconnecting = new Set<string>()
  private subscriptionSymbols = new Map<string, SymbolInfo>()
  private sockets = new Map<string, WebSocket>()
  private retries = new Map<string, ReturnType<typeof setTimeout>>()
  private subs = new Map<string, Set<DatafeedSubscribeCallback>>()
  private builders = new Map<string, TradeBarBuilder>()
  private destroyed = false
  private metadata: Promise<BinanceSymbolMeta[]> | null = null

  constructor (private market: BinanceMarket = 'spot') {}

  config (): Promise<DatafeedConfiguration> {
    const marketKey = this.market === 'usdm' ? 'perp' : 'spot'
    return Promise.resolve({ exchanges: [{ key: BINANCE_EXCHANGE, name: 'Binance', markets: [marketKey] }], symbolTypes: [{ key: marketKey }], intervals: BINANCE_INTERVAL_PERIODS, searchDelayMs: 250 })
  }

  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
    if (filters?.exchange !== undefined && filters.exchange.toUpperCase() !== BINANCE_EXCHANGE) return Promise.resolve([])
    const marketKey = this.market === 'usdm' ? 'perp' : 'spot'
    const mFilter = (filters?.market ?? filters?.type)?.toLowerCase()
    if (mFilter && mFilter !== 'crypto' && mFilter !== marketKey && mFilter !== this.market) return Promise.resolve([])
    const subFilter = filters?.subcategory?.toLowerCase()
    return this.loadMetadata().then(meta => {
      const q = query.trim().toLowerCase()
      const matched = meta
        .filter(m => (!subFilter || m.quote.toLowerCase() === subFilter) && (!q || m.ticker.toLowerCase().includes(q) || m.base.toLowerCase().includes(q)))
        .sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0) || (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9) || a.ticker.localeCompare(b.ticker))
        .map(m => ({ ticker: m.ticker, symbol: `${m.base}/${m.quote}`, description: `${m.base} / ${m.quote}`, exchange: BINANCE_EXCHANGE, market: marketKey, type: marketKey, subcategory: m.quote, volume24h: m.volume24h }))
      return rankSearch(matched, q, r => r.ticker, filters?.limit)
    })
  }

  resolveSymbol (name: string): Promise<SymbolInfo> {
    const parsed = parseSymbolName(name)
    if (parsed.exchange !== undefined && parsed.exchange !== BINANCE_EXCHANGE) return Promise.reject({ name, code: 'unknown_exchange' })
    const upper = parsed.ticker.toUpperCase()
    return this.loadMetadata().then(list => {
      const m = list.find(c => c.ticker === upper)
        ?? list.filter(c => c.base === upper).sort((a, b) => (QUOTE_RANK[a.quote] ?? 9) - (QUOTE_RANK[b.quote] ?? 9))[0]
      if (!m) return Promise.reject({ name, code: 'unknown_symbol' })
      return {
        ticker: m.ticker, name: `${m.base}/${m.quote}`, shortName: m.base, description: `${m.base} / ${m.quote}`,
        exchange: BINANCE_EXCHANGE, market: this.market, type: 'crypto', pricePrecision: m.pricePrecision,
        volumePrecision: m.volumePrecision, priceCurrency: m.quote, minPriceDelta: m.minPriceDelta,
        session: '24x7', timezone: 'Etc/UTC', intervals: BINANCE_INTERVAL_PERIODS, dataStatus: 'streaming'
      }
    })
  }

  private loadMetadata (): Promise<BinanceSymbolMeta[]> {
    this.metadata ??= Promise.all([
      fetchJson(`${REST_BASE[this.market]}${EXCHANGE_INFO_PATH[this.market]}`, 'Binance exchangeInfo'),
      fetchJson(`${REST_BASE[this.market]}${TICKER_24HR_PATH[this.market]}`, 'Binance 24hr').catch(() => [])
    ]).then(([info, tickers]) => {
      const vol = new Map<string, number>()
      if (Array.isArray(tickers)) {
        for (const t of tickers as any[]) {
          const qv = Number(t?.quoteVolume)
          if (typeof t?.symbol === 'string' && Number.isFinite(qv)) vol.set(t.symbol, qv)
        }
      }
      return parseExchangeInfo(info, this.market).map(m => ({ ...m, volume24h: USD_QUOTES.has(m.quote) ? vol.get(m.ticker) : undefined }))
    }).catch(err => { this.metadata = null; throw err })
    return this.metadata
  }

  async getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    const pair = toBinanceSymbol(symbol, this.market)
    if (isSecondPeriod(period)) {
      if (this.market === 'spot') {
        const rows = await fetchJson(`${REST_BASE.spot}${REST_PATH.spot}?symbol=${pair}&interval=1s&startTime=${from}&endTime=${to}&limit=500`, 'Binance history')
        return Array.isArray(rows) ? parseKlines(rows) : []
      }
      const rows = await fetchJson(`${REST_BASE.usdm}${AGG_TRADES_PATH.usdm}?symbol=${pair}&limit=1000`, 'Binance aggTrades')
      return barsFromTrades(Array.isArray(rows) ? parseAggTrades(rows) : []).filter(k => k.timestamp >= from && k.timestamp <= to)
    }
    const bars: KLineData[] = []
    let startTime = from
    while (true) {
      const rows = await fetchJson(`${REST_BASE[this.market]}${REST_PATH[this.market]}?symbol=${pair}&interval=${toBinanceInterval(period)}&startTime=${startTime}&endTime=${to}&limit=${HISTORY_PAGE_SIZE}`, 'Binance history')
      if (!Array.isArray(rows)) return bars
      const page = parseKlines(rows)
      bars.push(...page)
      if (page.length < HISTORY_PAGE_SIZE) return bars
      startTime = page[page.length - 1].timestamp + 1
    }
  }

  subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const key = `${toBinanceSymbol(symbol, this.market)}|${toBinanceInterval(period)}`
    const set = this.subs.get(key)
    if (set) { set.add(callback); return }
    this.subscriptionSymbols.set(key, { ...symbol })
    this.subs.set(key, new Set([callback]))
    this.connect(key)
  }

  unsubscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const key = `${toBinanceSymbol(symbol, this.market)}|${toBinanceInterval(period)}`
    const set = this.subs.get(key)
    if (!set?.delete(callback) || set.size > 0) return
    this.subs.delete(key); this.subscriptionSymbols.delete(key); this.reconnecting.delete(key); this.builders.delete(key)
    const retry = this.retries.get(key)
    if (retry) { clearTimeout(retry); this.retries.delete(key) }
    const ws = this.sockets.get(key)
    if (ws) { ws.onclose = null; ws.close(); this.sockets.delete(key) }
  }

  destroy (): void {
    this.destroyed = true; this.connections.clear(); this.subscriptionSymbols.clear(); this.reconnecting.clear()
    this.retries.forEach(clearTimeout); this.retries.clear(); this.subs.clear(); this.builders.clear()
    this.sockets.forEach(ws => { ws.onclose = null; ws.close() }); this.sockets.clear()
  }

  private connect (key: string): void {
    if (this.sockets.get(key)?.readyState === WebSocket.OPEN) return
    const [symbol, interval] = key.split('|')
    const ws = new WebSocket(`${WS_BASE[this.market]}/ws/${binanceStreamName(symbol, interval, this.market)}`)
    this.sockets.set(key, ws)
    if (isSecondIntervalText(interval) && !this.builders.has(key)) this.builders.set(key, new TradeBarBuilder())
    ws.onopen = () => {
      if (this.sockets.get(key) !== ws || this.destroyed) return
      this.connections.emit({ status: this.reconnecting.delete(key) ? 'reconnected' : 'connected', symbol: this.subscriptionSymbols.get(key) })
    }
    ws.onmessage = event => {
      if (this.sockets.get(key) !== ws || this.destroyed) return
      let msg: Record<string, unknown>
      try { msg = JSON.parse(event.data) } catch { return }
      if (msg?.e === 'trade' || msg?.e === 'aggTrade') {
        const builder = this.builders.get(key), listeners = this.subs.get(key), tick = parseTradeMessage(msg)
        const bar = builder && listeners && tick ? builder.push(tick) : null
        if (bar) listeners!.forEach(l => l({ ...bar }))
        return
      }
      if (msg?.e !== 'kline' || !msg.k) return
      const bar = klineFromObj(msg.k as Record<string, unknown>)
      this.subs.get(key)?.forEach(l => l({ ...bar }))
    }
    ws.onclose = event => {
      if (this.sockets.get(key) !== ws) return
      this.sockets.delete(key)
      if (this.destroyed || !this.subs.has(key)) return
      this.reconnecting.add(key)
      this.connections.emit({ status: 'disconnected', symbol: this.subscriptionSymbols.get(key), cause: event })
      this.retries.set(key, setTimeout(() => this.connect(key), 2000))
    }
  }
}
