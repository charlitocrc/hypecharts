import { describe, expect, it } from 'vitest'
import type { KLineData } from 'klinecharts'
import { computeSessionOverlay, isExtendedHoursBar } from './sessions'
import { parsePeriodText, periodText } from './aggregate'
import { barsFromTicks, isTickPeriod } from './datafeeds/tradeBars'
import { resolveChartTypeForPeriod } from './chartType'
import { CandleType } from 'klinecharts'

const bar = (ts: number, c = 100): KLineData => ({ timestamp: ts, open: c, high: c + 1, low: c - 1, close: c, volume: 10 })

describe('Session breaks and extended hours', () => {
  it('computes UTC day breaks and extended-hours spans in one pass', () => {
    const day0 = Date.UTC(2026, 0, 1, 12, 0) // extended (before 13:30)
    const reg0 = Date.UTC(2026, 0, 1, 14, 0) // regular (13:30..20:00)
    const post0 = Date.UTC(2026, 0, 1, 21, 0) // extended (after 20:00)
    const day1 = Date.UTC(2026, 0, 2, 14, 0) // new day, regular
    const bars = [bar(day0), bar(reg0), bar(post0), bar(day1)]

    const result = computeSessionOverlay(bars, {
      showBreaks: true,
      regularHours: { startMinuteUtc: 13 * 60 + 30, endMinuteUtc: 20 * 60 }
    })
    expect(result).not.toBeNull()
    expect(result!.breakIndices).toEqual([3])
    expect(result!.extendedSpans).toEqual([
      { startIndex: 0, endIndex: 0 },
      { startIndex: 2, endIndex: 2 }
    ])
  })

  it('handles overnight regular sessions wrapping past midnight UTC', () => {
    const win = { startMinuteUtc: 22 * 60, endMinuteUtc: 6 * 60 }
    expect(isExtendedHoursBar(Date.UTC(2026, 0, 1, 23, 0), win)).toBe(false)
    expect(isExtendedHoursBar(Date.UTC(2026, 0, 1, 3, 0), win)).toBe(false)
    expect(isExtendedHoursBar(Date.UTC(2026, 0, 1, 12, 0), win)).toBe(true)
  })
})

describe('Tick intervals and second-bar candles', () => {
  it('parses and formats tick periods (e.g. 10T, 100T)', () => {
    const p = parsePeriodText('100T')
    expect(p).toEqual({ multiplier: 100, timespan: 'tick', text: '100T' })
    expect(isTickPeriod(p!)).toBe(true)
    expect(periodText(10, 'tick')).toBe('10T')
  })

  it('aggregates trade ticks into N-tick OHLCV bars', () => {
    const bars = barsFromTicks([
      { price: 100, size: 1, time: 1000 },
      { price: 102, size: 2, time: 1100 },
      { price: 99, size: 3, time: 1200 },
      { price: 105, size: 4, time: 1300 },
      { price: 104, size: 5, time: 1400 }
    ], 2)
    expect(bars).toHaveLength(3)
    expect(bars[0]).toEqual({ timestamp: 1000, open: 100, high: 102, low: 100, close: 102, volume: 3 })
    expect(bars[1]).toEqual({ timestamp: 1200, open: 99, high: 105, low: 99, close: 105, volume: 7 })
    expect(bars[2]).toEqual({ timestamp: 1400, open: 104, high: 104, low: 104, close: 104, volume: 5 })
  })

  it('unlocks candle rendering on second periods when allowSecondCandles is true', () => {
    const sec = { multiplier: 1, timespan: 'second', text: '1s' }
    expect(resolveChartTypeForPeriod(sec, CandleType.CandleSolid)).toBe(CandleType.Line)
    expect(resolveChartTypeForPeriod(sec, CandleType.CandleSolid, true)).toBe(CandleType.CandleSolid)
  })
})
