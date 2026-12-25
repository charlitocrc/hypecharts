import { describe, expect, it } from 'vitest'
import type { KLineData } from 'klinecharts'
import { createExchangeDatafeed, createStaticDatafeed } from './static'
import type { BuiltinExchange } from '../types'

const bars: KLineData[] = [
  { timestamp: 3000, open: 102, high: 105, low: 101, close: 104, volume: 30 },
  { timestamp: 1000, open: 100, high: 103, low: 99, close: 101, volume: 10 },
  { timestamp: 2000, open: 101, high: 104, low: 100, close: 102, volume: 20 }
]
const sym = { ticker: 'TEST' }
const per = { multiplier: 1, timespan: 'minute', text: '1m' }

describe('createStaticDatafeed', () => {
  it('sorts bars and filters by requested range', async () => {
    const feed = createStaticDatafeed(bars)
    const slice = await feed.getHistoryKLineData(sym, per, 1000, 2000)
    expect(slice.map(b => b.timestamp)).toEqual([1000, 2000])
  })

  it('falls back to all bars when requested range is outside data bounds', async () => {
    const feed = createStaticDatafeed(bars)
    const all = await feed.getHistoryKLineData(sym, per, 9000, 10000)
    expect(all.map(b => b.timestamp)).toEqual([1000, 2000, 3000])
  })

  it('supports async source loaders and live push() updates', async () => {
    const feed = createStaticDatafeed(async () => bars)
    const received: KLineData[] = []
    const cb = (b: KLineData) => received.push(b)
    feed.subscribe(sym, per, cb)
    const loaded = await feed.getHistoryKLineData(sym, per, 0, 5000)
    expect(loaded).toHaveLength(3)

    const next: KLineData = { timestamp: 4000, open: 104, high: 106, low: 103, close: 105, volume: 40 }
    feed.push(next)
    expect(received).toEqual([next])

    feed.unsubscribe(sym, per, cb)
    feed.push({ timestamp: 5000, open: 105, high: 107, low: 104, close: 106, volume: 50 })
    expect(received).toHaveLength(1)
  })
})

describe('createExchangeDatafeed', () => {
  it('instantiates all 9 built-in exchanges', () => {
    const exchanges: BuiltinExchange[] = [
      'binance', 'hyperliquid', 'bybit', 'okx', 'coinbase', 'kraken', 'kucoin', 'dydx', 'lighter'
    ]
    for (const ex of exchanges) {
      const feed = createExchangeDatafeed(ex)
      expect(typeof feed.getHistoryKLineData).toBe('function')
      expect(typeof feed.subscribe).toBe('function')
      expect(typeof feed.unsubscribe).toBe('function')
    }
  })
})
