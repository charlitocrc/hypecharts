import { describe, expect, it } from 'vitest'
import type { KLineData } from 'klinecharts'
import {
  buildStudySourceBars,
  collectDownstreamIds,
  formatStudySource,
  isStudySource,
  listAvailableStudySources,
  parseStudySource,
  topologicalStudyOrder
} from './studySource'
import { ichimoku } from './index'
import { williamsAlligator } from './second-wave'

const makeBars = (n: number): KLineData[] =>
  Array.from({ length: n }, (_, i) => ({
    timestamp: 1700000000000 + i * 60_000,
    open: 100 + i,
    high: 102 + i,
    low: 98 + i,
    close: 101 + i,
    volume: 10
  }))

describe('Study-on-study source helpers', () => {
  it('formats and parses study source keys safely', () => {
    const key = formatStudySource('RSI~2', 'rsi')
    expect(isStudySource(key)).toBe(true)
    expect(parseStudySource(key)).toEqual({ indicatorId: 'RSI~2', plotKey: 'rsi' })
    expect(parseStudySource('close')).toBeNull()
    expect(parseStudySource('study:invalid')).toBeNull()
  })

  it('builds synthetic OHLCV bars from a source indicator plot with warmup seeding', () => {
    const bars = makeBars(4)
    const rsiRes = [{}, { rsi: 45 }, { rsi: 55 }, { rsi: 62 }]
    const mapped = buildStudySourceBars(bars, rsiRes, 'rsi')
    expect(mapped.map(b => b.close)).toEqual([45, 45, 55, 62])
    expect(mapped[2].timestamp).toBe(bars[2].timestamp)
  })

  it('lists available study sources while excluding self', () => {
    const opts = listAvailableStudySources([
      { id: 'RSI', figures: [{ key: 'rsi', title: 'RSI: ' }] },
      { id: 'EMA', figures: [{ key: 'ema', title: 'EMA: ' }] }
    ], 'EMA')
    expect(opts).toEqual([{ value: 'study:RSI:rsi', label: 'RSI (RSI)' }])
  })

  it('orders chained study dependencies topologically and blocks indirect cycles', () => {
    const ordered = topologicalStudyOrder([
      { id: 'C', dependsOn: 'B' },
      { id: 'B', dependsOn: 'A' },
      { id: 'A' }
    ])
    expect(ordered.map(x => x.id)).toEqual(['A', 'B', 'C'])

    const blocked = collectDownstreamIds([
      { id: 'B', dependsOn: 'A' },
      { id: 'C', dependsOn: 'B' }
    ], 'A')
    expect([...blocked].sort()).toEqual(['A', 'B', 'C'])
  })
})

describe('Forward-plot projection beyond last bar', () => {
  it('computes future displaced Ichimoku spans in extendData', () => {
    const bars = makeBars(80)
    const indObj: any = { calcParams: [9, 26, 52, 26] }
    ichimoku.calc(bars, indObj)
    expect(indObj.extendData?.future?.length).toBe(26)
    expect(typeof indObj.extendData.future[0].spanA).toBe('number')
    expect(typeof indObj.extendData.future[0].spanB).toBe('number')
  })

  it('computes future shifted Alligator lines in extendData', () => {
    const bars = makeBars(40)
    const indObj: any = { calcParams: [13, 8, 8, 5, 5, 3] }
    williamsAlligator.calc(bars, indObj)
    expect(indObj.extendData?.future?.jaw?.length).toBe(8)
    expect(indObj.extendData?.future?.teeth?.length).toBe(5)
    expect(indObj.extendData?.future?.lips?.length).toBe(3)
    expect(typeof indObj.extendData.future.jaw[0]).toBe('number')
  })
})
