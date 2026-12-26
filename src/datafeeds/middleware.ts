import type { KLineData } from 'klinecharts'
import type { Datafeed, DatafeedSubscribeCallback, Period, SymbolInfo } from '../types'

export interface DatafeedMiddlewareHooks {
  /** Transform or rewrite the `SymbolInfo` before forwarding to the underlying feed */
  mapSymbol? (symbol: SymbolInfo): SymbolInfo
  /** Transform or rewrite the `Period` before forwarding to the underlying feed */
  mapPeriod? (period: Period): Period
  /** Transform historical bars returned by `getHistoryKLineData` */
  transformHistory? (bars: KLineData[], ctx: { symbol: SymbolInfo; period: Period; from: number; to: number }): KLineData[] | Promise<KLineData[]>
  /** Transform or filter each live tick (`return null` drops the tick) */
  transformTick? (bar: KLineData, ctx: { symbol: SymbolInfo; period: Period }): KLineData | null | undefined
  /** Observe or report errors thrown by the underlying feed */
  onError? (error: unknown, operation: 'getHistoryKLineData' | 'config' | 'searchSymbols' | 'resolveSymbol' | 'getServerTime'): void
}

/**
 * Wraps any `Datafeed` with composable middleware hooks for transforming bars,
 * filtering ticks, mapping symbols/periods, or logging errors.
 */
export function wrapDatafeed (feed: Datafeed, hooks: DatafeedMiddlewareHooks): Datafeed {
  const mapSym = (s: SymbolInfo) => hooks.mapSymbol ? hooks.mapSymbol(s) : s
  const mapPer = (p: Period) => hooks.mapPeriod ? hooks.mapPeriod(p) : p
  const wrappedCallbacks = new Map<DatafeedSubscribeCallback, DatafeedSubscribeCallback>()

  return {
    subscribeConnection: feed.subscribeConnection
      ? listener => feed.subscribeConnection!(listener)
      : undefined,

    async getHistoryKLineData (symbol, period, from, to) {
      const sym = mapSym(symbol)
      const per = mapPer(period)
      try {
        const raw = await feed.getHistoryKLineData(sym, per, from, to)
        if (!hooks.transformHistory) return raw
        return await hooks.transformHistory(raw, { symbol: sym, period: per, from, to })
      } catch (err) {
        hooks.onError?.(err, 'getHistoryKLineData')
        throw err
      }
    },

    subscribe (symbol, period, callback) {
      const sym = mapSym(symbol)
      const per = mapPer(period)
      if (!hooks.transformTick) {
        feed.subscribe(sym, per, callback)
        return
      }
      const wrapped: DatafeedSubscribeCallback = bar => {
        const next = hooks.transformTick!(bar, { symbol: sym, period: per })
        if (next !== null && next !== undefined) callback(next)
      }
      wrappedCallbacks.set(callback, wrapped)
      feed.subscribe(sym, per, wrapped)
    },

    unsubscribe (symbol, period, callback) {
      const sym = mapSym(symbol)
      const per = mapPer(period)
      const wrapped = wrappedCallbacks.get(callback)
      if (wrapped) {
        wrappedCallbacks.delete(callback)
        feed.unsubscribe(sym, per, wrapped)
      } else {
        feed.unsubscribe(sym, per, callback)
      }
    },

    config: feed.config
      ? async () => {
          try { return await feed.config!() } catch (err) { hooks.onError?.(err, 'config'); throw err }
        }
      : undefined,

    searchSymbols: feed.searchSymbols
      ? async (query, filters) => {
          try { return await feed.searchSymbols!(query, filters) } catch (err) { hooks.onError?.(err, 'searchSymbols'); throw err }
        }
      : undefined,

    resolveSymbol: feed.resolveSymbol
      ? async name => {
          try { return await feed.resolveSymbol!(name) } catch (err) { hooks.onError?.(err, 'resolveSymbol'); throw err }
        }
      : undefined,

    getServerTime: feed.getServerTime
      ? async () => {
          try { return await feed.getServerTime!() } catch (err) { hooks.onError?.(err, 'getServerTime'); throw err }
        }
      : undefined
  }
}
