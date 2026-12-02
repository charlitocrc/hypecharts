import type { KLineData } from 'klinecharts'
import { aggregateBars, bucketStart, mergeIntoBucket, newBucket, pickBasePeriod } from '../aggregate'
import { periodDurationMs } from '../symbolSelect'
import type { Datafeed, DatafeedConfiguration, DatafeedSubscribeCallback, Period, SymbolInfo } from '../types'

export interface AggregatingDatafeedOptions { customPeriods?: Period[] }
export interface AggregatingDatafeed extends Datafeed {
  config (): Promise<DatafeedConfiguration>
  declareInterval (period: Period): void
  destroy (): void
}

interface TargetState {
  targetKey: string; targetPeriod: Period; symbol: SymbolInfo
  callbacks: Set<DatafeedSubscribeCallback>; tail: KLineData | null; lastBase: KLineData | null; baseKey: string
}
interface BaseSubscription {
  symbol: SymbolInfo; period: Period; forward: DatafeedSubscribeCallback
  native: Set<DatafeedSubscribeCallback>; targets: Map<string, TargetState>
}

const stateKey = (s: SymbolInfo, p: Period) => `${s.exchange ?? ''}:${s.ticker}|${p.multiplier}${p.timespan}`
const mergePeriods = (a: Period[], b: Period[]): Period[] => [...a, ...b]
  .filter((p, i, all) => all.findIndex(c => c.multiplier === p.multiplier && c.timespan === p.timespan) === i)
  .sort((x, y) => periodDurationMs(x) - periodDurationMs(y))

export function createAggregatingDatafeed (base: Datafeed, options: AggregatingDatafeedOptions = {}): AggregatingDatafeed {
  const declared = new Map<string, Period>((options.customPeriods ?? []).map(p => [`${p.multiplier}${p.timespan}`, p]))
  let baseIntervals: Period[] | null = null, configLoad: Promise<void> | null = null
  const baseSubs = new Map<string, BaseSubscription>(), targets = new Map<string, TargetState>()
  const seeds = new Map<string, Pick<TargetState, 'tail' | 'lastBase'>>()

  const customSorted = () => [...declared.values()].sort((a, b) => periodDurationMs(a) - periodDurationMs(b))
  const isNative = (p: Period) => !declared.has(`${p.multiplier}${p.timespan}`) &&
    (baseIntervals === null || baseIntervals.some(c => c.multiplier === p.multiplier && c.timespan === p.timespan))
  const basePeriodFor = (p: Period) => pickBasePeriod(p, baseIntervals ?? [{ multiplier: 1, timespan: 'minute', text: '1m' }])
  const notify = (ls: Set<DatafeedSubscribeCallback>, bar: KLineData) => ls.forEach(l => l({ ...bar }))

  const emitTarget = (t: TargetState, baseBar: KLineData, baseMs: number) => {
    const start = bucketStart(baseBar.timestamp, t.targetPeriod)
    if (!t.tail || start > bucketStart(t.tail.timestamp, t.targetPeriod)) {
      t.tail = newBucket(start, baseBar); t.lastBase = baseBar; notify(t.callbacks, t.tail); return
    }
    if (start < bucketStart(t.tail.timestamp, t.targetPeriod)) return
    const counted = t.lastBase?.timestamp === baseBar.timestamp ? t.lastBase.volume ?? 0 : 0
    mergeIntoBucket(t.tail, { ...baseBar, volume: (baseBar.volume ?? 0) - counted })
    t.lastBase = baseBar
    if (baseMs < periodDurationMs(t.targetPeriod)) notify(t.callbacks, t.tail)
  }

  const baseSubFor = (symbol: SymbolInfo, period: Period): BaseSubscription => {
    const k = stateKey(symbol, period)
    if (baseSubs.has(k)) return baseSubs.get(k)!
    const sub: BaseSubscription = {
      symbol, period, native: new Set(), targets: new Map(),
      forward: bar => { notify(sub.native, bar); sub.targets.forEach(t => emitTarget(t, bar, periodDurationMs(period))) }
    }
    baseSubs.set(k, sub); base.subscribe(symbol, period, sub.forward)
    return sub
  }

  const releaseBase = (sub: BaseSubscription) => {
    if (sub.native.size || sub.targets.size) return
    base.unsubscribe(sub.symbol, sub.period, sub.forward)
    baseSubs.delete(stateKey(sub.symbol, sub.period))
  }

  const feed: AggregatingDatafeed = {
    subscribeConnection: l => base.subscribeConnection?.(l) ?? (() => {}),
    async getHistoryKLineData (symbol, period, from, to) {
      if (!isNative(period)) {
        configLoad ??= feed.config().then(() => {}, () => {})
        if (baseIntervals === null) await configLoad
        const bp = basePeriodFor(period)
        if (bp) {
          const first = bucketStart(from, period)
          const bars = await base.getHistoryKLineData(symbol, bp, first, to)
          const agg = aggregateBars(bars, period)
          if (agg.length) {
            const k = stateKey(symbol, period), t = targets.get(k), tail = agg[agg.length - 1], lastBase = bars[bars.length - 1]
            if (!t) {
              const s = seeds.get(k)
              if (!s?.tail || tail.timestamp >= s.tail.timestamp) seeds.set(k, { tail: { ...tail }, lastBase })
            } else if (!t.tail || tail.timestamp > t.tail.timestamp) { t.tail = { ...tail }; t.lastBase = lastBase }
          }
          return agg.filter(b => b.timestamp >= first && b.timestamp <= to)
        }
      }
      return base.getHistoryKLineData(symbol, period, from, to)
    },
    subscribe (symbol, period, cb) {
      const k = stateKey(symbol, period), bp = isNative(period) ? null : basePeriodFor(period)
      if (!bp) { baseSubFor(symbol, period).native.add(cb); return }
      const existing = targets.get(k)
      if (existing) { existing.callbacks.add(cb); return }
      const seed = seeds.get(k); seeds.delete(k)
      const target: TargetState = { targetKey: k, targetPeriod: period, symbol, callbacks: new Set([cb]), tail: seed?.tail ?? null, lastBase: seed?.lastBase ?? null, baseKey: stateKey(symbol, bp) }
      targets.set(k, target); baseSubFor(symbol, bp).targets.set(k, target)
    },
    unsubscribe (symbol, period, cb) {
      const k = stateKey(symbol, period), t = targets.get(k)
      if (t?.callbacks.delete(cb)) {
        if (!t.callbacks.size) {
          targets.delete(k)
          const sub = baseSubs.get(t.baseKey)
          if (sub) { sub.targets.delete(k); releaseBase(sub) }
        }
        return
      }
      const sub = baseSubs.get(k)
      if (sub?.native.delete(cb)) releaseBase(sub)
    },
    async config () {
      const cfg = await base.config?.() ?? { exchanges: [] }, custom = customSorted()
      baseIntervals = cfg.intervals ?? null
      return custom.length ? { ...cfg, intervals: mergePeriods(cfg.intervals ?? [], custom) } : cfg
    },
    searchSymbols: base.searchSymbols?.bind(base),
    resolveSymbol: base.resolveSymbol ? async name => {
      const info = await base.resolveSymbol!(name), custom = customSorted()
      return info.intervals && custom.length ? { ...info, intervals: mergePeriods(info.intervals, custom) } : info
    } : undefined,
    getServerTime: base.getServerTime?.bind(base),
    declareInterval: p => { declared.set(`${p.multiplier}${p.timespan}`, p) },
    destroy: () => { (base as Datafeed & { destroy?: () => void }).destroy?.() }
  }
  return feed
}
