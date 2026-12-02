import type { KLineData } from 'klinecharts'
import { bucketEnd } from './aggregate'
import { periodDurationMs } from './symbolSelect'
import type { Datafeed, Period, SymbolInfo } from './types'
import { symbolKey } from './persist'
import { validProfileBar } from './volumeProfile'

export const MAX_PROFILE_BARS = 5000
export interface ProfileSource {
  bars: KLineData[]; detailedParents: number; detailedTimestamps?: number[]; fallbackParents: number
  period?: Period; state: 'ready' | 'loading' | 'unavailable'; unsupported?: boolean
}

export function profileDetailPeriod (parent: Period, periods: Period[], from: number, to: number): Period | undefined {
  const dur = periodDurationMs(parent)
  return periods.filter(p => {
    const ms = periodDurationMs(p)
    return ['minute', 'hour', 'day'].includes(p.timespan) && ms > 0 && ms < dur &&
      Math.ceil((to - from) / ms) <= MAX_PROFILE_BARS && (parent.timespan === 'month' ? 86_400_000 % ms === 0 : dur % ms === 0)
  }).sort((a, b) => periodDurationMs(a) - periodDurationMs(b))[0]
}

export function profileSource (parents: KLineData[], parentPeriod: Period, detail: KLineData[], detailPeriod?: Period, now = Date.now()): ProfileSource {
  const byTime = new Map(detail.filter(validProfileBar).map(b => [b.timestamp, b]))
  const bars: KLineData[] = [], detailedTimestamps: number[] = []
  let detailedParents = 0, fallbackParents = 0
  const step = detailPeriod ? periodDurationMs(detailPeriod) : 0
  for (const parent of parents) {
    const end = bucketEnd(parent.timestamp, parentPeriod), expected = step > 0 ? (end - parent.timestamp) / step : 0
    const children: KLineData[] = []
    if (validProfileBar(parent) && end <= now && Number.isInteger(expected) && expected > 0 && expected <= MAX_PROFILE_BARS) {
      for (let t = parent.timestamp; t < end; t += step) { const b = byTime.get(t); if (!b) break; children.push(b) }
    }
    const vol = children.reduce((s, b) => s + (b.volume ?? 0), 0)
    const sameVol = Math.abs(vol - (parent.volume ?? 0)) <= Math.max(1e-8, Math.abs(parent.volume ?? 0) * 1e-6)
    const samePx = children.length > 0 && children[0].open === parent.open && children[children.length - 1].close === parent.close &&
      Math.max(...children.map(b => b.high)) === parent.high && Math.min(...children.map(b => b.low)) === parent.low
    if (children.length === expected && expected > 0 && sameVol && samePx) {
      bars.push(...children); detailedParents++; detailedTimestamps.push(parent.timestamp)
    } else { bars.push(parent); fallbackParents++ }
  }
  return { bars, detailedParents, detailedTimestamps, fallbackParents, period: detailPeriod, state: 'ready' }
}

export class ProfileHistory {
  private epoch = 0
  private pendingRequest: Promise<KLineData[]> | undefined
  private cache = new Map<string, { promise: Promise<KLineData[]>, settled: boolean }>()
  reset () { this.epoch++; this.cache.clear() }
  cancelPending () { this.epoch++; for (const [k, e] of this.cache) if (!e.settled) this.cache.delete(k) }

  load (feed: Datafeed, symbol: SymbolInfo, period: Period, from: number, to: number, onError?: (cause: unknown) => void): Promise<KLineData[]> {
    const step = periodDurationMs(period)
    if (!(step > 0) || !Number.isFinite(from) || !Number.isFinite(to) || to <= from || Math.ceil((to - from) / step) > MAX_PROFILE_BARS) return Promise.resolve([])
    const key = `${symbolKey(symbol)}|${period.multiplier}${period.timespan}|${from}|${to}`, cached = this.cache.get(key)
    if (cached) return cached.promise
    const epoch = this.epoch
    const job = (async () => {
      const bars = new Map<number, KLineData>()
      for (let cursor = from; cursor < to; cursor += step * 500) {
        if (epoch !== this.epoch) return []
        while (this.pendingRequest) await this.pendingRequest.catch(() => {})
        if (epoch !== this.epoch) return []
        const req = feed.getHistoryKLineData(symbol, period, cursor, Math.min(to, cursor + step * 500) - 1)
        this.pendingRequest = req
        let page: KLineData[]
        try { page = await req } finally { if (this.pendingRequest === req) this.pendingRequest = undefined }
        if (epoch !== this.epoch) return []
        for (const b of page) if (validProfileBar(b) && b.timestamp >= from && b.timestamp < to) bars.set(b.timestamp, b)
      }
      return [...bars.values()].sort((a, b) => a.timestamp - b.timestamp)
    })()
    const entry = { promise: job.catch(c => { if (epoch === this.epoch) onError?.(c); return [] }), settled: false }
    entry.promise = entry.promise.then(bars => { entry.settled = true; return bars })
    this.cache.set(key, entry)
    if (this.cache.size > 4) this.cache.delete(this.cache.keys().next().value as string)
    return entry.promise
  }
}
