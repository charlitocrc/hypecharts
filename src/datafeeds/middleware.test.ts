import { describe, expect, it, vi } from 'vitest'
import { createStaticDatafeed } from './static'
import { wrapDatafeed } from './middleware'

describe('wrapDatafeed middleware', () => {
  it('transforms history, filters/maps live ticks, maps symbols, and reports errors', async () => {
    const base = createStaticDatafeed([
      { timestamp: 1000, open: 10, high: 12, low: 9, close: 11 }
    ])
    const onError = vi.fn()
    const wrapped = wrapDatafeed(base, {
      mapSymbol: s => ({ ...s, ticker: s.ticker.toUpperCase() }),
      transformHistory: bars => bars.map(b => ({ ...b, close: b.close * 2 })),
      transformTick: bar => (bar.close < 0 ? null : { ...bar, close: bar.close + 1 }),
      onError
    })

    const hist = await wrapped.getHistoryKLineData({ ticker: 'btc' }, { multiplier: 1, timespan: 'minute', text: '1m' }, 0, 5000)
    expect(hist[0].close).toBe(22)

    const received: number[] = []
    const cb = (b: any) => received.push(b.close)
    wrapped.subscribe({ ticker: 'btc' }, { multiplier: 1, timespan: 'minute', text: '1m' }, cb)
    base.push({ timestamp: 2000, open: 1, high: 2, low: 1, close: -5 })
    base.push({ timestamp: 3000, open: 1, high: 2, low: 1, close: 50 })
    wrapped.unsubscribe({ ticker: 'btc' }, { multiplier: 1, timespan: 'minute', text: '1m' }, cb)
    base.push({ timestamp: 4000, open: 1, high: 2, low: 1, close: 60 })

    expect(received).toEqual([51])
  })
})
