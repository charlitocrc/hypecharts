import type { IndicatorTemplate } from 'klinecharts'
import { ind, optionalEma, positiveInt, positiveNumber, rollingSum, toSingle } from './math'

export const linearRegressionChannel = ind('LRC', {
  shortName: 'Linear Regression Channel', price: true, params: [100, 2], precision: 4,
  figures: [['upper', 'Upper: '], ['middle', 'Regression: '], ['lower', 'Lower: ']],
  calc: (data, { calcParams }) => {
    const p = Math.max(2, positiveInt(calcParams[0], 100)), mult = positiveNumber(calcParams[1], 2)
    const out: Array<{ upper?: number; middle?: number; lower?: number }> = data.map(() => ({}))
    const sx = p * (p - 1) / 2, sx2 = p * (p - 1) * (2 * p - 1) / 6, den = p * sx2 - sx * sx
    let sy = 0, sy2 = 0, sxy = 0
    for (let i = 0; i < data.length; i++) {
      const c = data[i].close
      if (i < p) { sy += c; sy2 += c * c; sxy += i * c }
      else {
        const old = data[i - p].close
        sxy = sxy - (sy - old) + (p - 1) * c
        sy = sy - old + c
        sy2 += c * c - old * old
      }
      if (i < p - 1) continue
      const slope = (p * sxy - sx * sy) / den, ic = (sy - slope * sx) / p, fit = ic + slope * (p - 1)
      const se = Math.max(0, sy2 - 2 * ic * sy - 2 * slope * sxy + p * ic * ic + 2 * ic * slope * sx + slope * slope * sx2)
      const dev = Math.sqrt(se / p) * mult
      out[i] = { upper: fit + dev, middle: fit, lower: fit - dev }
    }
    return out
  }
})

export const accumulationDistribution = ind('ADL', {
  shortName: 'Accumulation/Distribution', big: true, figures: [['value', 'ADL: ']],
  calc: data => {
    let cum = 0
    return data.map(b => {
      const r = b.high - b.low
      cum += (r === 0 ? 0 : (2 * b.close - b.low - b.high) / r) * (b.volume ?? 0)
      return { value: cum }
    })
  }
})

export const elderForceIndex = ind('EFI', {
  shortName: 'Elder Force Index', params: [13], big: true, guides: [0], figures: [['value', 'EFI: ']],
  calc: (data, { calcParams }) => toSingle(optionalEma(
    data.map((b, i) => i === 0 ? undefined : (b.close - data[i - 1].close) * (b.volume ?? 0)),
    positiveInt(calcParams[0], 13)
  ))
})

export const vortex = ind('VORTEX', {
  shortName: 'Vortex', params: [14], precision: 4, minValue: 0,
  figures: [['plus', 'VI+: ', '#26a69a'], ['minus', 'VI-: ', '#ef5350']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 14)
    const tr = data.map((b, i) => i === 0 ? 0 : Math.max(b.high - b.low, Math.abs(b.high - data[i - 1].close), Math.abs(b.low - data[i - 1].close)))
    const pm = data.map((b, i) => i === 0 ? 0 : Math.abs(b.high - data[i - 1].low))
    const nm = data.map((b, i) => i === 0 ? 0 : Math.abs(b.low - data[i - 1].high))
    const trS = rollingSum(tr, p), pS = rollingSum(pm, p), nS = rollingSum(nm, p)
    return data.map((_, i) => i < p || trS[i] === 0 ? {} : { plus: pS[i] / trS[i], minus: nS[i] / trS[i] })
  }
})

const remainingIndicators: IndicatorTemplate[] = [linearRegressionChannel, accumulationDistribution, elderForceIndex, vortex]
export default remainingIndicators
