import type { KLineData } from 'klinecharts'
import type { Period } from './types'
import { periodDurationMs } from './symbolSelect'

export function shiftChartTime (ts: number, steps: number, p: Period): number {
  if (p.timespan !== 'month' && p.timespan !== 'year') return ts + steps * periodDurationMs(p)
  const d = new Date(ts), months = p.multiplier * (p.timespan === 'year' ? 12 : 1), whole = Math.floor(steps)
  const at = (s: number) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + s * months, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds())
  const from = at(whole)
  return from + (at(whole + 1) - from) * (steps - whole)
}

export function chartTimeAtIndex (data: KLineData[], index: number, p: Period): number | undefined {
  if (!data.length || !Number.isFinite(index)) return undefined
  if (index < 0) return shiftChartTime(data[0].timestamp, index, p)
  const last = data.length - 1
  if (index >= last) return shiftChartTime(data[last].timestamp, index - last, p)
  const i = Math.floor(index)
  return data[i].timestamp + (data[i + 1].timestamp - data[i].timestamp) * (index - i)
}

function outerIndex (edge: number, ts: number, p: Period): number {
  if (p.timespan !== 'month' && p.timespan !== 'year') return (ts - edge) / periodDurationMs(p)
  const o = new Date(edge), t = new Date(ts), months = p.multiplier * (p.timespan === 'year' ? 12 : 1)
  let w = Math.floor(((t.getUTCFullYear() - o.getUTCFullYear()) * 12 + t.getUTCMonth() - o.getUTCMonth()) / months)
  while (shiftChartTime(edge, w, p) > ts) w--
  while (shiftChartTime(edge, w + 1, p) <= ts) w++
  const from = shiftChartTime(edge, w, p)
  return w + (ts - from) / (shiftChartTime(edge, w + 1, p) - from)
}

export function chartIndexAtTime (data: KLineData[], ts: number, p: Period): number | undefined {
  if (!data.length || !Number.isFinite(ts) || !(periodDurationMs(p) > 0)) return undefined
  const last = data.length - 1
  if (ts < data[0].timestamp) return outerIndex(data[0].timestamp, ts, p)
  if (ts >= data[last].timestamp) return last + outerIndex(data[last].timestamp, ts, p)
  let lo = 0, hi = last
  while (lo + 1 < hi) { const mid = (lo + hi) >>> 1; if (data[mid].timestamp <= ts) lo = mid; else hi = mid }
  return lo + (ts - data[lo].timestamp) / (data[hi].timestamp - data[lo].timestamp)
}

export function containingChartIndex (data: KLineData[], ts: number, p: Period): number | undefined {
  if (!data.length || ts < data[0].timestamp || !Number.isFinite(ts)) return undefined
  let lo = 0, hi = data.length
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (data[mid].timestamp <= ts) lo = mid + 1; else hi = mid }
  return ts < shiftChartTime(data[lo - 1].timestamp, 1, p) ? lo - 1 : undefined
}
