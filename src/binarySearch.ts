import type { KLineData } from 'klinecharts'

const searchBound = (bars: readonly KLineData[], target: number, inclusive: boolean): number => {
  let lo = 0, hi = bars.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (inclusive ? bars[mid].timestamp <= target : bars[mid].timestamp < target) lo = mid + 1; else hi = mid
  }
  return lo
}

export const lowerBoundTimestamp = (bars: readonly KLineData[], target: number): number => searchBound(bars, target, false)
export const upperBoundTimestamp = (bars: readonly KLineData[], target: number): number => searchBound(bars, target, true)

export const sliceByTimestampRange = (bars: readonly KLineData[], left: number, right: number, inclusiveRight = false): KLineData[] => {
  if (!bars.length || left > right) return []
  const start = lowerBoundTimestamp(bars, left)
  const end = right === Infinity ? bars.length : searchBound(bars, right, inclusiveRight)
  return start >= end ? [] : bars.slice(start, end)
}
