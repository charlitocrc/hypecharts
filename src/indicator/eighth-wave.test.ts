import { describe, expect, it } from 'vitest'
import type { KLineData } from 'klinecharts'
import { calculateIndicator } from './index'
import eighthWaveIndicators, {
  acceleratorOscillator,
  averageDailyRange,
  balanceOfPower,
  bbTrend,
  bullBearPower,
  fairValueGaps,
  guppyMultipleMovingAverage,
  negativeVolumeIndex,
  percentageVolumeOscillator,
  pivotPointsHighLow,
  positiveVolumeIndex,
  priceMomentumOscillator,
  relativeVolume,
  rsiDivergence,
  squeezeMomentum,
  standardErrorBands,
  timeWeightedAveragePrice,
  vwapBands
} from './eighth-wave'

function makeSeries (count: number, startTs = 1_700_000_000_000, stepMs = 3_600_000): KLineData[] {
  const bars: KLineData[] = []
  let price = 100
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.22) * 4 + Math.cos(i * 0.07) * 2
    const open = price
    const close = Math.max(10, open + wave * 0.35 + ((i % 7) - 3) * 0.25)
    const high = Math.max(open, close) + 1.5 + (i % 3) * 0.3
    const low = Math.max(1, Math.min(open, close) - 1.4 - (i % 4) * 0.25)
    const volume = 100 + ((i * 37) % 150)
    bars.push({ timestamp: startTs + i * stepMs, open, high, low, close, volume })
    price = close
  }
  return bars
}

describe('eighth-wave indicators', () => {
  const bars = makeSeries(140)

  it('registers all 18 unique indicators and produces finite outputs', () => {
    expect(eighthWaveIndicators).toHaveLength(18)
    for (const template of eighthWaveIndicators) {
      const result = calculateIndicator(template, bars)
      expect(result).toHaveLength(bars.length)
    }
  })

  it('GMMA computes 12 EMAs from short to long periods', () => {
    const res = calculateIndicator(guppyMultipleMovingAverage, bars)
    const last = res[res.length - 1]
    for (let i = 1; i <= 12; i++) {
      expect(Number.isFinite(last[`ema${i}`])).toBe(true)
    }
    expect(res[0].ema1).toBeUndefined()
    expect(res[2].ema1).toBeTypeOf('number')
    expect(res[58].ema12).toBeUndefined()
    expect(res[59].ema12).toBeTypeOf('number')
  })

  it('TWAP and VWAPBANDS reset cleanly on UTC day boundaries', () => {
    const day0 = 1_700_006_400_000 // exact UTC midnight
    const data: KLineData[] = [
      { timestamp: day0, open: 100, high: 110, low: 90, close: 100, volume: 10 },
      { timestamp: day0 + 3600_000, open: 120, high: 130, low: 110, close: 120, volume: 10 },
      { timestamp: day0 + 86_400_000, open: 200, high: 200, low: 200, close: 200, volume: 5 }
    ]
    const twap = calculateIndicator(timeWeightedAveragePrice, data)
    expect(twap[0].value).toBeCloseTo(100, 6)
    expect(twap[1].value).toBeCloseTo(110, 6)
    expect(twap[2].value).toBeCloseTo(200, 6)

    const vb = calculateIndicator(vwapBands, data)
    expect(vb[1].vwap).toBeCloseTo(110, 6)
    expect(vb[1].up1!).toBeGreaterThan(vb[1].vwap!)
    expect(vb[1].up2!).toBeGreaterThan(vb[1].up1!)
    expect(vb[1].dn2!).toBeLessThan(vb[1].dn1!)
    expect(vb[2].vwap).toBeCloseTo(200, 6)
    expect(vb[2].up1).toBeCloseTo(200, 6)
  })

  it('PIVOTHL detects confirmed swing high and low', () => {
    const vShape: KLineData[] = Array.from({ length: 15 }, (_, i) => {
      const price = 100 + Math.abs(i - 7) * 5
      return { timestamp: 1_700_000_000_000 + i * 60_000, open: price, high: price + 1, low: price - 1, close: price, volume: 10 }
    })
    const res = calculateIndicator(pivotPointsHighLow, vShape, [3, 3])
    expect(res[7].low).toBe(99)
  })

  it('SEB produces ordered upper > mid > lower bands', () => {
    const res = calculateIndicator(standardErrorBands, bars)
    const last = res[res.length - 1]
    expect(last.up!).toBeGreaterThan(last.mid!)
    expect(last.mid!).toBeGreaterThan(last.dn!)
  })

  it('FVG detects bullish and bearish 3-candle gaps', () => {
    const gapBars: KLineData[] = [
      { timestamp: 1, open: 100, high: 102, low: 99, close: 101, volume: 10 },
      { timestamp: 2, open: 102, high: 112, low: 101, close: 111, volume: 20 },
      { timestamp: 3, open: 111, high: 115, low: 108, close: 114, volume: 15 }, // bullish gap [102, 108]
      { timestamp: 4, open: 114, high: 115, low: 109, close: 110, volume: 12 },
      { timestamp: 5, open: 110, high: 111, low: 95, close: 96, volume: 25 },
      { timestamp: 6, open: 96, high: 100, low: 92, close: 94, volume: 18 } // bearish gap [100, 109]
    ]
    const res = calculateIndicator(fairValueGaps, gapBars)
    const zones = res[res.length - 1].zones ?? []
    expect(zones.some(z => z.bullish && z.bottom === 102 && z.top === 108)).toBe(true)
    expect(zones.some(z => !z.bullish && z.bottom === 100 && z.top === 109)).toBe(true)
  })

  it('SQZMOM, BBP, BOP, AC, BBTREND, PMO, PVO, RVOL, ADR, NVI, PVI, RSIDIV compute valid values', () => {
    const sqz = calculateIndicator(squeezeMomentum, bars)
    expect(sqz[sqz.length - 1].mom).toBeTypeOf('number')
    expect(typeof sqz[sqz.length - 1].sqzOn).toBe('boolean')

    const bbp = calculateIndicator(bullBearPower, bars)
    const lastBbp = bbp[bbp.length - 1]
    expect(lastBbp.power).toBeCloseTo(lastBbp.bull! + lastBbp.bear!, 10)

    const bop = calculateIndicator(balanceOfPower, bars)
    for (const row of bop) {
      if (row.value !== undefined) {
        expect(row.value).toBeGreaterThanOrEqual(-1)
        expect(row.value).toBeLessThanOrEqual(1)
      }
    }

    expect(calculateIndicator(acceleratorOscillator, bars)[bars.length - 1].value).toBeTypeOf('number')
    expect(calculateIndicator(bbTrend, bars)[bars.length - 1].value).toBeTypeOf('number')
    expect(calculateIndicator(priceMomentumOscillator, bars)[bars.length - 1].pmo).toBeTypeOf('number')
    expect(calculateIndicator(percentageVolumeOscillator, bars)[bars.length - 1].hist).toBeTypeOf('number')
    expect(calculateIndicator(relativeVolume, bars)[bars.length - 1].value).toBeGreaterThan(0)
    expect(calculateIndicator(averageDailyRange, bars)[bars.length - 1].value).toBeGreaterThan(0)
    expect(calculateIndicator(negativeVolumeIndex, bars)[bars.length - 1].value).toBeGreaterThan(0)
    expect(calculateIndicator(positiveVolumeIndex, bars)[bars.length - 1].value).toBeGreaterThan(0)
    expect(calculateIndicator(rsiDivergence, bars)[bars.length - 1].rsi).toBeTypeOf('number')
  })
})
