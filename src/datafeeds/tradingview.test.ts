import { describe, expect, it } from 'vitest'
import {
  createUdfDatafeed,
  fromTradingViewDatafeed,
  fromTvResolution,
  toTvResolution,
  type TradingViewDatafeed
} from './tradingview'

describe('TradingView resolution conversion', () => {
  it('converts HypeCharts periods to and from TradingView resolutions', () => {
    expect(toTvResolution({ multiplier: 1, timespan: 'minute', text: '1m' })).toBe('1')
    expect(toTvResolution({ multiplier: 1, timespan: 'hour', text: '1h' })).toBe('60')
    expect(toTvResolution({ multiplier: 1, timespan: 'day', text: '1d' })).toBe('1D')
    expect(toTvResolution({ multiplier: 5, timespan: 'second', text: '5s' })).toBe('5S')

    expect(fromTvResolution('15')).toEqual({ multiplier: 15, timespan: 'minute', text: '15m' })
    expect(fromTvResolution('240')).toEqual({ multiplier: 4, timespan: 'hour', text: '4h' })
    expect(fromTvResolution('D')).toEqual({ multiplier: 1, timespan: 'day', text: '1d' })
    expect(fromTvResolution('1W')).toEqual({ multiplier: 1, timespan: 'week', text: '1w' })
  })
})

describe('fromTradingViewDatafeed', () => {
  it('adapts callback-based TradingView JS API to Promise-based Datafeed', async () => {
    let activeTick: ((bar: any) => void) | null = null
    let unsubscribedGuid = ''
    const tvFeed: TradingViewDatafeed = {
      onReady: cb => cb({ exchanges: [{ value: 'NASDAQ', name: 'NASDAQ' }], supported_resolutions: ['1', '60', '1D'] }),
      resolveSymbol: (name, onResolve) => onResolve({ name, exchange: 'NASDAQ', pricescale: 1000 }),
      getBars: (_sym, _res, _params, onResult) => onResult([
        { time: 1700000000000, open: 10, high: 12, low: 9, close: 11, volume: 100 }
      ]),
      subscribeBars: (_sym, _res, onTick) => { activeTick = onTick },
      unsubscribeBars: guid => { unsubscribedGuid = guid },
      getServerTime: cb => cb(1700000005)
    }

    const feed = fromTradingViewDatafeed(tvFeed)
    const cfg = await feed.config!()
    expect(cfg.exchanges).toEqual([{ key: 'NASDAQ', name: 'NASDAQ' }])

    const sym = await feed.resolveSymbol!('AAPL')
    expect(sym.pricePrecision).toBe(3)

    const bars = await feed.getHistoryKLineData(sym, { multiplier: 1, timespan: 'hour', text: '1h' }, 0, 1700000000000)
    expect(bars).toHaveLength(1)
    expect(bars[0].close).toBe(11)

    const ticks: number[] = []
    const cb = (b: { close: number }) => ticks.push(b.close)
    feed.subscribe(sym, { multiplier: 1, timespan: 'hour', text: '1h' }, cb)
    activeTick!({ time: 1700003600000, open: 11, high: 13, low: 10, close: 12.5, volume: 50 })
    expect(ticks).toEqual([12.5])

    feed.unsubscribe(sym, { multiplier: 1, timespan: 'hour', text: '1h' }, cb)
    expect(unsubscribedGuid).toMatch(/^hc_tv_/)
    expect(await feed.getServerTime!()).toBe(1700000005000)
  })
})

describe('createUdfDatafeed', () => {
  it('parses UDF /config, /symbols, /history, and /time responses', async () => {
    const mockFetch = async (url: string) => {
      const body = url.includes('/config')
        ? { exchanges: [{ value: 'NYSE', name: 'NYSE' }], supported_resolutions: ['60', '1D'] }
        : url.includes('/symbols')
          ? { name: 'BTCUSD', exchange: 'NYSE', pricescale: 100 }
          : url.includes('/history')
            ? { s: 'ok', t: [1700000000, 1700003600], o: [100, 102], h: [105, 106], l: [99, 101], c: [102, 104], v: [10, 20] }
            : '1700004000'
      return {
        ok: true,
        status: 200,
        json: async () => body,
        text: async () => String(body)
      } as unknown as Response
    }

    const feed = createUdfDatafeed('https://udf.example.com', { pollIntervalMs: 0, fetch: mockFetch as typeof fetch })
    const cfg = await feed.config!()
    expect(cfg.exchanges).toEqual([{ key: 'NYSE', name: 'NYSE' }])
    const sym = await feed.resolveSymbol!('BTCUSD')
    expect(sym.pricePrecision).toBe(2)
    const bars = await feed.getHistoryKLineData(sym, { multiplier: 1, timespan: 'hour', text: '1h' }, 1700000000000, 1700003600000)
    expect(bars.map(b => b.close)).toEqual([102, 104])
    expect(await feed.getServerTime!()).toBe(1700004000000)
  })
})
