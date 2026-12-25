import { describe, expect, it } from 'vitest'
import {
  parseBybitInstruments,
  parseBybitKlines,
  parseBybitWsKline,
  toBybitInterval,
  toBybitSymbol
} from './bybit'
import {
  parseOkxCandles,
  parseOkxInstruments,
  toOkxBar,
  toOkxInstId
} from './okx'
import {
  parseCoinbaseCandles,
  parseCoinbaseProducts,
  toCoinbaseGranularity,
  toCoinbaseProductId
} from './coinbase'
import {
  parseKrakenOhlc,
  parseKrakenPairs,
  parseKrakenWsOhlc,
  toKrakenInterval,
  toKrakenWsSymbol
} from './kraken'
import { parseKucoinCandles, parseKucoinSymbols, toKucoinInterval, toKucoinSymbol } from './kucoin'
import { parseDydxCandles, parseDydxMarkets, toDydxMarket, toDydxResolution } from './dydx'
import { parseLighterCandles, parseLighterMarkets, toLighterResolution } from './lighter'

describe('Tier 1 exchange datafeed parsers', () => {
  it('parses Bybit intervals, symbols, REST klines (newest-first), WS klines, and instruments', () => {
    expect(toBybitInterval({ multiplier: 15, timespan: 'minute', text: '15m' })).toBe('15')
    expect(toBybitInterval({ multiplier: 4, timespan: 'hour', text: '4h' })).toBe('240')
    expect(toBybitInterval({ multiplier: 1, timespan: 'day', text: '1d' })).toBe('D')
    expect(toBybitSymbol({ ticker: 'BTC' })).toBe('BTCUSDT')

    const bars = parseBybitKlines({
      result: {
        list: [
          ['1700000900000', '101', '105', '100', '104', '20'],
          ['1700000000000', '100', '102', '99', '101', '10']
        ]
      }
    })
    expect(bars.map(b => b.timestamp)).toEqual([1700000000000, 1700000900000])
    expect(parseBybitWsKline({ data: [{ start: 1700000900000, open: '101', high: '105', low: '100', close: '104', volume: '20' }] }))
      .toEqual({ timestamp: 1700000900000, open: 101, high: 105, low: 100, close: 104, volume: 20 })

    const inst = parseBybitInstruments({
      result: { list: [{ symbol: 'BTCUSDT', baseCoin: 'BTC', quoteCoin: 'USDT', status: 'Trading', priceFilter: { tickSize: '0.10' }, lotSizeFilter: { qtyStep: '0.001' } }] }
    })
    expect(inst[0]).toMatchObject({ ticker: 'BTCUSDT', pricePrecision: 1, volumePrecision: 3 })
  })

  it('parses OKX bars, instIds, candles, and instruments', () => {
    expect(toOkxBar({ multiplier: 1, timespan: 'hour', text: '1h' })).toBe('1H')
    expect(toOkxInstId({ ticker: 'ETH' }, 'SPOT')).toBe('ETH-USDT')
    expect(toOkxInstId({ ticker: 'ETH' }, 'SWAP')).toBe('ETH-USDT-SWAP')

    const bars = parseOkxCandles({
      data: [
        ['1700003600000', '2000', '2050', '1990', '2040', '50'],
        ['1700000000000', '1980', '2010', '1970', '2000', '40']
      ]
    })
    expect(bars.map(b => b.timestamp)).toEqual([1700000000000, 1700003600000])

    const inst = parseOkxInstruments({
      data: [{ instId: 'BTC-USDT', baseCcy: 'BTC', quoteCcy: 'USDT', state: 'live', tickSz: '0.1', lotSz: '0.0001' }]
    })
    expect(inst[0]).toMatchObject({ ticker: 'BTC-USDT', pricePrecision: 1, volumePrecision: 4 })
  })

  it('parses Coinbase granularities, products, and [time, low, high, open, close, vol] candles', () => {
    expect(toCoinbaseGranularity({ multiplier: 15, timespan: 'minute', text: '15m' })).toBe(900)
    expect(toCoinbaseProductId({ ticker: 'SOL' })).toBe('SOL-USD')

    const bars = parseCoinbaseCandles([
      [1700000900, 99, 105, 101, 104, 25],
      [1700000000, 98, 102, 100, 101, 12]
    ])
    expect(bars).toEqual([
      { timestamp: 1700000000000, open: 100, high: 102, low: 98, close: 101, volume: 12 },
      { timestamp: 1700000900000, open: 101, high: 105, low: 99, close: 104, volume: 25 }
    ])

    const prods = parseCoinbaseProducts([
      { id: 'BTC-USD', base_currency: 'BTC', quote_currency: 'USD', quote_increment: '0.01', base_increment: '0.00000001', status: 'online' }
    ])
    expect(prods[0]).toMatchObject({ ticker: 'BTC-USD', pricePrecision: 2, volumePrecision: 8 })
  })

  it('parses Kraken intervals, XBT->BTC normalization, REST OHLC, WS v2 OHLC, and pairs', () => {
    expect(toKrakenInterval({ multiplier: 4, timespan: 'hour', text: '4h' })).toBe(240)
    expect(toKrakenWsSymbol({ ticker: 'XBT/USD' })).toBe('BTC/USD')

    const bars = parseKrakenOhlc({
      result: {
        XXBTZUSD: [
          [1700000000, '35000.0', '35500.0', '34900.0', '35400.0', '35200.0', '12.5', 100]
        ],
        last: 1700000000
      }
    })
    expect(bars).toEqual([{ timestamp: 1700000000000, open: 35000, high: 35500, low: 34900, close: 35400, volume: 12.5 }])

    const wsBar = parseKrakenWsOhlc({
      data: [{ interval_begin: '2023-11-14T22:13:20.000Z', open: 35000, high: 35500, low: 34900, close: 35400, volume: 12.5 }]
    })
    expect(wsBar?.open).toBe(35000)

    const pairs = parseKrakenPairs({
      result: { XXBTZUSD: { wsname: 'XBT/USD', altname: 'XBTUSD', pair_decimals: 1, lot_decimals: 8, status: 'online' } }
    })
    expect(pairs[0]).toMatchObject({ ticker: 'BTC/USD', restPair: 'XBTUSD', pricePrecision: 1 })
  })

  it('parses KuCoin, dYdX v4, and Lighter intervals, markets, and candles', () => {
    expect(toKucoinInterval({ multiplier: 15, timespan: 'minute', text: '15m' })).toBe('15min')
    expect(toKucoinSymbol({ ticker: 'BTC' })).toBe('BTC-USDT')
    expect(parseKucoinCandles({ data: [['1700000000', '100', '104', '106', '99', '42', '4200']] }))
      .toEqual([{ timestamp: 1700000000000, open: 100, high: 106, low: 99, close: 104, volume: 42 }])
    expect(parseKucoinSymbols({ data: [{ symbol: 'BTC-USDT', baseCurrency: 'BTC', quoteCurrency: 'USDT', priceIncrement: '0.1', baseIncrement: '0.0001', enableTrading: true }] })[0])
      .toMatchObject({ ticker: 'BTC-USDT', pricePrecision: 1, volumePrecision: 4 })

    expect(toDydxResolution({ multiplier: 4, timespan: 'hour', text: '4h' })).toBe('4HOURS')
    expect(toDydxMarket({ ticker: 'ETH' })).toBe('ETH-USD')
    expect(parseDydxCandles({ candles: [{ startedAt: '2023-11-14T22:13:20.000Z', open: '2000', high: '2050', low: '1990', close: '2040', baseTokenVolume: '15' }] })[0])
      .toMatchObject({ open: 2000, high: 2050, low: 1990, close: 2040, volume: 15 })
    expect(parseDydxMarkets({ markets: { 'BTC-USD': { ticker: 'BTC-USD', status: 'ACTIVE', tickSize: '1', stepSize: '0.001', volume24H: '5000000' } } })[0])
      .toMatchObject({ ticker: 'BTC-USD', pricePrecision: 0, volumePrecision: 3, volume24h: 5000000 })

    expect(toLighterResolution({ multiplier: 1, timespan: 'hour', text: '1h' })).toBe('1h')
    expect(parseLighterMarkets({ order_book_details: [{ market_id: 0, symbol: 'ETH', market_type: 'perp', price_decimals: 2, size_decimals: 4, daily_quote_token_volume: 1200000 }] })[0])
      .toMatchObject({ marketId: 0, ticker: 'ETH', marketType: 'perp', pricePrecision: 2, volumePrecision: 4 })
    expect(parseLighterCandles({ c: [{ t: 1700000000, o: 2000, h: 2040, l: 1980, c: 2025, v: 90 }] }))
      .toEqual([{ timestamp: 1700000000000, open: 2000, high: 2040, low: 1980, close: 2025, volume: 90 }])
  })
})
