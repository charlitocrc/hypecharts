import type { Datafeed, DatafeedConfiguration, DatafeedSymbolType, Period, SymbolInfo, SymbolSearchFilters, SymbolSearchResult } from '../types'
import { parseSymbolName } from '../symbolSelect'
import type { ConnectionEvent } from '../dataRecovery'

export interface CompositeRoute { feed: Datafeed; exchanges: string[] }
export type CompositeDatafeed = Datafeed & {
  addRoute (route: CompositeRoute): void
  destroy (): void
  config (): Promise<DatafeedConfiguration>
  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]>
  resolveSymbol (name: string): Promise<SymbolInfo>
}

export function createCompositeDatafeed (routes: CompositeRoute[] = []): CompositeDatafeed {
  const list = routes.slice()
  const conns = new Map<(e: ConnectionEvent) => void, Array<() => void>>()
  const findRoute = (ex: string) => list.find(r => r.exchanges.some(k => k.toUpperCase() === ex))
  const routed = (s: SymbolInfo): Datafeed => {
    const ex = s.exchange?.toUpperCase()
    const feed = ex === undefined ? (list.length === 1 ? list[0].feed : null) : (findRoute(ex)?.feed ?? null)
    if (!feed) throw { code: 'unknown_exchange', name: s.exchange ?? s.ticker }
    return feed
  }

  return {
    addRoute (route) {
      list.push(route)
      conns.forEach((stops, l) => stops.push(route.feed.subscribeConnection?.(l) ?? (() => {})))
    },
    subscribeConnection (l) {
      const stops = list.map(r => r.feed.subscribeConnection?.(l) ?? (() => {}))
      conns.set(l, stops)
      return () => { stops.forEach(s => s()); conns.delete(l) }
    },
    destroy () {
      conns.forEach(stops => stops.forEach(s => s())); conns.clear()
      list.forEach(r => (r.feed as Datafeed & { destroy?: () => void }).destroy?.())
    },
    getHistoryKLineData: async (s, p, f, t) => routed(s).getHistoryKLineData(s, p, f, t),
    subscribe: (s, p, cb) => routed(s).subscribe(s, p, cb),
    unsubscribe: (s, p, cb) => routed(s).unsubscribe(s, p, cb),
    async config () {
      const configs = await Promise.all(list.map(async r => { try { return await r.feed.config?.() ?? null } catch { return null } }))
      const exchanges = new Map<string, DatafeedConfiguration['exchanges'][number]>(), types = new Map<string, DatafeedSymbolType>()
      let intervals: Period[] | undefined
      for (const c of configs) {
        c?.exchanges.forEach(e => { if (!exchanges.has(e.key.toUpperCase())) exchanges.set(e.key.toUpperCase(), e) })
        c?.symbolTypes?.forEach(t => { if (!types.has(t.key)) types.set(t.key, t) })
        if (c?.intervals?.length) {
          intervals = intervals
            ? intervals.filter(p => c.intervals!.some(x => x.multiplier === p.multiplier && x.timespan === p.timespan))
            : c.intervals.slice()
        }
      }
      return { exchanges: [...exchanges.values()], symbolTypes: types.size ? [...types.values()] : [{ key: 'crypto' }], ...(intervals ? { intervals } : {}) }
    },
    async searchSymbols (query: string, filters?: SymbolSearchFilters) {
      const targetEx = filters?.exchange?.toUpperCase()
      const capable = list.filter(r =>
        typeof r.feed.searchSymbols === 'function' &&
        (!targetEx || r.exchanges.length === 0 || r.exchanges.some(e => e.toUpperCase() === targetEx))
      )
      const settled = await Promise.allSettled(capable.map(async r => (await r.feed.searchSymbols!(query, filters)).filter(x => x.ticker && x.exchange)))
      const merged = new Map<string, SymbolSearchResult>()
      let fails = 0
      for (const res of settled) {
        if (res.status === 'fulfilled') res.value.forEach(x => { const k = `${x.exchange.toUpperCase()}:${x.ticker}`; if (!merged.has(k)) merged.set(k, x) })
        else fails++
      }
      if (fails === capable.length && capable.length > 0) throw (settled.find(r => r.status === 'rejected') as PromiseRejectedResult).reason
      const out = [...merged.values()]
      if (out.some(x => (x.volume24h ?? 0) > 0)) {
        const q = query.trim().toLowerCase()
        const tier = (r: SymbolSearchResult) => {
          if (!q) return 2
          const k = (r.symbol ?? r.ticker).toLowerCase(), t = r.ticker.toLowerCase()
          return k === q || t === q ? 0 : (k.startsWith(q) || t.startsWith(q) ? 1 : 2)
        }
        out.sort((a, b) => tier(a) - tier(b) || (b.volume24h ?? 0) - (a.volume24h ?? 0))
      }
      return out.slice(0, filters?.limit ?? 50)
    },
    async resolveSymbol (name: string) {
      const parsed = parseSymbolName(name)
      if (parsed.exchange !== undefined) {
        const route = findRoute(parsed.exchange)
        if (!route) throw { code: 'unknown_exchange', name }
        if (typeof route.feed.resolveSymbol !== 'function') throw { code: 'unknown_symbol', name }
        return route.feed.resolveSymbol(name)
      }
      for (const r of list) if (typeof r.feed.resolveSymbol === 'function') { try { return await r.feed.resolveSymbol(name) } catch {} }
      throw { code: 'unknown_symbol', name }
    }
  }
}
