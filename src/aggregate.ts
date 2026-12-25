import type { KLineData } from 'klinecharts'
import { periodDurationMs } from './symbolSelect'
import type { Period } from './types'

const DAY_MS = 86_400_000
const FIRST_MONDAY_MS = 4 * DAY_MS
const UNIT_CHAR: Record<string, string> = { tick: 'T', second: 's', minute: 'm', hour: 'h', day: 'd', week: 'w', month: 'M' }

export const isCalendar = (p: Period): boolean => p.timespan === 'week' || p.timespan === 'month'

export function bucketStart (timestamp: number, period: Period): number {
  if (period.timespan === 'month') {
    const d = new Date(timestamp), start = Math.floor((d.getUTCFullYear() * 12 + d.getUTCMonth()) / period.multiplier) * period.multiplier
    return Date.UTC(Math.floor(start / 12), start % 12)
  }
  const ms = periodDurationMs(period), anchor = period.timespan === 'week' ? FIRST_MONDAY_MS : 0
  if (!Number.isFinite(ms) || ms <= 0) return timestamp
  return Math.floor((timestamp - anchor) / ms) * ms + anchor
}

export function bucketEnd (start: number, period: Period): number {
  if (period.timespan !== 'month') return start + periodDurationMs(period)
  const d = new Date(start)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + period.multiplier)
}

export function mergeIntoBucket (bucket: KLineData, bar: KLineData): KLineData {
  bucket.high = Math.max(bucket.high, bar.high)
  bucket.low = Math.min(bucket.low, bar.low)
  bucket.close = bar.close
  bucket.volume = (bucket.volume ?? 0) + (bar.volume ?? 0)
  return bucket
}

export const newBucket = (timestamp: number, bar: KLineData): KLineData =>
  ({ timestamp, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume ?? 0 })

export function aggregateBars (bars: KLineData[], period: Period): KLineData[] {
  const ms = periodDurationMs(period)
  if (!Number.isFinite(ms) || ms <= 0) return bars
  const out: KLineData[] = []
  let current: KLineData | null = null, currentStart = Number.NaN
  for (const bar of bars) {
    const start = bucketStart(bar.timestamp, period)
    if (start === currentStart && current) mergeIntoBucket(current, bar)
    else { if (current) out.push(current); currentStart = start; current = newBucket(start, bar) }
  }
  if (current) out.push(current)
  return out
}

export function pickBasePeriod (period: Period, candidates: Period[]): Period | null {
  const targetMs = periodDurationMs(period)
  const usable = candidates.filter(c => {
    const ms = periodDurationMs(c)
    if (ms <= 0 || ms >= targetMs || targetMs % ms !== 0) return false
    return isCalendar(c) ? c.timespan === period.timespan : (!isCalendar(period) || DAY_MS % ms === 0)
  })
  return usable.length ? usable.reduce((a, b) => periodDurationMs(b) > periodDurationMs(a) ? b : a) : null
}

export const periodText = (multiplier: number, timespan: Period['timespan']): string => `${multiplier}${UNIT_CHAR[timespan]}`

export function parsePeriodText (text: string): Period | null {
  const m = /^(\d+)([TsmhdwM])$/.exec(text), multiplier = m ? Number(m[1]) : 0
  if (!m || !Number.isInteger(multiplier) || multiplier < 1) return null
  const timespan = (Object.keys(UNIT_CHAR) as Array<Period['timespan']>).find(u => UNIT_CHAR[u] === m[2])
  return timespan ? { multiplier, timespan, text } : null
}
