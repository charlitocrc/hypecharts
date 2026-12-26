import type { KLineData } from 'klinecharts'
import { aggregateBars, bucketStart } from '../aggregate'
import type { Period } from '../types'
import type { PineValue } from './types'

/**
 * Parses Pine Script timeframe strings into HypeChart `Period` objects.
 * Supports:
 * - Bare minutes: `"1"`, `"5"`, `"15"`, `"60"`, `"240"`
 * - Suffixed units: `"15S"`, `"5m"`, `"1H"`, `"4H"`, `"1D"`, `"D"`, `"1W"`, `"W"`, `"1M"`, `"M"`
 */
export function parsePineTimeframe (tf: string): Period | null {
  const s = tf.trim()
  if (!s) return null

  if (/^\d+$/.test(s)) {
    const mins = parseInt(s, 10)
    if (mins <= 0) return null
    if (mins % 60 === 0) {
      const hrs = mins / 60
      return { multiplier: hrs, timespan: 'hour', text: `${hrs}h` }
    }
    return { multiplier: mins, timespan: 'minute', text: `${mins}m` }
  }

  const m = /^(\d*)([sSmMhHdDwWM])$/.exec(s)
  if (!m) return null
  const mult = m[1] ? parseInt(m[1], 10) : 1
  if (mult <= 0) return null
  const unit = m[2]

  if (unit === 's' || unit === 'S') return { multiplier: mult, timespan: 'second', text: `${mult}s` }
  if (unit === 'm') return { multiplier: mult, timespan: 'minute', text: `${mult}m` }
  if (unit === 'h' || unit === 'H') return { multiplier: mult, timespan: 'hour', text: `${mult}h` }
  if (unit === 'd' || unit === 'D') return { multiplier: mult, timespan: 'day', text: `${mult}d` }
  if (unit === 'w' || unit === 'W') return { multiplier: mult, timespan: 'week', text: `${mult}w` }
  if (unit === 'M') return { multiplier: mult, timespan: 'month', text: `${mult}M` }
  return null
}

/**
 * Resolves the bar series for `request.security(symbol, timeframe, expr)`.
 * 1. Checks `securityData["SYMBOL|TF"]`, `securityData["SYMBOL"]`, `securityData["TF"]`.
 * 2. If same-symbol (or empty symbol), aggregates `baseBars` to the target Pine timeframe.
 */
export function resolveSecurityBars (
  symbol: string,
  timeframe: string,
  baseBars: KLineData[],
  currentTicker: string,
  securityData?: Record<string, KLineData[]>
): { bars: KLineData[]; period: Period | null } {
  const period = parsePineTimeframe(timeframe)

  if (securityData) {
    const keys = [
      `${symbol}|${timeframe}`,
      symbol,
      timeframe
    ].filter(Boolean)
    for (const k of keys) {
      if (securityData[k]) {
        return { bars: securityData[k], period }
      }
    }
  }

  // Same-symbol higher-timeframe aggregation from base bars
  const isSameSymbol = !symbol || symbol === currentTicker
  if (isSameSymbol && period) {
    return { bars: aggregateBars(baseBars, period), period }
  }

  return { bars: baseBars, period }
}

/**
 * Aligns an evaluated HTF value array onto the base chart's bar indices,
 * respecting Pine's `lookahead` (`lookahead_off` avoids future leak!) and `gaps` (`gaps_off` vs `gaps_on`).
 */
export function alignSecuritySeries (
  baseBars: KLineData[],
  secBars: KLineData[],
  secValues: PineValue[],
  period: Period | null,
  gaps: 'gaps_off' | 'gaps_on',
  lookahead: 'lookahead_off' | 'lookahead_on'
): PineValue[] {
  const out = new Array<PineValue>(baseBars.length).fill(null)
  if (secBars.length === 0 || baseBars.length === 0) return out

  // Map each base bar to the index of its corresponding security bucket
  const bucketIdxByBase = new Array<number>(baseBars.length).fill(-1)
  let sIdx = 0

  for (let i = 0; i < baseBars.length; i++) {
    const baseKey = period ? bucketStart(baseBars[i].timestamp, period) : baseBars[i].timestamp
    while (sIdx + 1 < secBars.length && secBars[sIdx + 1].timestamp <= baseKey) {
      sIdx++
    }
    if (secBars[sIdx].timestamp <= baseKey) {
      bucketIdxByBase[i] = sIdx
    }
  }

  let lastEmittedBucket = -1
  let lastVal: PineValue = null

  for (let i = 0; i < baseBars.length; i++) {
    const curBucket = bucketIdxByBase[i]
    if (curBucket < 0) {
      out[i] = null
      continue
    }

    if (lookahead === 'lookahead_on') {
      // Lookahead ON: uses the current bucket's value immediately
      const val = secValues[curBucket] ?? null
      if (gaps === 'gaps_on') {
        out[i] = curBucket !== lastEmittedBucket ? val : null
      } else {
        out[i] = val
      }
      lastEmittedBucket = curBucket
    } else {
      // Lookahead OFF (Pine default): only expose a bucket once the NEXT bucket starts
      // (or on the final base bar of a bucket if it's the last bar? In Pine historical bars,
      // `curBucket - 1` is the latest fully closed HTF bar, preventing future-data leakage!)
      const isBucketEnd = i === baseBars.length - 1 || bucketIdxByBase[i + 1] !== curBucket
      const closedBucket = isBucketEnd ? curBucket : curBucket - 1

      if (closedBucket < 0) {
        out[i] = null
      } else if (closedBucket !== lastEmittedBucket) {
        lastVal = secValues[closedBucket] ?? null
        lastEmittedBucket = closedBucket
        out[i] = lastVal
      } else {
        out[i] = gaps === 'gaps_on' ? null : lastVal
      }
    }
  }

  return out
}
