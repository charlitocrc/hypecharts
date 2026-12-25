/**
 * Demo feed wiring: one composite datafeed over every reachable venue, so the
 * chart is built once and symbol switches are just `setSymbol('VENUE:SYMBOL')`.
 * Each venue is probed once; the initial workspace waits only for its venues.
 * A venue that fails the probe (geo-block, offline)
 * is left out of the routes and surfaced to the UI. If nothing is reachable the
 * page falls back to a synthetic random walk routed under HYPERLIQUID keys.
 */
import type { KLineData } from 'klinecharts'
import { bucketEnd, bucketStart } from '../../src/aggregate'
import { BinanceDatafeed } from '../../src/datafeeds/binance'
import { BybitDatafeed } from '../../src/datafeeds/bybit'
import { CoinbaseDatafeed } from '../../src/datafeeds/coinbase'
import { DydxDatafeed } from '../../src/datafeeds/dydx'
import { HyperliquidDatafeed } from '../../src/datafeeds/hyperliquid'
import { KrakenDatafeed } from '../../src/datafeeds/kraken'
import { KucoinDatafeed } from '../../src/datafeeds/kucoin'
import { LighterDatafeed } from '../../src/datafeeds/lighter'
import { OkxDatafeed } from '../../src/datafeeds/okx'
import { createAggregatingDatafeed } from '../../src/datafeeds/aggregate'
import { createCompositeDatafeed } from '../../src/datafeeds/composite'
import type { Datafeed } from '../../src/types'
import type { DatafeedSubscribeCallback, Period, SymbolInfo } from '../../src/types'

/** Custom intervals served by client-side aggregation (UX-002). */
export const DEMO_CUSTOM_PERIODS: Period[] = [
  { multiplier: 2, timespan: 'minute', text: '2m' },
  { multiplier: 3, timespan: 'minute', text: '3m' },
  { multiplier: 12, timespan: 'hour', text: '12h' }
]

export interface DemoFeedStatus {
  /** Venue keys with a live route, e.g. ['HYPERLIQUID', 'BINANCE']. */
  venues: string[]
  label: string
}

export interface DemoFeed extends DemoFeedStatus {
  datafeed: Datafeed
  /** Final availability, including venues not needed by the initial workspace. */
  discoveryComplete: Promise<DemoFeedStatus>
}

async function probe (url: string, init: RequestInit = {}, timeoutMs = 2000): Promise<boolean> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    if (!response.ok) return false
    await response.json()
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
  }
}

const HL_INFO_URL = 'https://api.hyperliquid.xyz/info'

const hlProbe = () => probe(HL_INFO_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    type: 'candleSnapshot',
    req: { coin: 'BTC', interval: '15m', startTime: Date.now() - 3600e3, endTime: Date.now() }
  })
})

const binanceProbe = () => probe(
  `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=15m&startTime=${Date.now() - 3600e3}&endTime=${Date.now()}&limit=1`
)

const binanceFuturesProbe = () => probe(
  `https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=15m&startTime=${Date.now() - 3600e3}&endTime=${Date.now()}&limit=1`
)

const bybitProbe = () => probe(
  `https://api.bybit.com/v5/market/kline?category=linear&symbol=BTCUSDT&interval=15&limit=1`
)

const okxProbe = () => probe(
  `https://www.okx.com/api/v5/market/candles?instId=BTC-USDT&bar=15m&limit=1`
)

const coinbaseProbe = () => probe(
  `https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=900`
)

const krakenProbe = () => probe(
  `https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=15`
)

const kucoinProbe = () => probe(
  `https://api.kucoin.com/api/v1/market/candles?symbol=BTC-USDT&type=15min&startAt=${Math.floor(Date.now() / 1000) - 3600}&endAt=${Math.floor(Date.now() / 1000)}`
)

const dydxProbe = () => probe(
  `https://indexer.dydx.trade/v4/candles/perpetualMarkets/BTC-USD?resolution=15MIN&limit=1`
)

const lighterProbe = () => probe(
  `https://mainnet.zklighter.elliot.ai/api/v1/orderBookDetails?market_id=0`
)

/**
 * Wrap a Datafeed under a distinct exchange key so Binance Spot (`BINANCE`) and
 * Binance USDT-M Perpetuals (`BINANCE_FUTURES`) coexist cleanly in one composite feed.
 */
export function aliasExchange (feed: Datafeed, fromKey: string, toKey: string, displayName: string): Datafeed {
  const toUpper = toKey.toUpperCase()
  const fromUpper = fromKey.toUpperCase()
  const toInnerSymbol = (symbol: SymbolInfo): SymbolInfo =>
    symbol.exchange?.toUpperCase() === toUpper ? { ...symbol, exchange: fromUpper } : symbol
  const toOuterSymbol = (symbol: SymbolInfo): SymbolInfo =>
    ({ ...symbol, exchange: toUpper })

  return {
    getHistoryKLineData: (symbol, period, from, to) =>
      feed.getHistoryKLineData(toInnerSymbol(symbol), period, from, to),
    subscribe: (symbol, period, cb) =>
      feed.subscribe(toInnerSymbol(symbol), period, cb),
    unsubscribe: (symbol, period, cb) =>
      feed.unsubscribe(toInnerSymbol(symbol), period, cb),
    subscribeConnection: feed.subscribeConnection
      ? listener => feed.subscribeConnection!(listener)
      : undefined,
    config: feed.config
      ? async () => {
        const cfg = await feed.config!()
        return {
          ...cfg,
          exchanges: cfg.exchanges.map(ex =>
            ex.key.toUpperCase() === fromUpper ? { ...ex, key: toUpper, name: displayName } : ex
          )
        }
      }
      : undefined,
    searchSymbols: feed.searchSymbols
      ? async (query, filters) => {
        if (filters?.exchange !== undefined && filters.exchange.toUpperCase() !== toUpper) return []
        const innerFilters = filters?.exchange !== undefined ? { ...filters, exchange: fromUpper } : filters
        const items = await feed.searchSymbols!(query, innerFilters)
        return items.map(item => ({ ...item, exchange: toUpper }))
      }
      : undefined,
    resolveSymbol: feed.resolveSymbol
      ? async name => {
        const colon = name.indexOf(':')
        const innerName = colon >= 0 && name.slice(0, colon).toUpperCase() === toUpper
          ? `${fromUpper}:${name.slice(colon + 1)}`
          : name
        const resolved = await feed.resolveSymbol!(innerName)
        return toOuterSymbol(resolved)
      }
      : undefined
  }
}

export interface DemoFeedOptions {
  /** Include Binance USDT-M Perpetuals alongside Hyperliquid and Binance Spot. */
  includeBinanceFutures?: boolean
  /** Include Tier 1 exchanges (Bybit, OKX, Coinbase, Kraken). */
  includeTier1?: boolean
}

const VENUE_DISPLAY: Record<string, string> = {
  HYPERLIQUID: 'Hyperliquid',
  BINANCE: 'Binance Spot',
  BINANCE_FUTURES: 'Binance Futures',
  BYBIT: 'Bybit',
  OKX: 'OKX',
  COINBASE: 'Coinbase',
  KRAKEN: 'Kraken',
  KUCOIN: 'KuCoin',
  DYDX: 'dYdX',
  LIGHTER: 'Lighter'
}

export async function createDemoFeed (
  requiredVenues: string[] = ['HYPERLIQUID'],
  options: DemoFeedOptions = {}
): Promise<DemoFeed> {
  const includeFutures = options.includeBinanceFutures === true
  const includeTier1 = options.includeTier1 === true
  const composite = createCompositeDatafeed()
  const available = new Set<string>()
  const venueOrder = [
    'HYPERLIQUID',
    'BINANCE',
    ...(includeFutures ? ['BINANCE_FUTURES'] : []),
    ...(includeTier1 ? ['BYBIT', 'OKX', 'COINBASE', 'KRAKEN', 'KUCOIN', 'DYDX', 'LIGHTER'] : [])
  ]
  const probeRunners: Record<string, () => Promise<boolean>> = {
    HYPERLIQUID: () => hlProbe().then(ok => {
      if (ok) { composite.addRoute({ feed: new HyperliquidDatafeed(), exchanges: ['HYPERLIQUID'] }); available.add('HYPERLIQUID') }
      return ok
    }),
    BINANCE: () => binanceProbe().then(ok => {
      if (ok) { composite.addRoute({ feed: new BinanceDatafeed('spot'), exchanges: ['BINANCE'] }); available.add('BINANCE') }
      return ok
    }),
    BINANCE_FUTURES: () => binanceFuturesProbe().then(ok => {
      if (ok) {
        const futures = aliasExchange(new BinanceDatafeed('usdm'), 'BINANCE', 'BINANCE_FUTURES', 'Binance Futures')
        composite.addRoute({ feed: futures, exchanges: ['BINANCE_FUTURES'] })
        available.add('BINANCE_FUTURES')
      }
      return ok
    }),
    BYBIT: () => bybitProbe().then(ok => {
      if (ok) { composite.addRoute({ feed: new BybitDatafeed('linear'), exchanges: ['BYBIT'] }); available.add('BYBIT') }
      return ok
    }),
    OKX: () => okxProbe().then(ok => {
      if (ok) { composite.addRoute({ feed: new OkxDatafeed('SPOT'), exchanges: ['OKX'] }); available.add('OKX') }
      return ok
    }),
    COINBASE: () => coinbaseProbe().then(ok => {
      if (ok) { composite.addRoute({ feed: new CoinbaseDatafeed(), exchanges: ['COINBASE'] }); available.add('COINBASE') }
      return ok
    }),
    KRAKEN: () => krakenProbe().then(ok => {
      if (ok) { composite.addRoute({ feed: new KrakenDatafeed(), exchanges: ['KRAKEN'] }); available.add('KRAKEN') }
      return ok
    }),
    KUCOIN: () => kucoinProbe().then(ok => {
      if (ok) { composite.addRoute({ feed: new KucoinDatafeed(), exchanges: ['KUCOIN'] }); available.add('KUCOIN') }
      return ok
    }),
    DYDX: () => dydxProbe().then(ok => {
      if (ok) { composite.addRoute({ feed: new DydxDatafeed(), exchanges: ['DYDX'] }); available.add('DYDX') }
      return ok
    }),
    LIGHTER: () => lighterProbe().then(ok => {
      if (ok) { composite.addRoute({ feed: new LighterDatafeed(), exchanges: ['LIGHTER'] }); available.add('LIGHTER') }
      return ok
    })
  }
  const probes = new Map<string, Promise<boolean>>()
  const ensureProbe = (venue: string): Promise<boolean> => {
    const existing = probes.get(venue)
    if (existing) return existing
    const runner = probeRunners[venue]
    const p = runner ? runner() : Promise.resolve(false)
    probes.set(venue, p)
    return p
  }
  const status = (): DemoFeedStatus => {
    const venues = venueOrder.filter(venue => available.has(venue))
    return { venues, label: venues.length
      ? `LIVE · ${venues.map(venue => includeFutures ? VENUE_DISPLAY[venue] : (venue === 'HYPERLIQUID' ? 'Hyperliquid' : 'Binance')).join(' + ')}`
      : 'SIMULATED · venues unreachable' }
  }

  // Probe required venues immediately so the primary chart mounts with zero contention.
  const required = [...new Set((requiredVenues.length ? requiredVenues : ['HYPERLIQUID']).map(v => v.toUpperCase()))]
  const ready = await Promise.all(required.map(ensureProbe))

  // Stagger secondary venue probes slightly after initial chart boot so they never compete with initial candle history.
  const remainingVenues = venueOrder.filter(v => !probes.has(v))
  const startRemaining = () => Promise.all(remainingVenues.map(ensureProbe))
  const discoveryComplete = (ready.some(ok => !ok)
    ? startRemaining()
    : new Promise<boolean[]>(resolve => {
        setTimeout(() => { void startRemaining().then(resolve) }, 350)
      })
  ).then(status)

  if (ready.some(ok => !ok)) await discoveryComplete

  if (available.size > 0) {
    const completeFeed: Datafeed = {
      ...composite,
      // Never block chart mount on slow/geo-blocked secondary exchange probes.
      config: async () => composite.config(),
      searchSymbols: async (query, filters) => {
        if (filters?.exchange) {
          await ensureProbe(filters.exchange.toUpperCase())
          return composite.searchSymbols(query, filters)
        }
        return composite.searchSymbols(query, filters)
      },
      resolveSymbol: async name => {
        const venue = name.split(':')[0].toUpperCase()
        await ensureProbe(venue)
        return composite.resolveSymbol(name)
      }
    }
    return {
      // UX-002: the aggregator layers custom intervals (2m/3m/12h plus anything
      // built in the period menu) over the composite's native series.
      datafeed: createAggregatingDatafeed(completeFeed, { customPeriods: DEMO_CUSTOM_PERIODS }),
      ...status(), discoveryComplete
    }
  }
  return {
    datafeed: createAggregatingDatafeed(
      createCompositeDatafeed([{
        feed: new SyntheticDatafeed(),
        exchanges: venueOrder
      }]),
      { customPeriods: DEMO_CUSTOM_PERIODS }
    ),
    venues: [],
    label: 'SIMULATED · venues unreachable', discoveryComplete
  }
}

/** Composite feed with every built-in exchange enabled (Hyperliquid, Binance, Bybit, OKX, Coinbase, Kraken). */
export const createSuperchartsFeed = (requiredVenues: string[] = ['HYPERLIQUID']): Promise<DemoFeed> =>
  createDemoFeed(requiredVenues, { includeBinanceFutures: true, includeTier1: true })

/* ---------------- offline random-walk fallback ---------------- */

interface SyntheticSeries {
  bars: KLineData[]
  period: Period
  rng: () => number
}

function hashSeed (text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32 (seed: number): () => number {
  let a = seed
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const BASE_PRICES: Record<string, number> = {
  BTC: 68000, ETH: 3200, SOL: 165, DOGE: 0.16, XRP: 0.6
}

/** Random-walk feed so the demo always works, online or not. */
export class SyntheticDatafeed implements Datafeed {
  private series = new Map<string, SyntheticSeries>()
  private timers = new Map<string, ReturnType<typeof setInterval>>()
  private subs = new Map<string, Set<DatafeedSubscribeCallback>>()

  private ensure (symbol: SymbolInfo, period: Period): SyntheticSeries {
    const key = `${symbol.ticker}|${period.text}`
    let entry = this.series.get(key)
    if (entry) return entry

    const rng = mulberry32(hashSeed(key))
    const base = BASE_PRICES[symbol.ticker] ?? 100
    const vol = 0.004

    const count = 2000
    const opens = [bucketStart(Date.now(), period)]
    while (opens.length < count) opens.unshift(bucketStart(opens[0] - 1, period))
    const bars: KLineData[] = []
    let close = base * (0.8 + rng() * 0.4)
    for (const timestamp of opens) {
      const open = close
      const drift = (rng() - 0.5) * 2 * vol
      close = open * (1 + drift)
      const high = Math.max(open, close) * (1 + rng() * vol)
      const low = Math.min(open, close) * (1 - rng() * vol)
      bars.push({ timestamp, open, high, low, close, volume: 50 + rng() * 500 })
    }
    entry = { bars, period, rng }
    this.series.set(key, entry)
    return entry
  }

  async getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
    const entry = this.ensure(symbol, period)
    while (entry.bars[0].timestamp > from) {
      const first = entry.bars[0]
      const open = first.open
      const close = open * (1 + (entry.rng() - 0.5) * 0.008)
      entry.bars.unshift({
        timestamp: bucketStart(first.timestamp - 1, period),
        open,
        high: Math.max(open, close) * 1.002,
        low: Math.min(open, close) * 0.998,
        close,
        volume: 50 + entry.rng() * 500
      })
    }
    return entry.bars.filter(k => k.timestamp >= from && k.timestamp <= to)
  }

  subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const key = `${symbol.ticker}|${period.text}`
    const entry = this.ensure(symbol, period)
    const listeners = this.subs.get(key) ?? new Set()
    listeners.add(callback)
    this.subs.set(key, listeners)
    if (this.timers.has(key)) return
    const timer = setInterval(() => {
      const last = entry.bars[entry.bars.length - 1]
      const nextOpen = bucketEnd(last.timestamp, period)
      if (Date.now() >= nextOpen) {
        entry.bars.push({
          timestamp: nextOpen,
          open: last.close,
          high: last.close,
          low: last.close,
          close: last.close,
          volume: 1
        })
      } else {
        const move = (entry.rng() - 0.5) * 0.0015
        last.close = last.close * (1 + move)
        last.high = Math.max(last.high, last.close)
        last.low = Math.min(last.low, last.close)
        last.volume = (last.volume ?? 0) + entry.rng() * 4
      }
      listeners.forEach(listener => { listener({ ...entry.bars[entry.bars.length - 1] }) })
    }, 400)
    this.timers.set(key, timer)
  }

  unsubscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
    const key = `${symbol.ticker}|${period.text}`
    const listeners = this.subs.get(key)
    if (listeners?.delete(callback) !== true || listeners.size > 0) return
    this.subs.delete(key)
    const timer = this.timers.get(key)
    if (timer) {
      clearInterval(timer)
      this.timers.delete(key)
    }
  }
}
