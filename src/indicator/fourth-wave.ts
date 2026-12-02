import type { IndicatorTemplate } from 'klinecharts'
import {
  atrSeries, closes, highs, hl2, ind, lows, positiveInt, positiveNumber,
  rollingExtrema, rollingStdDev, rollingSum, simpleMovingAverage, trueRange
} from './math'

export const kama = ind('KAMA', {
  price: true, params: [10, 2, 30], precision: 4, figures: [['value', 'KAMA: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 10)
    const fast = 2 / (positiveInt(calcParams[1], 2) + 1), slow = 2 / (positiveInt(calcParams[2], 30) + 1)
    const out: Array<{ value?: number }> = data.map(() => ({}))
    let vol = 0, val: number | undefined
    for (let i = 1; i < data.length; i++) {
      const c = data[i].close
      vol += Math.abs(c - data[i - 1].close)
      if (i > p) vol -= Math.abs(data[i - p].close - data[i - p - 1].close)
      if (i < p) continue
      const er = vol <= 0 ? 0 : Math.min(1, Math.abs(c - data[i - p].close) / vol)
      const sc = (er * (fast - slow) + slow) ** 2
      val = (val ?? data[i - 1].close) + sc * (c - (val ?? data[i - 1].close))
      out[i] = { value: val }
    }
    return out
  }
})

export const chandelierExit = ind('CE', {
  shortName: 'Chandelier Exit', price: true, params: [22, 3], precision: 4,
  figures: [['long', 'Long Stop: ', '#26a69a'], ['short', 'Short Stop: ', '#ef5350']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 22), m = positiveNumber(calcParams[1], 3)
    const atr = atrSeries(data, p), hi = rollingExtrema(highs(data), p, 'max'), lo = rollingExtrema(lows(data), p, 'min')
    const out: Array<{ long?: number; short?: number }> = data.map(() => ({}))
    let lStop: number | undefined, sStop: number | undefined, dir = 1
    for (let i = 0; i < data.length; i++) {
      if (atr[i] === undefined || hi[i] === undefined || lo[i] === undefined) continue
      const c = data[i].close, pc = i > 0 ? data[i - 1].close : c
      let nl = hi[i]! - m * atr[i]!, ns = lo[i]! + m * atr[i]!
      if (lStop !== undefined && pc > lStop) nl = Math.max(nl, lStop)
      if (sStop !== undefined && pc < sStop) ns = Math.min(ns, sStop)
      if (sStop !== undefined && c > sStop) dir = 1
      else if (lStop !== undefined && c < lStop) dir = -1
      lStop = nl; sStop = ns
      out[i] = dir === 1 ? { long: lStop } : { short: sStop }
    }
    return out
  }
})

export const choppinessIndex = ind('CHOP', {
  shortName: 'Choppiness Index', params: [14], bounds: [0, 100], guides: [38.2, 61.8],
  figures: [['value', 'CHOP: ']],
  calc: (data, { calcParams }) => {
    const p = Math.max(2, positiveInt(calcParams[0], 14))
    const trS = rollingSum(trueRange(data), p), hi = rollingExtrema(highs(data), p, 'max'), lo = rollingExtrema(lows(data), p, 'min')
    const logP = Math.log10(p)
    return data.map((_, i) => {
      const r = hi[i] === undefined || lo[i] === undefined ? 0 : hi[i]! - lo[i]!
      return r > 0 ? { value: 100 * Math.log10(trS[i] / r) / logP } : {}
    })
  }
})

export const fisherTransform = ind('FISHER', {
  shortName: 'Fisher Transform', params: [9], guides: [1.5, 0.75, 0, -0.75, -1.5],
  figures: [['fisher', 'Fisher: '], ['trigger', 'Trigger: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 9), med = hl2(data)
    const hi = rollingExtrema(med, p, 'max'), lo = rollingExtrema(med, p, 'min')
    const out: Array<{ fisher?: number; trigger?: number }> = data.map(() => ({}))
    let val = 0, fish: number | undefined
    for (let i = 0; i < data.length; i++) {
      if (hi[i] === undefined || lo[i] === undefined) continue
      const pos = hi[i] === lo[i] ? 0 : (med[i] - lo[i]!) / (hi[i]! - lo[i]!) - 0.5
      val = Math.max(-0.999, Math.min(0.999, 0.66 * pos + 0.67 * val))
      const trigger = fish
      fish = 0.5 * Math.log((1 + val) / (1 - val)) + 0.5 * (fish ?? 0)
      out[i] = { fisher: fish, trigger }
    }
    return out
  }
})

export const bollingerBandWidth = ind('BBW', {
  shortName: 'Bollinger BandWidth', params: [20, 2, 125], minValue: 0,
  figures: [['bbw', 'BBW: '], ['expansion', 'Highest Expansion: ', '#ef5350'], ['contraction', 'Lowest Contraction: ', '#26a69a']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 20), m = positiveNumber(calcParams[1], 2), lb = positiveInt(calcParams[2], 125)
    const c = closes(data), mean = simpleMovingAverage(c, p), sd = rollingStdDev(c, p)
    const widths: number[] = []
    for (let i = p - 1; i < data.length; i++) {
      widths.push(mean[i] ? 2 * m * sd[i]! / mean[i]! * 100 : 0)
    }
    const exp = rollingExtrema(widths, lb, 'max'), con = rollingExtrema(widths, lb, 'min')
    return data.map((_, i) => {
      const k = i - p + 1
      return k < 0 ? {} : { bbw: widths[k], expansion: exp[k], contraction: con[k] }
    })
  }
})

const fourthWaveIndicators: IndicatorTemplate[] = [kama, chandelierExit, choppinessIndex, fisherTransform, bollingerBandWidth]
export default fourthWaveIndicators
