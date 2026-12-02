import type { KLineData } from 'klinecharts'
import type { Period } from './types'
import { chartIndexAtTime, chartTimeAtIndex } from './multiChartTime'
import { periodDurationMs } from './symbolSelect'

export interface ChartTimeRange { from: number, to: number }
export interface ChartViewportMember { data: KLineData[], period: Period, width: number }

export function constrainChartRange (requested: ChartTimeRange, members: ChartViewportMember[]): ChartTimeRange {
  const fallback = Number.isFinite(requested.from) && Number.isFinite(requested.to) && requested.to > requested.from ? { ...requested } : { from: 0, to: 1 }
  const usable = members.filter(m => m.data.length > 0 && Number.isFinite(m.width) && m.width > 0 &&
    Number.isFinite(m.data[0].timestamp) && Number.isFinite(m.data[m.data.length - 1].timestamp) && periodDurationMs(m.period) > 0)
  if (!usable.length) return fallback
  let earliestRight = -Infinity, latestRight = Infinity
  for (const m of usable) {
    const n = m.data.length, vis = Math.min(2, n)
    const min = chartTimeAtIndex(m.data, vis - 0.5, m.period), max = chartTimeAtIndex(m.data, n - vis - 0.5 + m.width, m.period)
    if (min === undefined || max === undefined || !Number.isFinite(min) || !Number.isFinite(max)) return fallback
    earliestRight = Math.max(earliestRight, min); latestRight = Math.min(latestRight, max)
  }
  if (earliestRight > latestRight) return fallback
  const to = Math.max(earliestRight, Math.min(latestRight, fallback.to))
  let earliestLeft = -Infinity, latestLeft = Infinity
  for (const m of usable) {
    const right = chartIndexAtTime(m.data, to, m.period)
    if (right === undefined || !Number.isFinite(right)) return fallback
    const min = chartTimeAtIndex(m.data, right - m.width, m.period)
    const max = chartTimeAtIndex(m.data, Math.min(right - m.width / 50, m.data.length - Math.min(2, m.data.length) - 0.5), m.period)
    if (min === undefined || max === undefined || !Number.isFinite(min) || !Number.isFinite(max)) return fallback
    earliestLeft = Math.max(earliestLeft, min); latestLeft = Math.min(latestLeft, max)
  }
  if (earliestLeft > latestLeft) return fallback
  const from = Math.max(earliestLeft, Math.min(latestLeft, fallback.from))
  return Number.isFinite(from) && Number.isFinite(to) && to > from ? { from, to } : fallback
}
