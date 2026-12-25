import type { KLineData } from 'klinecharts'
import type {
  Datafeed,
  DatafeedConfiguration,
  DatafeedSubscribeCallback,
  Period,
  SymbolInfo,
  SymbolSearchFilters,
  SymbolSearchResult
} from '../types'
import { periodText } from '../aggregate'

export interface TvBar {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume?: number
}

export interface TvSymbolInfo {
  ticker?: string
  name: string
  description?: string
  type?: string
  exchange?: string
  listed_exchange?: string
  timezone?: string
  pricescale?: number
  minmov?: number
  supported_resolutions?: string[]
  data_status?: 'streaming' | 'endofday' | 'delayed_streaming'
}

export interface TvDatafeedConfiguration {
  exchanges?: Array<{ value: string; name: string; desc?: string }>
  symbols_types?: Array<{ name: string; value: string }>
  supported_resolutions?: string[]
  supports_search?: boolean
  supports_time?: boolean
}

export interface TvSearchSymbolResult {
  symbol: string
  full_name?: string
  description?: string
  exchange: string
  ticker?: string
  type?: string
}

export interface TradingViewDatafeed {
  onReady (callback: (config: TvDatafeedConfiguration) => void): void
  searchSymbols? (userInput: string, exchange: string, symbolType: string, onResult: (results: TvSearchSymbolResult[]) => void): void
  resolveSymbol (symbolName: string, onResolve: (info: TvSymbolInfo) => void, onError: (reason: string) => void): void
  getBars (
    symbolInfo: TvSymbolInfo,
    resolution: string,
    periodParams: { from: number; to: number; countBack?: number; firstDataRequest?: boolean },
    onResult: (bars: TvBar[], meta?: { noData?: boolean }) => void,
    onError: (reason: string) => void
  ): void
  subscribeBars? (
    symbolInfo: TvSymbolInfo,
    resolution: string,
    onTick: (bar: TvBar) => void,
    listenerGuid: string,
    onResetCacheNeededCallback?: () => void
  ): void
  unsubscribeBars? (listenerGuid: string): void
  getServerTime? (callback: (serverTimeSec: number) => void): void
}

export function toTvResolution (period: Period): string {
  const m = period.multiplier
  switch (period.timespan) {
    case 'second': return `${m}S`
    case 'minute': return String(m)
    case 'hour': return String(m * 60)
    case 'day': return m === 1 ? '1D' : `${m}D`
    case 'week': return m === 1 ? '1W' : `${m}W`
    case 'month': return m === 1 ? '1M' : `${m}M`
    case 'year': return `${m * 12}M`
    default: return String(m)
  }
}

export function fromTvResolution (res: string): Period | null {
  const raw = res.trim().toUpperCase()
  if (!raw) return null
  if (raw === 'D') return { multiplier: 1, timespan: 'day', text: '1d' }
  if (raw === 'W') return { multiplier: 1, timespan: 'week', text: '1w' }
  if (raw === 'M') return { multiplier: 1, timespan: 'month', text: '1M' }
  const match = raw.match(/^(\d+)([SDWM]?)$/)
  if (!match) return null
  const num = Number(match[1])
  const unit = match[2]
  if (!Number.isFinite(num) || num <= 0) return null
  if (unit === 'S') return { multiplier: num, timespan: 'second', text: periodText(num, 'second') }
  if (unit === 'D') return { multiplier: num, timespan: 'day', text: periodText(num, 'day') }
  if (unit === 'W') return { multiplier: num, timespan: 'week', text: periodText(num, 'week') }
  if (unit === 'M') return { multiplier: num, timespan: 'month', text: periodText(num, 'month') }
  if (num >= 60 && num % 60 === 0) {
    const h = num / 60
    return { multiplier: h, timespan: 'hour', text: periodText(h, 'hour') }
  }
  return { multiplier: num, timespan: 'minute', text: periodText(num, 'minute') }
}

const tvBarToKLine = (b: TvBar): KLineData => ({
  timestamp: b.time < 1e11 ? b.time * 1000 : b.time,
  open: b.open,
  high: b.high,
  low: b.low,
  close: b.close,
  volume: b.volume ?? 0
})

const precisionFromScale = (pricescale?: number): number | undefined => {
  if (!pricescale || !Number.isFinite(pricescale) || pricescale <= 0) return undefined
  return Math.max(0, Math.round(Math.log10(pricescale)))
}

const tvSymbolToInfo = (info: TvSymbolInfo): SymbolInfo => ({
  ticker: info.ticker ?? info.name,
  name: info.name,
  shortName: info.name,
  description: info.description,
  exchange: info.exchange ?? info.listed_exchange,
  type: info.type,
  timezone: info.timezone,
  pricePrecision: precisionFromScale(info.pricescale),
  intervals: info.supported_resolutions?.map(fromTvResolution).filter((p): p is Period => p !== null)
})

const infoToTvSymbol = (symbol: SymbolInfo): TvSymbolInfo => ({
  ticker: symbol.ticker,
  name: symbol.name ?? symbol.ticker,
  description: symbol.description,
  exchange: symbol.exchange,
  type: symbol.type,
  timezone: symbol.timezone,
  pricescale: symbol.pricePrecision !== undefined ? Math.pow(10, symbol.pricePrecision) : 100
})

/**
 * Adapts an existing TradingView Charting Library JS Datafeed (`onReady`,
 * `resolveSymbol`, `getBars`, `subscribeBars`, `unsubscribeBars`) into a HypeCharts `Datafeed`.
 */
export function fromTradingViewDatafeed (tv: TradingViewDatafeed): Datafeed {
  const guids = new Map<DatafeedSubscribeCallback, string>()
  let seq = 0

  return {
    config (): Promise<DatafeedConfiguration> {
      return new Promise(resolve => {
        tv.onReady(cfg => {
          resolve({
            exchanges: (cfg.exchanges ?? []).filter(e => e.value).map(e => ({ key: e.value, name: e.name })),
            symbolTypes: (cfg.symbols_types ?? []).filter(t => t.value).map(t => ({ key: t.value })),
            intervals: cfg.supported_resolutions?.map(fromTvResolution).filter((p): p is Period => p !== null),
            supportsSearch: cfg.supports_search ?? !!tv.searchSymbols
          })
        })
      })
    },
    searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
      if (!tv.searchSymbols) return Promise.resolve([])
      return new Promise(resolve => {
        tv.searchSymbols!(query, filters?.exchange ?? '', filters?.type ?? '', items => {
          resolve(items.map(item => ({
            ticker: item.ticker ?? item.symbol,
            symbol: item.symbol,
            description: item.description,
            exchange: item.exchange,
            type: item.type
          })))
        })
      })
    },
    resolveSymbol (name: string): Promise<SymbolInfo> {
      return new Promise((resolve, reject) => {
        tv.resolveSymbol(name, info => resolve(tvSymbolToInfo(info)), reason => reject(new Error(reason)))
      })
    },
    getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
      return new Promise((resolve, reject) => {
        tv.getBars(
          infoToTvSymbol(symbol),
          toTvResolution(period),
          { from: Math.floor(from / 1000), to: Math.ceil(to / 1000), firstDataRequest: true },
          bars => resolve(bars.map(tvBarToKLine)),
          reason => reject(new Error(reason))
        )
      })
    },
    subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
      if (!tv.subscribeBars) return
      const guid = `hc_tv_${++seq}`
      guids.set(callback, guid)
      tv.subscribeBars(infoToTvSymbol(symbol), toTvResolution(period), bar => callback(tvBarToKLine(bar)), guid)
    },
    unsubscribe (_symbol: SymbolInfo, _period: Period, callback: DatafeedSubscribeCallback): void {
      const guid = guids.get(callback)
      if (!guid) return
      guids.delete(callback)
      tv.unsubscribeBars?.(guid)
    },
    getServerTime (): Promise<number> {
      if (!tv.getServerTime) return Promise.resolve(Date.now())
      return new Promise(resolve => tv.getServerTime!(sec => resolve(sec * 1000)))
    }
  }
}

export interface UdfDatafeedOptions {
  /** Polling interval in ms for live updates (set 0 to disable polling, default 10000) */
  pollIntervalMs?: number
  /** Custom fetch implementation (useful for auth headers or tests) */
  fetch?: typeof fetch
}

/**
 * Creates a HypeCharts `Datafeed` backed by a standard TradingView UDF HTTP server
 * (`/config`, `/search`, `/symbols`, `/history`, `/time`).
 */
export function createUdfDatafeed (baseUrl: string, options: UdfDatafeedOptions = {}): Datafeed {
  const root = baseUrl.replace(/\/+$/, '')
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis)
  const pollMs = options.pollIntervalMs ?? 10000
  const timers = new Map<DatafeedSubscribeCallback, ReturnType<typeof setInterval>>()

  const getJson = async <T> (path: string, params?: Record<string, string | number | undefined>): Promise<T> => {
    const qs = new URLSearchParams()
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== '') qs.set(k, String(v))
      }
    }
    const url = `${root}${path}${qs.toString() ? `?${qs.toString()}` : ''}`
    const res = await doFetch(url)
    if (!res.ok) throw new Error(`UDF ${path} failed with HTTP ${res.status}`)
    return await res.json() as T
  }

  const fetchHistory = async (symbol: SymbolInfo, period: Period, fromMs: number, toMs: number): Promise<KLineData[]> => {
    const data = await getJson<{
      s: 'ok' | 'no_data' | 'error'
      errmsg?: string
      t?: number[]
      o?: number[]
      h?: number[]
      l?: number[]
      c?: number[]
      v?: number[]
    }>('/history', {
      symbol: symbol.ticker,
      resolution: toTvResolution(period),
      from: Math.floor(fromMs / 1000),
      to: Math.ceil(toMs / 1000)
    })
    if (data.s === 'error') throw new Error(data.errmsg ?? 'UDF history error')
    if (data.s !== 'ok' || !data.t?.length) return []
    const bars: KLineData[] = []
    for (let i = 0; i < data.t.length; i++) {
      bars.push({
        timestamp: data.t[i] * 1000,
        open: data.o?.[i] ?? 0,
        high: data.h?.[i] ?? 0,
        low: data.l?.[i] ?? 0,
        close: data.c?.[i] ?? 0,
        volume: data.v?.[i] ?? 0
      })
    }
    return bars
  }

  return {
    async config (): Promise<DatafeedConfiguration> {
      const cfg = await getJson<TvDatafeedConfiguration>('/config')
      return {
        exchanges: (cfg.exchanges ?? []).filter(e => e.value).map(e => ({ key: e.value, name: e.name })),
        symbolTypes: (cfg.symbols_types ?? []).filter(t => t.value).map(t => ({ key: t.value })),
        intervals: cfg.supported_resolutions?.map(fromTvResolution).filter((p): p is Period => p !== null),
        supportsSearch: cfg.supports_search ?? true
      }
    },
    async searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
      const items = await getJson<TvSearchSymbolResult[]>('/search', {
        query,
        exchange: filters?.exchange,
        type: filters?.type,
        limit: filters?.limit ?? 30
      })
      return items.map(item => ({
        ticker: item.ticker ?? item.symbol,
        symbol: item.symbol,
        description: item.description,
        exchange: item.exchange,
        type: item.type
      }))
    },
    async resolveSymbol (name: string): Promise<SymbolInfo> {
      const info = await getJson<TvSymbolInfo>('/symbols', { symbol: name })
      return tvSymbolToInfo(info)
    },
    getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]> {
      return fetchHistory(symbol, period, from, to)
    },
    subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void {
      if (pollMs <= 0) return
      const timer = setInterval(() => {
        const now = Date.now()
        void fetchHistory(symbol, period, now - 3 * 86_400_000, now)
          .then(bars => { if (bars.length) callback(bars[bars.length - 1]) })
          .catch(() => {})
      }, pollMs)
      timers.set(callback, timer)
    },
    unsubscribe (_symbol: SymbolInfo, _period: Period, callback: DatafeedSubscribeCallback): void {
      const timer = timers.get(callback)
      if (timer) {
        clearInterval(timer)
        timers.delete(callback)
      }
    },
    async getServerTime (): Promise<number> {
      const res = await doFetch(`${root}/time`)
      if (!res.ok) return Date.now()
      const sec = Number(await res.text())
      return Number.isFinite(sec) ? sec * 1000 : Date.now()
    }
  }
}
