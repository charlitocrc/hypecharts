import type { IndicatorDrawCallback, IndicatorTemplate, KLineData } from 'klinecharts'
import {
  closes, fillTriangle, ind, optionalEma, positiveInt, positiveNumber,
  rollingStdDev, simpleMovingAverage, toSingle, vols, type Value
} from './math'

export type MaCrossKind = 'golden' | 'death'
interface CrossResult { fast?: number; slow?: number }

export const bollingerPercentB = ind('BBB', {
  shortName: '%B', params: [20, 2], guides: [0, 1], figures: [['percent', '%B: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 20), m = positiveNumber(calcParams[1], 2), c = closes(data)
    const mid = simpleMovingAverage(c, p), sd = rollingStdDev(c, p)
    return data.map((b, i) => {
      if (mid[i] === undefined || sd[i] === undefined || sd[i] === 0) return {}
      return { percent: (b.close - (mid[i]! - m * sd[i]!)) / (2 * m * sd[i]!) }
    })
  }
})

export const standardDeviation = ind('STDDEV', {
  shortName: 'Std Dev', params: [20], precision: 4, minValue: 0, figures: [['value', 'Std Dev: ']],
  calc: (data, { calcParams }) => toSingle(rollingStdDev(closes(data), positiveInt(calcParams[0], 20)))
})

const priceOverlay = (name: 'TYP' | 'MED', shortName: string, fn: (b: KLineData) => number) => ind(name, {
  shortName, price: true, precision: 4, figures: [['value', `${shortName}: `]],
  calc: data => data.map(b => ({ value: fn(b) }))
})

export const typicalPrice = priceOverlay('TYP', 'Typical Price', b => (b.high + b.low + b.close) / 3)
export const medianPrice = priceOverlay('MED', 'Median Price', b => (b.high + b.low) / 2)

export const priceOscillator = ind('PPO', {
  shortName: 'Price Oscillator', params: [12, 26], precision: 4, guides: [0],
  figures: [['ppo', 'PPO: '], ['absolute', 'Absolute: ']],
  calc: (data, { calcParams }) => {
    const c = closes(data), fast = optionalEma(c, positiveInt(calcParams[0], 12)), slow = optionalEma(c, positiveInt(calcParams[1], 26))
    return data.map((_, i) => fast[i] === undefined || slow[i] === undefined ? {} : {
      ppo: slow[i] === 0 ? undefined : (fast[i]! - slow[i]!) / slow[i]! * 100,
      absolute: fast[i]! - slow[i]!
    })
  }
})

export const volumeOscillator = ind('VO', {
  shortName: 'Volume Oscillator', params: [5, 10], guides: [0], figures: [['value', 'VO: ']],
  calc: (data, { calcParams }) => {
    const v = vols(data), fast = simpleMovingAverage(v, positiveInt(calcParams[0], 5)), slow = simpleMovingAverage(v, positiveInt(calcParams[1], 10))
    return data.map((_, i) => fast[i] === undefined || !slow[i] ? {} : { value: (fast[i]! - slow[i]!) / slow[i]! * 100 })
  }
})

export const detectMaCrosses = (fast: Value[], slow: Value[]): Array<MaCrossKind | undefined> => {
  const out: Array<MaCrossKind | undefined> = new Array(fast.length).fill(undefined)
  for (let i = 1; i < fast.length; i++) {
    const pf = fast[i - 1], ps = slow[i - 1], cf = fast[i], cs = slow[i]
    if (pf === undefined || ps === undefined || cf === undefined || cs === undefined) continue
    if (pf <= ps && cf > cs) out[i] = 'golden'
    else if (pf >= ps && cf < cs) out[i] = 'death'
  }
  return out
}

const drawCrossMarkers: IndicatorDrawCallback = ({ ctx, indicator, visibleRange, xAxis, yAxis }) => {
  const rows = indicator.result as CrossResult[]
  const crosses = detectMaCrosses(rows.map(r => r.fast), rows.map(r => r.slow))
  for (let i = Math.max(1, visibleRange.from), to = Math.min(rows.length, visibleRange.to); i < to; i++) {
    const kind = crosses[i], row = rows[i]
    if (!kind || row.fast === undefined || row.slow === undefined) continue
    ctx.fillStyle = kind === 'golden' ? '#26a69a' : '#ef5350'
    fillTriangle(ctx, xAxis.convertToPixel(i), (yAxis.convertToPixel(row.fast) + yAxis.convertToPixel(row.slow)) / 2 + (kind === 'golden' ? 10 : -10), kind === 'golden' ? 1 : -1)
  }
  return false
}

const maCrossInd = (name: 'MACROSS' | 'MAEMACROSS' | 'EMACROSS', shortName: string, fk: 'sma' | 'ema', sk: 'sma' | 'ema') => ind<CrossResult>(name, {
  shortName, price: true, params: [9, 21], precision: 4,
  figures: [['fast', 'Fast: '], ['slow', 'Slow: ']], draw: drawCrossMarkers,
  calc: (data, { calcParams }) => {
    const c = closes(data)
    const fast = (fk === 'ema' ? optionalEma : simpleMovingAverage)(c, positiveInt(calcParams[0], 9))
    const slow = (sk === 'ema' ? optionalEma : simpleMovingAverage)(c, positiveInt(calcParams[1], 21))
    return data.map((_, i) => fast[i] === undefined || slow[i] === undefined ? {} : { fast: fast[i], slow: slow[i] })
  }
})

export const maCross = maCrossInd('MACROSS', 'MA Cross', 'sma', 'sma')
export const maEmaCross = maCrossInd('MAEMACROSS', 'MA with EMA Cross', 'sma', 'ema')
export const emaCross = maCrossInd('EMACROSS', 'EMA Cross', 'ema', 'ema')

const indicators: IndicatorTemplate[] = [
  bollingerPercentB, standardDeviation, typicalPrice, medianPrice,
  priceOscillator, volumeOscillator, maCross, maEmaCross, emaCross
]
export default indicators
