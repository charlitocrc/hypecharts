import {
  IndicatorSeries,
  type Indicator,
  type IndicatorFigure,
  type IndicatorTemplate,
  type KLineData
} from 'klinecharts'
import secondWaveIndicators from './second-wave'
import remainingIndicators from './remaining'
import volumeProfileIndicators from './volume-profile'
import fourthWaveIndicators from './fourth-wave'
import fifthWaveIndicators from './fifth-wave'
import sixthWaveIndicators from './sixth-wave'
import seventhWaveIndicators from './seventh-wave'
import eighthWaveIndicators from './eighth-wave'
import { ninthWaveIndicators } from './ninth-wave'
import candlePatternIndicators from './candle-patterns'
import chartPatternIndicators from './chart-patterns'
import { kdj, rsi, wr } from './bounded-guides'
import compareIndicator from './compare'
import {
  type Value, atrSeries, closes, DAY, highs, ind, lows, optionalEma, positiveInt,
  positiveNumber, rollingExtrema, rsiSeries, simpleMovingAverage, toRows, toSingle,
  weightedMovingAverage
} from './math'

export { weightedMovingAverage } from './math'
export { accumulationDistribution, elderForceIndex, linearRegressionChannel, vortex } from './remaining'
export { sessionVolumeProfile, visibleRangeVolumeProfile } from './volume-profile'
export { kdj, rsi, wr } from './bounded-guides'
export { default as compareIndicator } from './compare'
export { bollingerBandWidth, chandelierExit, choppinessIndex, fisherTransform, kama } from './fourth-wave'
export {
  bollingerPercentB, detectMaCrosses, emaCross, maCross, maEmaCross,
  medianPrice, priceOscillator, standardDeviation, typicalPrice, volumeOscillator
} from './fifth-wave'
export {
  arnaudLegouxMovingAverage, coppockCurve, detrendedPriceOscillator, klingerOscillator,
  knowSureThing, leastSquaresMovingAverage, linearRegressionSlope, mcginleyDynamic,
  week52HighLow, williamsFractal, zigzag
} from './sixth-wave'
export {
  chaikinVolatility, chandeKrollStop, chandeMomentumOscillator, connorsRsi, massIndex,
  relativeVigorIndex, relativeVolatilityIndex, smiErgodic, stochasticMomentumIndex,
  ulcerIndex, volatilityCloseToClose, volatilityOhlc, volatilityStop, volatilityZeroTrendCloseToClose
} from './seventh-wave'
export * from './candle-patterns'
export * from './chart-patterns'
export {
  aroon, chaikinOscillator, chaikinMoneyFlow, dema, envelopes, historicalVolatility,
  moneyFlowIndex, pivotPoints, stochastic, tema, trueStrengthIndex, ultimateOscillator, williamsAlligator
} from './second-wave'

type VwapResult = Partial<Record<string, number>>
interface IchimokuResult { conversion?: number; base?: number; spanA?: number; spanB?: number; lagging?: number }

const midpoint = (h: number[], l: number[], p: number): Value[] => {
  const hi = rollingExtrema(h, p, 'max'), lo = rollingExtrema(l, p, 'min')
  return hi.map((v, i) => v === undefined || lo[i] === undefined ? undefined : (v + lo[i]!) / 2)
}

export const atr = ind('ATR', {
  params: [14], precision: 4, figures: [['atr', 'ATR: ']],
  calc: (data, { calcParams }) => atrSeries(data, positiveInt(calcParams[0], 14)).map(v => v === undefined ? {} : { atr: v })
})

const VWAP_COLORS = ['#4caf50', '#808000', '#00897b']

export const vwapAnchorKey = (ts: number, anchor: number): number => {
  if (anchor === 0) return Math.floor(ts / DAY)
  if (anchor === 1) return Math.floor((ts + 3 * DAY) / (7 * DAY))
  const d = new Date(ts), y = d.getUTCFullYear()
  if (anchor === 2) return y * 12 + d.getUTCMonth()
  return anchor === 3 ? y * 4 + Math.floor(d.getUTCMonth() / 3) : y
}

const vwapBandList = (p: unknown[]): number[] => p.slice(1, 4).map(Number).filter(v => Number.isFinite(v) && v > 0)
const vwapFigures = (p: unknown[]): Array<IndicatorFigure<VwapResult>> => [
  { key: 'vwap', title: 'VWAP: ', type: 'line' },
  ...vwapBandList(p).flatMap((m, i) => {
    const styles = () => ({ color: VWAP_COLORS[i] })
    return [
      { key: `upper${i + 1}`, title: `+${m}σ: `, type: 'line' as const, styles },
      { key: `lower${i + 1}`, title: `-${m}σ: `, type: 'line' as const, styles }
    ]
  })
]

export const vwap: IndicatorTemplate<VwapResult> = {
  name: 'VWAP', shortName: 'VWAP', series: IndicatorSeries.Price, calcParams: [0, 1], precision: 4, shouldOhlc: true,
  figures: vwapFigures([0, 1]), regenerateFigures: vwapFigures,
  calc: (data, { calcParams }) => {
    const anchor = Math.min(4, Math.max(0, Math.floor(Number(calcParams[0]) || 0))), bands = vwapBandList(calcParams)
    let sess = Number.NaN, base = 0, cV = 0, cPV = 0, cSqV = 0
    return data.map(b => {
      const price = (b.high + b.low + b.close) / 3, cur = vwapAnchorKey(b.timestamp, anchor)
      if (cur !== sess) { sess = cur; base = price; cV = 0; cPV = 0; cSqV = 0 }
      const vol = b.volume ?? 0, off = price - base
      cV += vol; cPV += off * vol; cSqV += off * off * vol
      if (cV <= 0) return {}
      const mean = cPV / cV, sd = Math.sqrt(Math.max(0, cSqV / cV - mean * mean))
      const row: VwapResult = { vwap: base + mean }
      bands.forEach((m, i) => { row[`upper${i + 1}`] = base + mean + m * sd; row[`lower${i + 1}`] = base + mean - m * sd })
      return row
    })
  }
}

export const stochasticRsi = ind('STOCHRSI', {
  shortName: 'Stoch RSI', params: [14, 14, 3, 3], bounds: [0, 100], guides: [20, 80],
  figures: [['k', '%K: '], ['d', '%D: ']],
  calc: (data, { calcParams }) => {
    const rp = positiveInt(calcParams[0], 14), sp = positiveInt(calcParams[1], 14)
    const kp = positiveInt(calcParams[2], 3), dp = positiveInt(calcParams[3], 3)
    const r = rsiSeries(closes(data), rp), avail = r.slice(rp) as number[]
    const lo = rollingExtrema(avail, sp, 'min'), hi = rollingExtrema(avail, sp, 'max')
    const raw: Value[] = new Array(data.length).fill(undefined)
    for (let i = rp + sp - 1; i < data.length; i++) {
      const l = lo[i - rp], h = hi[i - rp], c = r[i]
      if (c !== undefined && l !== undefined && h !== undefined) raw[i] = h === l ? 0 : (c - l) / (h - l) * 100
    }
    const k = simpleMovingAverage(raw, kp)
    return toRows(data.length, { k, d: simpleMovingAverage(k, dp) })
  }
})

export const supertrend = ind<{ up?: number; down?: number }>('SUPERTREND', {
  shortName: 'Supertrend', price: true, params: [10, 3], precision: 4,
  figures: [['up', 'Up: ', '#26a69a'], ['down', 'Down: ', '#ef5350']],
  calc: (data, { calcParams }) => {
    const a = atrSeries(data, positiveInt(calcParams[0], 10)), m = positiveNumber(calcParams[1], 3)
    const out: Array<{ up?: number; down?: number }> = data.map(() => ({}))
    let pU: number | undefined, pL: number | undefined, pT: number | undefined
    for (let i = 0; i < data.length; i++) {
      if (a[i] === undefined) continue
      const b = data[i], mid = (b.high + b.low) / 2, bU = mid + m * a[i]!, bL = mid - m * a[i]!
      const pc = i > 0 ? data[i - 1].close : b.close
      const u = pU === undefined || bU < pU || pc > pU ? bU : pU
      const l = pL === undefined || bL > pL || pc < pL ? bL : pL
      const t = pT === undefined ? u : pT === pU ? (b.close <= u ? u : l) : (b.close >= l ? l : u)
      if (t === l) out[i].up = t
      else out[i].down = t
      pU = u; pL = l; pT = t
    }
    return out
  }
})

export const ichimoku = ind<IchimokuResult>('ICHIMOKU', {
  shortName: 'Ichimoku', price: true, params: [9, 26, 52, 26], precision: 4,
  figures: [['conversion', 'Conversion: '], ['base', 'Base: '], ['spanA', 'Span A: '], ['spanB', 'Span B: '], ['lagging', 'Lagging: ']],
  calc: (data, indicator) => {
    const { calcParams } = indicator
    const h = highs(data), l = lows(data), disp = positiveInt(calcParams[3], 26)
    const conv = midpoint(h, l, positiveInt(calcParams[0], 9))
    const base = midpoint(h, l, positiveInt(calcParams[1], 26))
    const sb = midpoint(h, l, positiveInt(calcParams[2], 52))
    const out: IchimokuResult[] = data.map((_, i) => ({ conversion: conv[i], base: base[i] }))
    const future: Array<{ spanA?: number; spanB?: number }> = Array.from({ length: disp }, () => ({}))
    for (let i = 0; i < data.length; i++) {
      const saVal = conv[i] !== undefined && base[i] !== undefined ? (conv[i]! + base[i]!) / 2 : undefined
      const target = i + disp
      if (target < data.length) {
        if (saVal !== undefined) out[target].spanA = saVal
        out[target].spanB = sb[i]
      } else {
        const fIdx = target - data.length
        if (fIdx >= 0 && fIdx < disp) {
          if (saVal !== undefined) future[fIdx].spanA = saVal
          future[fIdx].spanB = sb[i]
        }
      }
      if (i - disp >= 0) out[i - disp].lagging = data[i].close
    }
    ;(indicator as any).extendData = { ...((indicator as any).extendData ?? {}), future }
    return out
  },
  draw: ({ ctx, indicator, defaultStyles, visibleRange, bounding, barSpace, xAxis, yAxis }) => {
    const cloud = (indicator.styles as any)?.plots?.cloud
    const showCloud = cloud?.visible !== false
    const cloudAlpha = typeof cloud?.opacity === 'number' ? Math.max(0, Math.min(1, cloud.opacity / 100)) : 0.14
    const upColor = cloud?.color || cloud?.upColor || '#26a69a'
    const downColor = cloud?.color || cloud?.downColor || '#ef5350'
    if (showCloud) {
      ctx.save()
      ctx.globalAlpha = cloudAlpha
      for (let i = Math.max(1, visibleRange.from), to = Math.min(indicator.result.length, visibleRange.to); i < to; i++) {
        const p = indicator.result[i - 1], c = indicator.result[i]
        if (p.spanA === undefined || p.spanB === undefined || c.spanA === undefined || c.spanB === undefined) continue
        const x0 = xAxis.convertToPixel(i - 1), x1 = xAxis.convertToPixel(i)
        ctx.beginPath()
        ctx.moveTo(x0, yAxis.convertToPixel(p.spanA))
        ctx.lineTo(x1, yAxis.convertToPixel(c.spanA))
        ctx.lineTo(x1, yAxis.convertToPixel(c.spanB))
        ctx.lineTo(x0, yAxis.convertToPixel(p.spanB))
        ctx.closePath()
        ctx.fillStyle = c.spanA + p.spanA >= c.spanB + p.spanB ? upColor : downColor
        ctx.fill()
      }
      ctx.restore()
    }

    // Forward-project Leading Span A/B & Cloud beyond the last loaded bar
    const future = (indicator as any).extendData?.future as Array<{ spanA?: number; spanB?: number }> | undefined
    const lastIdx = indicator.result.length - 1
    if (future?.length && lastIdx >= 0 && barSpace?.bar > 0) {
      const step = barSpace.bar
      const offset = typeof (indicator as any).offset === 'number' ? (indicator as any).offset : 0
      const lastX = xAxis.convertToPixel(lastIdx) + offset * step
      if (Number.isFinite(lastX) && lastX < bounding.width) {
        const lastRes = indicator.result[lastIdx]
        const spanAStyle = (indicator.styles as any)?.plots?.spanA
        const spanBStyle = (indicator.styles as any)?.plots?.spanB
        const colorA = spanAStyle?.color || defaultStyles?.lines?.[2]?.color || '#26a69a'
        const colorB = spanBStyle?.color || defaultStyles?.lines?.[3]?.color || '#ef5350'

        const pts: Array<{ x: number; spanA?: number; spanB?: number }> = [{ x: lastX, spanA: lastRes.spanA, spanB: lastRes.spanB }]
        for (let k = 0; k < future.length; k++) {
          const x = lastX + (k + 1) * step
          if (x > bounding.width + step) break
          pts.push({ x, spanA: future[k].spanA, spanB: future[k].spanB })
        }

        if (showCloud && pts.length > 1) {
          ctx.save()
          ctx.globalAlpha = cloudAlpha
          for (let i = 1; i < pts.length; i++) {
            const p = pts[i - 1], c = pts[i]
            if (p.spanA === undefined || p.spanB === undefined || c.spanA === undefined || c.spanB === undefined) continue
            ctx.beginPath()
            ctx.moveTo(p.x, yAxis.convertToPixel(p.spanA))
            ctx.lineTo(c.x, yAxis.convertToPixel(c.spanA))
            ctx.lineTo(c.x, yAxis.convertToPixel(c.spanB))
            ctx.lineTo(p.x, yAxis.convertToPixel(p.spanB))
            ctx.closePath()
            ctx.fillStyle = c.spanA + p.spanA >= c.spanB + p.spanB ? upColor : downColor
            ctx.fill()
          }
          ctx.restore()
        }

        const drawFutureLine = (key: 'spanA' | 'spanB', color: string, plotStyle: any) => {
          if (plotStyle?.visible === false) return
          ctx.save()
          ctx.strokeStyle = color
          ctx.lineWidth = plotStyle?.size ?? 1
          if (plotStyle?.style === 'dashed') ctx.setLineDash([4, 4])
          ctx.beginPath()
          let started = false
          for (const pt of pts) {
            const val = pt[key]
            if (val === undefined) { started = false; continue }
            const y = yAxis.convertToPixel(val)
            if (!started) { ctx.moveTo(pt.x, y); started = true } else ctx.lineTo(pt.x, y)
          }
          ctx.stroke()
          ctx.restore()
        }
        drawFutureLine('spanA', colorA, spanAStyle)
        drawFutureLine('spanB', colorB, spanBStyle)
      }
    }
    return false
  }
})

const maInd = (name: 'WMA' | 'HMA' | 'VWMA', def: number, fn: (d: KLineData[], p: number) => Value[]) => ind(name, {
  price: true, params: [def], precision: 4, figures: [['value', `${name}: `]],
  calc: (data, { calcParams }) => toSingle(fn(data, positiveInt(calcParams[0], def)))
})

export const wma = maInd('WMA', 9, (d, p) => weightedMovingAverage(closes(d), p))
export const hma = maInd('HMA', 9, (d, p) => {
  const c = closes(d), half = weightedMovingAverage(c, Math.max(1, Math.floor(p / 2))), full = weightedMovingAverage(c, p)
  return weightedMovingAverage(c.map((_, i) => half[i] === undefined || full[i] === undefined ? undefined : 2 * half[i]! - full[i]!), Math.max(1, Math.round(Math.sqrt(p))))
})
export const vwma = maInd('VWMA', 20, (d, p) => {
  const out: Value[] = new Array(d.length).fill(undefined)
  let pv = 0, vs = 0
  for (let i = 0; i < d.length; i++) {
    const v = d[i].volume ?? 0
    pv += d[i].close * v; vs += v
    if (i >= p) { const ov = d[i - p].volume ?? 0; pv -= d[i - p].close * ov; vs -= ov }
    if (i >= p - 1 && vs > 0) out[i] = pv / vs
  }
  return out
})

export const keltnerChannels = ind('KC', {
  shortName: 'Keltner Channels', price: true, params: [20, 10, 2], precision: 4,
  figures: [['upper', 'Upper: '], ['middle', 'Middle: '], ['lower', 'Lower: ']],
  calc: (data, { calcParams }) => {
    const mid = optionalEma(closes(data), positiveInt(calcParams[0], 20))
    const rng = atrSeries(data, positiveInt(calcParams[1], 10)), m = positiveNumber(calcParams[2], 2)
    return data.map((_, i) => mid[i] === undefined || rng[i] === undefined ? {} : { upper: mid[i]! + m * rng[i]!, middle: mid[i], lower: mid[i]! - m * rng[i]! })
  }
})

export const donchianChannels = ind('DC', {
  shortName: 'Donchian Channels', price: true, params: [20], precision: 4,
  figures: [['upper', 'Upper: '], ['middle', 'Middle: '], ['lower', 'Lower: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 20), hi = rollingExtrema(highs(data), p, 'max'), lo = rollingExtrema(lows(data), p, 'min')
    return data.map((_, i) => hi[i] === undefined || lo[i] === undefined ? {} : { upper: hi[i], middle: (hi[i]! + lo[i]!) / 2, lower: lo[i] })
  }
})

const indicators: IndicatorTemplate[] = [
  atr, vwap, stochasticRsi, supertrend, ichimoku, wma, hma, vwma, keltnerChannels, donchianChannels,
  rsi, kdj, wr, ...secondWaveIndicators, ...remainingIndicators, ...volumeProfileIndicators,
  ...fourthWaveIndicators, ...fifthWaveIndicators, ...sixthWaveIndicators, ...seventhWaveIndicators,
  ...eighthWaveIndicators, ...ninthWaveIndicators, ...candlePatternIndicators, ...chartPatternIndicators, compareIndicator
]

export const calculateIndicator = <D>(
  template: IndicatorTemplate<D>,
  dataList: KLineData[],
  calcParams = template.calcParams ?? []
): D[] => template.calc(dataList, { ...template, calcParams } as Indicator<D>) as D[]

export default indicators
