import type { KLineData } from 'klinecharts'
import type { BuiltinExchange, Datafeed, DatafeedSubscribeCallback, Period, SymbolInfo } from '../types'
import { BinanceDatafeed } from './binance'
import { BybitDatafeed } from './bybit'
import { CoinbaseDatafeed } from './coinbase'
import { DydxDatafeed } from './dydx'
import { HyperliquidDatafeed } from './hyperliquid'
import { KrakenDatafeed } from './kraken'
import { KucoinDatafeed } from './kucoin'
import { LighterDatafeed } from './lighter'
import { OkxDatafeed } from './okx'

export interface StaticDatafeedOptions {
  /** Optional exchange label shown in symbol headers */
  exchange?: string
  /** Optional price decimal precision */
  pricePrecision?: number
  /** Optional volume decimal precision */
  volumePrecision?: number
}

export interface StaticDatafeed extends Datafeed {
  /** Replace the backing bar array */
  setData (bars: KLineData[]): void
  /** Append or update a bar and notify active subscribers */
  push (bar: KLineData): void
}

const normalizeBars = (bars: KLineData[]): KLineData[] =>
  [...bars].sort((a, b) => a.timestamp - b.timestamp)

/**
 * Creates a zero-boilerplate `Datafeed` backed by an in-memory `KLineData[]`
 * array (or async loader function). Call `.push(bar)` to stream live updates.
 */
export function createStaticDatafeed (
  source: KLineData[] | (() => KLineData[] | Promise<KLineData[]>),
  options: StaticDatafeedOptions = {}
): StaticDatafeed {
  let cached: KLineData[] | null = Array.isArray(source) ? normalizeBars(source) : null
  const listeners = new Set<DatafeedSubscribeCallback>()

  const loadAll = async (): Promise<KLineData[]> => {
    if (cached !== null) return cached
    const loaded = typeof source === 'function' ? await source() : source
    cached = normalizeBars(loaded)
    return cached
  }

  return {
    async getHistoryKLineData (_symbol: SymbolInfo, _period: Period, from: number, to: number): Promise<KLineData[]> {
      const all = await loadAll()
      if (!all.length) return []
      const filtered = all.filter(b => b.timestamp >= from && b.timestamp <= to)
      return filtered.length > 0 ? filtered : all
    },
    subscribe (_symbol: SymbolInfo, _period: Period, callback: DatafeedSubscribeCallback): void {
      listeners.add(callback)
    },
    unsubscribe (_symbol: SymbolInfo, _period: Period, callback: DatafeedSubscribeCallback): void {
      listeners.delete(callback)
    },
    async resolveSymbol (name: string): Promise<SymbolInfo> {
      return {
        ticker: name,
        exchange: options.exchange ?? 'STATIC',
        pricePrecision: options.pricePrecision,
        volumePrecision: options.volumePrecision
      }
    },
    setData (bars: KLineData[]): void {
      cached = normalizeBars(bars)
    },
    push (bar: KLineData): void {
      if (cached === null) cached = []
      const last = cached[cached.length - 1]
      if (last && last.timestamp === bar.timestamp) {
        cached[cached.length - 1] = bar
      } else if (!last || bar.timestamp > last.timestamp) {
        cached.push(bar)
      }
      for (const cb of [...listeners]) cb(bar)
    }
  }
}

/**
 * Instantiates a built-in exchange `Datafeed` by short name.
 */
export function createExchangeDatafeed (exchange: BuiltinExchange): Datafeed {
  switch (exchange) {
    case 'binance': return new BinanceDatafeed()
    case 'hyperliquid': return new HyperliquidDatafeed()
    case 'bybit': return new BybitDatafeed()
    case 'okx': return new OkxDatafeed()
    case 'coinbase': return new CoinbaseDatafeed()
    case 'kraken': return new KrakenDatafeed()
    case 'kucoin': return new KucoinDatafeed()
    case 'dydx': return new DydxDatafeed()
    case 'lighter': return new LighterDatafeed()
    default: {
      const never: never = exchange
      throw new Error(`Unknown built-in exchange: ${String(never)}`)
    }
  }
}
