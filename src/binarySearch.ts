import type { KLineData } from 'klinecharts'

/** First index with `bars[i].timestamp >= target`, or `bars.length`. */
export const lowerBoundTimestamp = (bars: readonly KLineData[], target: number): number => {
  let lo = 0
  let hi = bars.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (bars[mid].timestamp < target) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** First index with `bars[i].timestamp > target`, or `bars.length`. */
export const upperBoundTimestamp = (bars: readonly KLineData[], target: number): number => {
  let lo = 0
  let hi = bars.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (bars[mid].timestamp <= target) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * Slice a timestamp-sorted `KLineData[]` by `[left, right)` (or `[left, right]`
 * when `inclusiveRight` is true) in O(log N + K) instead of O(N) filtering.
 */
export const sliceByTimestampRange = (
  bars: readonly KLineData[],
  left: number,
  right: number,
  inclusiveRight = false
): KLineData[] => {
  if (bars.length === 0 || left > right) return []
  const start = lowerBoundTimestamp(bars, left)
  const end = right === Infinity
    ? bars.length
    : (inclusiveRight ? upperBoundTimestamp(bars, right) : lowerBoundTimestamp(bars, right))
  if (start >= end) return []
  return bars.slice(start, end)
}
