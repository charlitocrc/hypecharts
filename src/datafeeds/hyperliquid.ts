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
export type HlMarketKind = 'perp' | 'spot' | 'hip3' | 'outcome'
export interface HlCatalogEntry {
  ticker: string; display: string; description: string; market: HlMarketKind; subcategory?: string
  pricePrecision: number; volumePrecision: number; priceCurrency?: string; dex?: string; volume24h?: number
}

export const parseHlUniverse = (meta: unknown): HlMetaAsset[] => {
  const u = (meta as { universe?: unknown } | null)?.universe
  return Array.isArray(u)
    ? u.filter((r: any) => !r?.isDelisted)
      .map((r: any) => ({ name: typeof r?.name === 'string' ? r.name : '', szDecimals: Number(r?.szDecimals) }))
      .filter(a => a.name.length > 0)
    : []
}

export const hlPricePrecision = (szDecimals: number): number => Math.min(6, Math.max(0, 6 - szDecimals))

const parseKv = (desc: string): Record<string, string> => {
  const out: Record<string, string> = {}
  for (const part of desc.split('|')) {
    const idx = part.indexOf(':')
    if (idx > 0) out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim()
  }
  return out
}

const cleanSide = (s: string | undefined, meta: Record<string, string>) =>
  (s ?? 'Yes').replace(/^template:/i, '').replace(/\{([^}]+)\}/g, (_, k: string) => meta[k] ?? k)

export function parseHlSpotMeta (spotMeta: unknown, ctxByCoin?: Map<string, number>): HlCatalogEntry[] {
  const tokens = (spotMeta as { tokens?: any[] } | null)?.tokens
  const universe = (spotMeta as { universe?: any[] } | null)?.universe
  if (!Array.isArray(tokens) || !Array.isArray(universe)) return []
  const byIdx = new Map<number, any>(tokens.map(t => [Number(t?.index), t]))
  const out: HlCatalogEntry[] = []
  for (const u of universe) {
    if (typeof u?.name !== 'string' || !Array.isArray(u.tokens) || u.tokens.length < 2) continue
    const base = byIdx.get(Number(u.tokens[0])), quote = byIdx.get(Number(u.tokens[1]))
    if (!base?.name || !quote?.name) continue
    const display = `${base.name}/${quote.name}`
    out.push({
      ticker: u.name, display, description: `${base.fullName || base.name} / ${quote.name} spot`,
      market: 'spot', subcategory: quote.name,
      pricePrecision: hlPricePrecision(Math.min(Number(base.szDecimals) || 2, 4)),
      volumePrecision: Math.min(4, Math.max(0, Number(base.szDecimals) || 2)), priceCurrency: quote.name,
      volume24h: ctxByCoin?.get(u.name)
    })
  }
  return out
}

export function parseHlAllPerpMetas (allMetas: unknown, perpDexs?: unknown, volByCoin?: Map<string, number>): HlCatalogEntry[] {
  if (!Array.isArray(allMetas)) return []
  const dexNames = new Map<string, string>()
  if (Array.isArray(perpDexs)) {
    for (const d of perpDexs as any[]) {
      if (d?.name) dexNames.set(String(d.name).toLowerCase(), String(d.fullName || d.name))
    }
  }
  const out: HlCatalogEntry[] = []
  allMetas.forEach((meta, idx) => {
    for (const a of parseHlUniverse(meta)) {
      const colon = a.name.indexOf(':')
      const isHip3 = idx > 0 || colon > 0
      const dex = isHip3 && colon > 0 ? a.name.slice(0, colon) : undefined
      const dexLabel = dex ? (dexNames.get(dex.toLowerCase()) ?? dex.toUpperCase()) : undefined
      const base = dex ? a.name.slice(colon + 1) : a.name
      out.push({
        ticker: a.name,
        display: isHip3 ? a.name : `${a.name}-PERP`,
        description: isHip3 ? `${dexLabel ?? 'HIP-3'} · ${base} perpetual` : `${a.name} perpetual`,
        market: isHip3 ? 'hip3' : 'perp',
        subcategory: isHip3 ? (dexLabel ?? dex?.toUpperCase()) : undefined,
        pricePrecision: hlPricePrecision(a.szDecimals ?? 2),
        volumePrecision: 2,
        priceCurrency: 'USDC',
        dex,
        volume24h: volByCoin?.get(a.name)
      })
    }
  })
  return out
}

export function parseHlOutcomeMeta (outcomeMeta: unknown, ctxByCoin?: Map<string, number>): { catalog: HlCatalogEntry[], byTicker: Map<string, HlCatalogEntry> } {
  const outcomes = (outcomeMeta as { outcomes?: any[] } | null)?.outcomes
  const questions = (outcomeMeta as { questions?: any[] } | null)?.questions
  const catalog: HlCatalogEntry[] = [], byTicker = new Map<string, HlCatalogEntry>()
  if (!Array.isArray(outcomes)) return { catalog, byTicker }
  const qByOutcome = new Map<number, any>()
  if (Array.isArray(questions)) {
    for (const q of questions) {
      if (typeof q?.fallbackOutcome === 'number') qByOutcome.set(q.fallbackOutcome, q)
      if (Array.isArray(q?.namedOutcomes)) for (const id of q.namedOutcomes) qByOutcome.set(Number(id), q)
    }
  }
  for (const o of outcomes) {
    const id = Number(o?.outcome)
    if (!Number.isInteger(id)) continue
    const rawName = String(o?.name ?? ''), rawDesc = String(o?.description ?? '')
    const q = qByOutcome.get(id)
    const meta: Record<string, string> = {
      ...(q?.description ? parseKv(String(q.description)) : {}),
      ...parseKv(rawDesc),
      ...(rawName.includes('|') && rawName.includes(':') ? parseKv(rawName) : {})
    }
    const isKvName = rawName.includes('|') && rawName.includes(':')
    const isKvDesc = rawDesc.includes('|') && rawDesc.includes(':')
    let label = isKvName ? '' : rawName.replace(/^template:/i, '')
    let descExtra = ''
    let subcategory = 'Other'
    if (rawName === 'template:priceTouch' && meta.perp && meta.target) {
      label = `${meta.perp} ≥ $${meta.target}${meta.time ? ` (${meta.time.slice(0, 8)})` : ''}`
      subcategory = 'Crypto'
    } else if (rawName === 'template:scalarPrice' && meta.perp) {
      label = `${meta.perp} ${meta.low ?? ''}–${meta.high ?? ''}`
      subcategory = 'Crypto'
    } else if (meta.participantA && meta.participantB) {
      const pair = meta.shortNameA && meta.shortNameB
        ? `${meta.shortNameA} vs ${meta.shortNameB}`
        : `${meta.participantA} vs ${meta.participantB}`
      label = meta.competition ? `${pair} (${meta.competition})` : pair
      descExtra = `${meta.participantA} vs ${meta.participantB}${meta.stage ? ` · ${meta.stage}` : ''}`
      subcategory = 'Sports'
    } else if (meta.participant) {
      label = meta.competition ? `${meta.participant} (${meta.competition})` : meta.participant
      subcategory = 'Sports'
    } else if (rawName.toLowerCase().includes('sport') || meta.sport || meta.competition) {
      subcategory = 'Sports'
      if (!isKvDesc && rawDesc && rawDesc !== 'other') label = rawDesc
      else if (!label) label = meta.competition || meta.sport || `Outcome #${id}`
    } else if (meta.perp || rawDesc.toLowerCase().includes('btc') || rawDesc.toLowerCase().includes('eth') || rawDesc.toLowerCase().includes('hype')) {
      subcategory = 'Crypto'
    }
    if (!label) label = meta.title || meta.event || meta.competition || `Outcome #${id}`
    const sides = Array.isArray(o?.sideSpecs) && o.sideSpecs.length ? o.sideSpecs : [{ name: 'Yes' }, { name: 'No' }]
    const quote = typeof o?.quoteToken === 'string' ? o.quoteToken : 'USDC'
    sides.forEach((side: any, sideIdx: number) => {
      const sideLabel = cleanSide(side?.name, meta)
      const ticker = `#${id * 10 + sideIdx}`
      const entry: HlCatalogEntry = {
        ticker,
        display: `${label} · ${sideLabel}`,
        description: descExtra || `${subcategory} outcome (${quote})${o?.venue ? ` · ${o.venue}` : ''}`,
        market: 'outcome', subcategory, pricePrecision: 4, volumePrecision: 2, priceCurrency: quote,
        volume24h: ctxByCoin?.get(ticker)
      }
      byTicker.set(entry.ticker, entry)
      if (sideIdx === 0) catalog.push(entry)
    })
  }
  return { catalog, byTicker }
}

const symbolInfoFor = (e: HlCatalogEntry): SymbolInfo => ({
  ticker: e.ticker, name: e.display, shortName: e.display, description: e.description,
  exchange: HL_EXCHANGE, market: e.market, type: e.market, pricePrecision: e.pricePrecision,
  volumePrecision: e.volumePrecision, priceCurrency: e.priceCurrency,
  session: '24x7', timezone: 'Etc/UTC', intervals: HL_INTERVAL_PERIODS, dataStatus: 'streaming'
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
  private catalogPromise: Promise<{ catalog: HlCatalogEntry[], outcomeByTicker: Map<string, HlCatalogEntry> }> | null = null
  private calendar = createAggregatingDatafeed({
    getHistoryKLineData: (s, p, f, t) => this.getCandles(s, p, f, t),
    subscribe: (s, p, cb) => this.addListener(subKey(s, p), cb),
    unsubscribe: (s, p, cb) => this.removeListener(subKey(s, p), cb),
    config: async () => ({ exchanges: [], intervals: [{ multiplier: 1, timespan: 'day', text: '1d' }] })
  })

  constructor () { void this.calendar.config() }

  config (): Promise<DatafeedConfiguration> {
    return Promise.resolve({
      exchanges: [{ key: HL_EXCHANGE, name: 'Hyperliquid', markets: ['perp', 'spot', 'hip3', 'outcome'] }],
      symbolTypes: [{ key: 'perp' }, { key: 'spot' }, { key: 'hip3' }, { key: 'outcome' }],
      intervals: HL_INTERVAL_PERIODS, searchDelayMs: 250
    })
  }

  searchSymbols (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]> {
    if (filters?.exchange !== undefined && filters.exchange.toUpperCase() !== HL_EXCHANGE) return Promise.resolve([])
    return this.loadCatalog().then(({ catalog }) => {
      const q = query.trim().toLowerCase()
      const mFilter = (filters?.market ?? filters?.type)?.toLowerCase()
      const subFilter = filters?.subcategory?.toLowerCase()
      const matched = catalog.filter(e => {
        if (mFilter && mFilter !== 'crypto' && e.market !== mFilter) return false
        if (subFilter && e.subcategory?.toLowerCase() !== subFilter && e.dex?.toLowerCase() !== subFilter) return false
        if (!q) return true
        return e.ticker.toLowerCase().includes(q) || e.display.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) || (e.subcategory?.toLowerCase().includes(q) ?? false)
      }).map(e => ({
        ticker: e.ticker, symbol: e.display, description: e.description,
        exchange: HL_EXCHANGE, market: e.market, type: e.market, subcategory: e.subcategory, volume24h: e.volume24h
      }))
      return rankSearch(matched, q, r => r.symbol ?? r.ticker, filters?.limit)
    })
  }

  resolveSymbol (name: string): Promise<SymbolInfo> {
    const parsed = parseSymbolName(name)
    if (parsed.exchange !== undefined && parsed.exchange !== HL_EXCHANGE) return Promise.reject({ name, code: 'unknown_exchange' })
    const raw = parsed.ticker.trim(), lower = raw.toLowerCase(), stripped = lower.replace(/-perp$/i, '')
    return this.loadCatalog().then(({ catalog, outcomeByTicker }) => {
      const hit = outcomeByTicker.get(raw)
        ?? catalog.find(c => c.ticker.toLowerCase() === lower)
        ?? catalog.find(c => c.display.toLowerCase() === lower)
        ?? catalog.find(c => c.market === 'perp' && c.ticker.toLowerCase() === stripped)
      return hit ? symbolInfoFor(hit) : Promise.reject({ name, code: 'unknown_symbol' })
    })
  }

  private loadCatalog (): Promise<{ catalog: HlCatalogEntry[], outcomeByTicker: Map<string, HlCatalogEntry> }> {
    this.catalogPromise ??= Promise.allSettled([
      postInfo({ type: 'metaAndAssetCtxs' }, 'Hyperliquid metaAndAssetCtxs'),
      postInfo({ type: 'perpDexs' }, 'Hyperliquid perpDexs'),
      postInfo({ type: 'spotMetaAndAssetCtxs' }, 'Hyperliquid spotMetaAndAssetCtxs'),
      postInfo({ type: 'outcomeMeta' }, 'Hyperliquid outcomeMeta')
    ]).then(async ([mainRes, dexsRes, spotRes, outcomeRes]) => {
      const volByCoin = new Map<string, number>()
      let mainPerps: HlCatalogEntry[] = []
      if (mainRes.status === 'fulfilled' && Array.isArray(mainRes.value) && mainRes.value.length >= 2) {
        const [meta, ctxs] = mainRes.value as [{ universe?: any[] }, any[]]
        const rawU = Array.isArray(meta?.universe) ? meta.universe : []
        rawU.forEach((a, i) => {
          const v = Number(ctxs?.[i]?.dayNtlVlm)
          if (a?.name && Number.isFinite(v)) volByCoin.set(a.name, v)
        })
        mainPerps = parseHlAllPerpMetas([meta], undefined, volByCoin)
      } else {
        const fallback = await postInfo({ type: 'meta' }, 'Hyperliquid meta')
        mainPerps = parseHlAllPerpMetas([fallback])
      }

      const rawDexs = dexsRes.status === 'fulfilled' && Array.isArray(dexsRes.value)
        ? (dexsRes.value as any[]).filter(d => d && typeof d.name === 'string')
        : []
      const hip3Perps: HlCatalogEntry[] = []
      if (rawDexs.length > 0) {
        const dexResults = await Promise.allSettled(rawDexs.map(d => postInfo({ type: 'metaAndAssetCtxs', dex: d.name }, `Hyperliquid dex ${d.name}`)))
        dexResults.forEach((res, idx) => {
          if (res.status !== 'fulfilled' || !Array.isArray(res.value) || res.value.length < 2) return
          const [meta, ctxs] = res.value as [{ universe?: any[] }, any[]]
          const rawU = Array.isArray(meta?.universe) ? meta.universe : []
          const activeUniverse: any[] = []
          rawU.forEach((a, i) => {
            if (a?.isDelisted || !a?.name) return
            const vol = Number(ctxs?.[i]?.dayNtlVlm) || 0
            const oi = Number(ctxs?.[i]?.openInterest) || 0
            if (vol > 0 || oi > 0) {
              volByCoin.set(a.name, vol)
              activeUniverse.push(a)
            }
          })
          // Skip HIP-3 DEXs that have no active markets.
          if (activeUniverse.length > 0) {
            hip3Perps.push(...parseHlAllPerpMetas([{ universe: activeUniverse }], [rawDexs[idx]], volByCoin))
          }
        })
      }

      const spotCtxVol = new Map<string, number>()
      let spotMetaObj: unknown = null
      if (spotRes.status === 'fulfilled' && Array.isArray(spotRes.value) && spotRes.value.length >= 2) {
        spotMetaObj = spotRes.value[0]
        for (const c of (spotRes.value[1] as any[])) {
          const v = Number(c?.dayNtlVlm)
          if (typeof c?.coin === 'string' && Number.isFinite(v)) spotCtxVol.set(c.coin, v)
        }
      }
      const spot = spotMetaObj ? parseHlSpotMeta(spotMetaObj, spotCtxVol) : []
      const outcomes = outcomeRes.status === 'fulfilled'
        ? parseHlOutcomeMeta(outcomeRes.value, spotCtxVol)
        : { catalog: [], byTicker: new Map<string, HlCatalogEntry>() }
      return { catalog: [...mainPerps, ...hip3Perps, ...spot, ...outcomes.catalog], outcomeByTicker: outcomes.byTicker }
    }).catch(err => { this.catalogPromise = null; throw err })
    return this.catalogPromise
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
