import type { IndicatorTemplate } from 'klinecharts'
import {
  atrSeries, closes, highs, ind, lows, optionalEma, percentRank, positiveInt,
  positiveNumber, rateOfChange, rollingExtrema, rollingRms, rollingStdDev,
  rsiSeries, simpleMovingAverage, toRows, trueRange, wilderAverage, type Value
} from './math'

const logReturns = (c: number[]): number[] => c.slice(1).map((v, i) => Math.log(v / c[i]))
const annualize = (v: number, bpy: number): number => Math.sqrt(bpy) * v * 100

export const chaikinVolatility = ind('CHAVOL', {
  shortName: 'Chaikin Volatility', params: [10, 10], figures: [['value', 'CHV: ']],
  calc: (data, { calcParams }) => {
    const ema = optionalEma(data.map(b => b.high - b.low), positiveInt(calcParams[0], 10))
    const span = positiveInt(calcParams[1], 10)
    return data.map((_, i) => {
      const base = ema[i - span], cur = ema[i]
      return base === undefined || cur === undefined || base === 0 ? {} : { value: (cur - base) / base * 100 }
    })
  }
})

export const relativeVolatilityIndex = ind('RVI', {
  shortName: 'Rel Volatility Index', params: [10, 14], bounds: [0, 100], figures: [['value', 'RVI: ']],
  calc: (data, { calcParams }) => {
    const dev = rollingStdDev(closes(data), positiveInt(calcParams[0], 10)), sm = positiveInt(calcParams[1], 14)
    let sUp = 0, sDn = 0, aUp = 0, aDn = 0, cnt = 0
    return data.map((b, i) => {
      const d = dev[i]
      if (i === 0 || d === undefined) return {}
      const up = b.close > data[i - 1].close ? d : 0, dn = b.close < data[i - 1].close ? d : 0
      if (cnt < sm) { sUp += up; sDn += dn; if (++cnt < sm) return {}; aUp = sUp / sm; aDn = sDn / sm }
      else { aUp = (aUp * (sm - 1) + up) / sm; aDn = (aDn * (sm - 1) + dn) / sm }
      const tot = aUp + aDn
      return { value: tot === 0 ? 50 : aUp / tot * 100 }
    })
  }
})

const volEstimator = (name: string, shortName: string, title: string, fn: (v: number[], p: number) => Value[]) => ind(name, {
  shortName, params: [10, 252], minValue: 0, figures: [['value', title]],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 10), bpy = positiveNumber(calcParams[1], 252)
    const series = fn(logReturns(closes(data)), p)
    return data.map((_, i) => series[i - 1] === undefined ? {} : { value: annualize(series[i - 1]!, bpy) })
  }
})

export const volatilityCloseToClose = volEstimator('C2C', 'Volatility C2C', 'C2C: ', rollingRms)
export const volatilityZeroTrendCloseToClose = volEstimator('C2CZT', 'Volatility C2C ZT', 'C2C ZT: ', rollingStdDev)

export const volatilityOhlc = ind('VOHLC', {
  shortName: 'Volatility O-H-L-C', params: [10, 252], minValue: 0, figures: [['value', 'O-H-L-C: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 10), bpy = positiveNumber(calcParams[1], 252)
    const sq = data.map((b, i) => i === 0 ? 0 :
      Math.log(b.open / data[i - 1].close) ** 2 + Math.log(b.high / b.open) ** 2 +
      Math.log(b.low / b.high) ** 2 + Math.log(b.close / b.low) ** 2)
    let sum = 0
    return data.map((_, i) => {
      sum += sq[i]
      if (i >= p) sum -= sq[i - p]
      return i < p ? {} : { value: annualize(Math.sqrt(sum / (4 * p)), bpy) }
    })
  }
})

export const ulcerIndex = ind('UI', {
  shortName: 'Ulcer Index', params: [14], minValue: 0, figures: [['value', 'UI: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 14), c = closes(data), hi = rollingExtrema(c, p, 'max')
    const ms = simpleMovingAverage(c.map((v, i) => hi[i] === undefined ? undefined : ((v - hi[i]!) / hi[i]! * 100) ** 2), p)
    return ms.map(v => v === undefined ? {} : { value: Math.sqrt(v) })
  }
})

export const volatilityStop = ind<{ up?: number; down?: number }>('VSTOP', {
  shortName: 'Volatility Stop', price: true, params: [20, 2], precision: 4,
  figures: [['up', 'Up: ', '#26a69a'], ['down', 'Down: ', '#ef5350']],
  calc: (data, { calcParams }) => {
    const atr = wilderAverage(trueRange(data), positiveInt(calcParams[0], 20)), k = positiveNumber(calcParams[1], 2)
    const out: Array<{ up?: number; down?: number }> = data.map(() => ({}))
    let ub: number | undefined, db: number | undefined, stop: number | undefined
    for (let i = 0; i < data.length; i++) {
      const a = atr[i]
      if (a === undefined) continue
      const b = data[i], up = b.low - k * a, dn = b.high + k * a, pc = i > 0 ? data[i - 1].close : b.close
      const pu = ub, pd = db
      ub = (pd !== undefined && pc < pd) || pc > (pu ?? up) ? Math.max(up, pu ?? up) : up
      db = (pu !== undefined && pc > pu) || pc < (pd ?? dn) ? Math.min(dn, pd ?? dn) : dn
      if (i > 0 && pc > (pu ?? up)) stop = ub
      else if (i > 0 && pc < (pd ?? dn)) stop = db
      else stop = stop ?? db
      if (b.close >= stop) out[i].up = stop
      else out[i].down = stop
    }
    return out
  }
})

export const chandeKrollStop = ind('CKS', {
  shortName: 'Chande Kroll Stop', price: true, params: [10, 9, 1], precision: 4,
  figures: [['long', 'Long Stop: ', '#26a69a'], ['short', 'Short Stop: ', '#ef5350']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 10), off = positiveInt(calcParams[1], 9), k = positiveNumber(calcParams[2], 1)
    const atr = atrSeries(data, p), hi = rollingExtrema(highs(data), p, 'max'), lo = rollingExtrema(lows(data), p, 'min')
    const sh = p - 1
    const ls = rollingExtrema(hi.slice(sh).map((v, i) => v === undefined || atr[i + sh] === undefined ? Infinity : v - k * atr[i + sh]!), off, 'min')
    const ss = rollingExtrema(lo.slice(sh).map((v, i) => v === undefined || atr[i + sh] === undefined ? -Infinity : v + k * atr[i + sh]!), off, 'max')
    return data.map((_, i) => i < sh + off - 1 ? {} : { long: ls[i - sh], short: ss[i - sh] })
  }
})

export const chandeMomentumOscillator = ind('CMO', {
  params: [20], bounds: [-100, 100], guides: [-50, 50], figures: [['value', 'CMO: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 20), ch = data.map((b, i) => i === 0 ? 0 : b.close - data[i - 1].close)
    let up = 0, dn = 0
    return data.map((_, i) => {
      if (i >= p) { const old = ch[i - p]; up -= Math.max(old, 0); dn -= Math.max(-old, 0) }
      up += Math.max(ch[i], 0); dn += Math.max(-ch[i], 0)
      if (i < p) return {}
      const tot = up + dn
      return { value: tot === 0 ? 0 : (up - dn) / tot * 100 }
    })
  }
})

export const connorsRsi = ind('CRSI', {
  shortName: 'Connors RSI', params: [3, 2, 100], bounds: [0, 100], guides: [10, 90], figures: [['value', 'CRSI: ']],
  calc: (data, { calcParams }) => {
    const c = closes(data), base = rsiSeries(c, positiveInt(calcParams[0], 3))
    const streaks = new Array<number>(data.length).fill(0)
    for (let i = 1; i < data.length; i++) {
      const ch = data[i].close - data[i - 1].close
      if (ch !== 0) streaks[i] = ch > 0 ? (streaks[i - 1] > 0 ? streaks[i - 1] + 1 : 1) : (streaks[i - 1] < 0 ? streaks[i - 1] - 1 : -1)
    }
    const sRsi = rsiSeries(streaks, positiveInt(calcParams[1], 2)), rk = percentRank(rateOfChange(c, 1), positiveInt(calcParams[2], 100))
    return data.map((_, i) => base[i] === undefined || sRsi[i] === undefined || rk[i] === undefined ? {} : { value: (base[i]! + sRsi[i]! + rk[i]!) / 3 })
  }
})

export const stochasticMomentumIndex = ind('SMI', {
  shortName: 'Stochastic Momentum Index', params: [10, 3, 5], bounds: [-100, 100], guides: [-40, 40],
  figures: [['value', 'SMI: '], ['signal', 'Signal: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 10), sm = positiveInt(calcParams[1], 3), sig = positiveInt(calcParams[2], 5)
    const hi = rollingExtrema(highs(data), p, 'max'), lo = rollingExtrema(lows(data), p, 'min')
    const rel = data.map((b, i) => hi[i] === undefined || lo[i] === undefined ? undefined : b.close - (hi[i]! + lo[i]!) / 2)
    const rng = hi.map((v, i) => v === undefined || lo[i] === undefined ? undefined : v - lo[i]!)
    const num = optionalEma(optionalEma(rel, sm), sm), den = optionalEma(optionalEma(rng, sm), sm)
    const smi = num.map((v, i) => v === undefined || !den[i] ? undefined : v / den[i]! * 200)
    return toRows(data.length, { value: smi, signal: optionalEma(smi, sig) })
  }
})

export const massIndex = ind('MASS', {
  shortName: 'Mass Index', params: [9, 25], minValue: 0, guides: [26.5, 27], figures: [['value', 'Mass: ']],
  calc: (data, { calcParams }) => {
    const ep = positiveInt(calcParams[0], 9), sp = positiveInt(calcParams[1], 25)
    const e1 = optionalEma(data.map(b => b.high - b.low), ep), e2 = optionalEma(e1, ep)
    const mean = simpleMovingAverage(e1.map((v, i) => v === undefined || !e2[i] ? undefined : v / e2[i]!), sp)
    return mean.map(v => v === undefined ? {} : { value: v * sp })
  }
})

export const smiErgodic = ind('SMIE', {
  shortName: 'SMI Ergodic', params: [13, 25, 5], guides: [0],
  figures: [['ergodic', 'Ergodic: '], ['signal', 'Signal: '], { key: 'oscillator', title: 'Oscillator: ', type: 'bar' }],
  calc: (data, { calcParams }) => {
    const fp = positiveInt(calcParams[0], 13), sp = positiveInt(calcParams[1], 25), sigP = positiveInt(calcParams[2], 5)
    const mom: Value[] = data.map((b, i) => i === 0 ? undefined : b.close - data[i - 1].close)
    const num = optionalEma(optionalEma(mom, fp), sp)
    const den = optionalEma(optionalEma(mom.map(v => v === undefined ? undefined : Math.abs(v)), fp), sp)
    const erg = num.map((v, i) => v === undefined || !den[i] ? undefined : v / den[i]! * 100)
    const sig = optionalEma(erg, sigP)
    return data.map((_, i) => ({
      ergodic: erg[i], signal: sig[i],
      oscillator: erg[i] === undefined || sig[i] === undefined ? undefined : erg[i]! - sig[i]!
    }))
  }
})

const swma = (v: Value[]): Value[] => v.map((x, i) =>
  i < 3 || v[i - 3] === undefined || v[i - 2] === undefined || v[i - 1] === undefined || x === undefined
    ? undefined : (v[i - 3]! + 2 * v[i - 2]! + 2 * v[i - 1]! + x) / 6)

export const relativeVigorIndex = ind('RVGI', {
  shortName: 'Relative Vigor Index', figures: [['value', 'RVGI: '], ['signal', 'Signal: ']],
  calc: data => {
    const num = swma(data.map(b => b.close - b.open)), den = swma(data.map(b => b.high - b.low))
    const rvgi = num.map((v, i) => v === undefined || !den[i] ? undefined : v / den[i]!)
    return toRows(data.length, { value: rvgi, signal: swma(rvgi) })
  }
})

const indicators: IndicatorTemplate[] = [
  chaikinVolatility, relativeVolatilityIndex, volatilityCloseToClose, volatilityZeroTrendCloseToClose,
  volatilityOhlc, ulcerIndex, volatilityStop, chandeKrollStop, chandeMomentumOscillator, connorsRsi,
  stochasticMomentumIndex, massIndex, smiErgodic, relativeVigorIndex
]
export default indicators
