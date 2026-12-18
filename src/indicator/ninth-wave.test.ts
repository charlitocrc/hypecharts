import { describe, expect, it } from 'vitest'
import type { KLineData } from 'klinecharts'
import { calculateIndicator } from './index'
import {
  accumulativeSwingIndex,
  chopZone,
  cumulativeVolumeDelta,
  majorityRule,
  movingAverageChannel,
  movingAverageHamming,
  movingAverageRibbon,
  ninthWaveIndicators,
  performance,
  pringSpecialK,
  rankCorrelationIndex,
  standardError,
  technicalRatings,
  trendStrengthIndex,
  woodiesCci
} from './ninth-wave'

const makeBars = (n: number, fn: (i: number) => number): KLineData[] =>
  Array.from({ length: n }, (_, i) => {
    const close = fn(i)
    const open = i === 0 ? close : fn(i - 1)
    return {
      timestamp: 1_700_000_000_000 + i * 3_600_000,
      open,
      high: Math.max(open, close) + 2,
      low: Math.min(open, close) - 2,
      close,
      volume: 100 + i * 5
    }
  })

describe('ninth wave indicators', () => {
  const rising = makeBars(120, i => 100 + i)
  const oscillating = makeBars(120, i => 100 + Math.sin(i / 4) * 10)

  it('registers all 14 unique ninth-wave indicators', () => {
    const names = ninthWaveIndicators.map(t => t.name)
    expect(names).toHaveLength(14)
    expect(new Set(names).size).toBe(14)
  })

  it('computes MA_RIBBON, MA_HAMMING, and MA_CHANNEL on rising data', () => {
    const ribbon = calculateIndicator(movingAverageRibbon, rising)
    expect(ribbon[ribbon.length - 1].ema1).toBeGreaterThan(ribbon[ribbon.length - 1].ema6!)

    const hamming = calculateIndicator(movingAverageHamming, rising, [9])
    expect(hamming[7].value).toBeUndefined()
    expect(hamming[8].value).toBeCloseTo(104, 1)

    const ch = calculateIndicator(movingAverageChannel, rising, [20])
    const last = ch[ch.length - 1]
    expect(last.upper!).toBeGreaterThan(last.middle!)
    expect(last.middle!).toBeGreaterThan(last.lower!)
  })

  it('computes MAJORITY_RULE, RCI, TREND_STRENGTH, and STD_ERR accurately on a straight uptrend', () => {
    const mr = calculateIndicator(majorityRule, rising, [14])
    expect(mr[mr.length - 1].value).toBe(100)

    const rci = calculateIndicator(rankCorrelationIndex, rising, [9])
    expect(rci[rci.length - 1].value).toBeCloseTo(100, 4)

    const tsi = calculateIndicator(trendStrengthIndex, rising, [14])
    expect(tsi[tsi.length - 1].value).toBeCloseTo(1, 5)

    const se = calculateIndicator(standardError, rising, [21])
    expect(se[se.length - 1].value).toBeCloseTo(0, 6)
  })

  it('computes CHOP_ZONE, ASI, WOODIES_CCI, SPECIAL_K, PERFORMANCE, TECH_RATINGS, and CVD', () => {
    const cz = calculateIndicator(chopZone, rising)
    expect(cz[cz.length - 1].value).toBe(1)
    expect(cz[cz.length - 1].angle!).toBeGreaterThan(0)

    const asi = calculateIndicator(accumulativeSwingIndex, rising, [10])
    expect(asi[0].value).toBe(0)
    expect(asi[asi.length - 1].value!).toBeGreaterThan(0)

    const wcci = calculateIndicator(woodiesCci, oscillating, [14, 6])
    expect(wcci[wcci.length - 1].cci).toBeDefined()
    expect(wcci[wcci.length - 1].turbo).toBeDefined()

    const sk = calculateIndicator(pringSpecialK, rising, [9])
    expect(sk[sk.length - 1].value!).toBeGreaterThan(0)
    expect(sk[sk.length - 1].signal!).toBeGreaterThan(0)

    const perf = calculateIndicator(performance, rising)
    expect(perf[0].value).toBe(0)
    expect(perf[perf.length - 1].value).toBeCloseTo(119, 4)

    const tr = calculateIndicator(technicalRatings, rising, [14])
    expect(tr[tr.length - 1].value!).toBeGreaterThan(0)

    const cvd = calculateIndicator(cumulativeVolumeDelta, rising)
    expect(cvd[cvd.length - 1].cvd!).toBeGreaterThan(0)
  })
})
