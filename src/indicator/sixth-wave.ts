import type { IndicatorDrawCallback, IndicatorTemplate } from 'klinecharts'
import {
  closes, DAY, fillTriangle, ind, optionalEma, positiveInt, positiveNumber,
  rateOfChange, rollingLeastSquares, rollingTimeExtrema, simpleMovingAverage,
  toRows, toSingle, weightedMovingAverage, type Value
} from './math'

export const detrendedPriceOscillator = ind('DPO', {
  params: [21], precision: 4, guides: [0], figures: [['value', 'DPO: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 21), shift = Math.floor(p / 2) + 1
    const basis = simpleMovingAverage(closes(data), p)
    return data.map((b, i) => basis[i - shift] === undefined ? {} : { value: b.close - basis[i - shift]! })
  }
})

export const coppockCurve = ind('COPPOCK', {
  shortName: 'Coppock Curve', params: [14, 11, 10], guides: [0], figures: [['value', 'Coppock: ']],
  calc: (data, { calcParams }) => {
    const c = closes(data)
    const lr = rateOfChange(c, positiveInt(calcParams[0], 14)), sr = rateOfChange(c, positiveInt(calcParams[1], 11))
    return toSingle(weightedMovingAverage(lr.map((v, i) => v === undefined || sr[i] === undefined ? undefined : v + sr[i]!), positiveInt(calcParams[2], 10)))
  }
})

export const klingerOscillator = ind('KVO', {
  shortName: 'Klinger Oscillator', params: [34, 55, 13], guides: [0],
  figures: [['kvo', 'KVO: '], ['signal', 'Signal: ']],
  calc: (data, { calcParams }) => {
    const force: Value[] = []
    let trend = 1, prevTrend = 1, cm = 0, prevRange = 0
    for (let i = 0; i < data.length; i++) {
      const b = data[i], range = b.high - b.low, sum = b.high + b.low + b.close
      if (i > 0) {
        const p = data[i - 1]
        trend = sum > p.high + p.low + p.close ? 1 : -1
        cm = trend === prevTrend ? cm + range : prevRange + range
      } else cm = range
      force.push((b.volume ?? 0) * (cm > 0 ? 2 * (range / cm - 1) : 0) * trend * 100)
      prevTrend = trend; prevRange = range
    }
    const f = optionalEma(force, positiveInt(calcParams[0], 34)), s = optionalEma(force, positiveInt(calcParams[1], 55))
    const kvo = f.map((v, i) => v === undefined || s[i] === undefined ? undefined : v - s[i]!)
    return toRows(data.length, { kvo, signal: optionalEma(kvo, positiveInt(calcParams[2], 13)) })
  }
})

export const knowSureThing = ind('KST', {
  params: [10, 15, 20, 30, 10, 10, 10, 15, 9], guides: [0],
  figures: [['kst', 'KST: '], ['signal', 'Signal: ']],
  calc: (data, { calcParams }) => {
    const c = closes(data)
    const w = [0, 1, 2, 3].map(s => simpleMovingAverage(rateOfChange(c, positiveInt(calcParams[s], 10)), positiveInt(calcParams[s + 4], 10)))
    const kst = c.map((_, i) => {
      let sum = 0
      for (let s = 0; s < 4; s++) { const v = w[s][i]; if (v === undefined) return undefined; sum += v * (s + 1) }
      return sum
    })
    return toRows(data.length, { kst, signal: simpleMovingAverage(kst, positiveInt(calcParams[8], 9)) })
  }
})

export const mcginleyDynamic = ind('MCGINLEY', {
  shortName: 'McGinley Dynamic', price: true, params: [14], precision: 4, figures: [['value', 'MD: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 14)
    let md: number | undefined
    return data.map(b => {
      if (md === undefined) return { value: (md = b.close) }
      const r = md > 0 && b.close > 0 ? b.close / md : 1
      md += (b.close - md) / (p * r ** 4)
      return { value: md }
    })
  }
})

export const arnaudLegouxMovingAverage = ind('ALMA', {
  price: true, params: [9, 0.85, 6], precision: 4, figures: [['value', 'ALMA: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 9), rawOff = Number(calcParams[1])
    const off = Math.min(1, Math.max(0, Number.isFinite(rawOff) ? rawOff : 0.85))
    const spread = p / positiveNumber(calcParams[2], 6), center = off * (p - 1)
    const w: number[] = []
    let wSum = 0
    for (let k = 0; k < p; k++) { const wt = Math.exp(-((k - center) ** 2) / (2 * spread ** 2)); w.push(wt); wSum += wt }
    const c = closes(data)
    return data.map((_, i) => {
      if (i < p - 1) return {}
      let sum = 0
      for (let k = 0; k < p; k++) sum += w[k] * c[i - p + 1 + k]
      return { value: sum / wSum }
    })
  }
})

export const leastSquaresMovingAverage = ind('LSMA', {
  price: true, params: [25], precision: 4, figures: [['value', 'LSMA: ']],
  calc: (data, { calcParams }) => rollingLeastSquares(closes(data), positiveInt(calcParams[0], 25)).map(f => f.value === undefined ? {} : { value: f.value })
})

export const linearRegressionSlope = ind('LRSLOPE', {
  shortName: 'Lin Reg Slope', params: [25], precision: 4, guides: [0], figures: [['value', 'Slope: ']],
  calc: (data, { calcParams }) => rollingLeastSquares(closes(data), positiveInt(calcParams[0], 25)).map(f => f.slope === undefined ? {} : { value: f.slope })
})

const drawZigzag: IndicatorDrawCallback = ({ ctx, indicator, visibleRange, xAxis, yAxis, defaultStyles }) => {
  const rows = indicator.result as Array<{ value?: number }>
  const pivots: number[] = []
  for (let i = 0; i < rows.length; i++) if (rows[i].value !== undefined) pivots.push(i)
  if (!pivots.length) return false
  let start = pivots.findIndex(i => i >= visibleRange.from - 1)
  if (start === -1) return false
  if (start > 0) start--
  let end = start
  while (end + 1 < pivots.length && pivots[end + 1] <= visibleRange.to) end++
  if (end + 1 < pivots.length) end++
  const style = defaultStyles.lines?.[0]
  ctx.strokeStyle = style?.color ?? '#76808f'
  ctx.lineWidth = style?.size ?? 2
  ctx.beginPath()
  for (let p = start; p <= end; p++) {
    const x = xAxis.convertToPixel(pivots[p]), y = yAxis.convertToPixel(rows[pivots[p]].value!)
    p === start ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
  }
  ctx.stroke()
  return false
}

export const zigzag = ind<{ value?: number }>('ZIGZAG', {
  shortName: 'Zig Zag', price: true, params: [12, 5], precision: 4,
  figures: [['value', 'Zig Zag: ']], draw: drawZigzag,
  calc: (data, { calcParams }) => {
    const legs = positiveInt(calcParams[0], 12), dev = positiveNumber(calcParams[1], 5) / 100
    const out: Array<{ value?: number }> = data.map(() => ({}))
    if (!data.length) return out
    let dir: 1 | -1 = 1, ei = 0, ep = data[0].high
    const pivots: Array<[number, number]> = []
    for (let i = 1; i < data.length; i++) {
      const b = data[i]
      if (dir === 1) {
        if (b.high >= ep) { ep = b.high; ei = i }
        else if (b.low <= ep * (1 - dev) && i - ei >= legs) { pivots.push([ei, ep]); dir = -1; ep = b.low; ei = i }
      } else {
        if (b.low <= ep) { ep = b.low; ei = i }
        else if (b.high >= ep * (1 + dev) && i - ei >= legs) { pivots.push([ei, ep]); dir = 1; ep = b.high; ei = i }
      }
    }
    if (!pivots.length || pivots[pivots.length - 1][0] !== ei) pivots.push([ei, ep])
    for (const [idx, price] of pivots) out[idx].value = price
    return out
  }
})

export const williamsFractal = ind<{ up?: number; down?: number }>('FRACTAL', {
  shortName: 'Williams Fractal', price: true, params: [2], precision: 4,
  figures: [['up', 'Up Fractal: '], ['down', 'Down Fractal: ']],
  calc: (data, { calcParams }) => {
    const n = positiveInt(calcParams[0], 2)
    return data.map((b, i) => {
      if (i < n || i + n >= data.length) return {}
      let hi = true, lo = true
      for (let k = 1; k <= n; k++) {
        if (!(b.high > data[i - k].high && b.high > data[i + k].high)) hi = false
        if (!(b.low < data[i - k].low && b.low < data[i + k].low)) lo = false
      }
      return { up: hi ? b.high : undefined, down: lo ? b.low : undefined }
    })
  },
  draw: ({ ctx, indicator, visibleRange, xAxis, yAxis }) => {
    const rows = indicator.result as Array<{ up?: number; down?: number }>
    for (let i = Math.max(0, visibleRange.from), to = Math.min(rows.length, visibleRange.to); i < to; i++) {
      const x = xAxis.convertToPixel(i), r = rows[i]
      if (r.up !== undefined) { ctx.fillStyle = '#ef5350'; fillTriangle(ctx, x, yAxis.convertToPixel(r.up) - 8, -1) }
      if (r.down !== undefined) { ctx.fillStyle = '#26a69a'; fillTriangle(ctx, x, yAxis.convertToPixel(r.down) + 8, 1) }
    }
    return false
  }
})

export const week52HighLow = ind('W52', {
  shortName: '52 Week High/Low', price: true, params: [52], precision: 4,
  figures: [['high', '52w High: ', '#26a69a'], ['low', '52w Low: ', '#ef5350']],
  calc: (data, { calcParams }) => {
    const win = positiveInt(calcParams[0], 52) * 7 * DAY
    return toRows(data.length, { high: rollingTimeExtrema(data, win, 'high'), low: rollingTimeExtrema(data, win, 'low') })
  }
})

const indicators: IndicatorTemplate[] = [
  detrendedPriceOscillator, coppockCurve, klingerOscillator, knowSureThing,
  mcginleyDynamic, arnaudLegouxMovingAverage, leastSquaresMovingAverage,
  linearRegressionSlope, zigzag, williamsFractal, week52HighLow
]
export default indicators
