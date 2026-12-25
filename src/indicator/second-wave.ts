import type { IndicatorTemplate, KLineData } from 'klinecharts'
import {
  closes, DAY, highs, hl2, hlc3, ind, lows, nonNegativeInt, optionalEma,
  positiveInt, positiveNumber, rollingExtrema, rollingSum, simpleMovingAverage,
  toRows, vols, wilderAverage, type Value
} from './math'

type PivotBucket = 'day' | 'week' | 'month'
interface PivotResult { p?: number; r1?: number; s1?: number; r2?: number; s2?: number; r3?: number; s3?: number }

const medianDelta = (data: KLineData[], max = 50, fallback = DAY): number => {
  const ds: number[] = []
  for (let i = 1; i < Math.min(data.length, max); i++) {
    const d = data[i].timestamp - data[i - 1].timestamp
    if (d > 0) ds.push(d)
  }
  if (!ds.length) return fallback
  ds.sort((a, b) => a - b)
  return ds[Math.floor((ds.length - 1) / 2)]
}

export const inferPivotBucket = (data: KLineData[]): PivotBucket => {
  if (data.length < 2) return 'day'
  const dt = medianDelta(data, 50, 0)
  if (!dt || dt <= 15 * 60_000) return 'day'
  return dt < DAY ? 'week' : 'month'
}

export const pivotBucketKey = (ts: number, bucket: PivotBucket): number => {
  if (bucket === 'day') return Math.floor(ts / DAY)
  if (bucket === 'week') return Math.floor((ts + 3 * DAY) / (7 * DAY))
  const d = new Date(ts)
  return d.getUTCFullYear() * 12 + d.getUTCMonth()
}

export const moneyFlowIndex = ind('MFI', {
  params: [14], bounds: [0, 100], guides: [20, 80], figures: [['value', 'MFI: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 14), typ = hlc3(data)
    const pos = new Array<number>(data.length).fill(0), neg = new Array<number>(data.length).fill(0)
    for (let i = 1; i < data.length; i++) {
      const flow = typ[i] * (data[i].volume ?? 0)
      if (typ[i] > typ[i - 1]) pos[i] = flow
      else if (typ[i] < typ[i - 1]) neg[i] = flow
    }
    const pS = rollingSum(pos, p), nS = rollingSum(neg, p)
    return data.map((_, i) => i < p ? {} : { value: nS[i] === 0 ? (pS[i] === 0 ? 50 : 100) : 100 - 100 / (1 + pS[i] / nS[i]) })
  }
})

export const chaikinMoneyFlow = ind('CMF', {
  params: [20], precision: 4, bounds: [-1, 1], guides: [0], figures: [['value', 'CMF: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 20), v = vols(data)
    const mfv = data.map((b, i) => { const r = b.high - b.low; return (r === 0 ? 0 : (2 * b.close - b.low - b.high) / r) * v[i] })
    const fS = rollingSum(mfv, p), vS = rollingSum(v, p)
    return data.map((_, i) => i < p - 1 || vS[i] === 0 ? {} : { value: fS[i] / vS[i] })
  }
})

export const stochastic = ind('STOCH', {
  shortName: 'Stochastic', params: [14, 1, 3], bounds: [0, 100], guides: [20, 80],
  figures: [['first', '%K: '], ['second', '%D: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 14), sk = positiveInt(calcParams[1], 1), sd = positiveInt(calcParams[2], 3)
    const hi = rollingExtrema(highs(data), p, 'max'), lo = rollingExtrema(lows(data), p, 'min')
    const raw = data.map((b, i) => hi[i] === undefined || lo[i] === undefined ? undefined : hi[i] === lo[i] ? 0 : (b.close - lo[i]!) / (hi[i]! - lo[i]!) * 100)
    const k = simpleMovingAverage(raw, sk)
    return toRows(data.length, { first: k, second: simpleMovingAverage(k, sd) })
  }
})

export const aroon = ind('AROON', {
  shortName: 'Aroon', params: [14], bounds: [0, 100], guides: [50],
  figures: [['first', 'Up: '], ['second', 'Down: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 14)
    const hi = rollingExtrema(highs(data), p + 1, 'max', true), lo = rollingExtrema(lows(data), p + 1, 'min', true)
    return data.map((_, i) => hi[i] === undefined || lo[i] === undefined ? {} : {
      first: (p - (i - hi[i]!)) / p * 100, second: (p - (i - lo[i]!)) / p * 100
    })
  }
})

export const ultimateOscillator = ind('UO', {
  shortName: 'Ultimate Oscillator', params: [7, 14, 28], bounds: [0, 100], guides: [30, 70],
  figures: [['value', 'UO: ']],
  calc: (data, { calcParams }) => {
    const ps = [positiveInt(calcParams[0], 7), positiveInt(calcParams[1], 14), positiveInt(calcParams[2], 28)]
    const bp: number[] = [], tr: number[] = []
    data.forEach((b, i) => {
      const pc = i > 0 ? data[i - 1].close : b.close
      const tl = Math.min(b.low, pc), th = Math.max(b.high, pc)
      bp.push(b.close - tl); tr.push(th - tl)
    })
    const bpS = ps.map(p => rollingSum(bp, p)), trS = ps.map(p => rollingSum(tr, p)), warm = Math.max(...ps) - 1
    return data.map((_, i) => {
      if (i < warm) return {}
      const avg = (k: number) => trS[k][i] === 0 ? 0 : bpS[k][i] / trS[k][i]
      return { value: 100 * (4 * avg(0) + 2 * avg(1) + avg(2)) / 7 }
    })
  }
})

export const trueStrengthIndex = ind('TSI', {
  shortName: 'True Strength Index', params: [25, 13, 13], bounds: [-100, 100], guides: [0],
  figures: [['first', 'TSI: '], ['second', 'Signal: ']],
  calc: (data, { calcParams }) => {
    const lp = positiveInt(calcParams[0], 25), sp = positiveInt(calcParams[1], 13), sig = positiveInt(calcParams[2], 13)
    const ch: Value[] = data.map((b, i) => i === 0 ? undefined : b.close - data[i - 1].close)
    const sCh = optionalEma(optionalEma(ch, lp), sp)
    const sAbs = optionalEma(optionalEma(ch.map(v => v === undefined ? undefined : Math.abs(v)), lp), sp)
    const tsi = data.map((_, i) => sCh[i] === undefined || sAbs[i] === undefined ? undefined : sAbs[i] === 0 ? 0 : 100 * sCh[i]! / sAbs[i]!)
    return toRows(data.length, { first: tsi, second: optionalEma(tsi, sig) })
  }
})

const multiEma = (name: 'DEMA' | 'TEMA', depth: 2 | 3) => ind(name, {
  price: true, params: [9], precision: 4, figures: [['value', `${name}: `]],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 9)
    const e1 = optionalEma(closes(data), p), e2 = optionalEma(e1, p), e3 = depth === 3 ? optionalEma(e2, p) : []
    return data.map((_, i) => {
      if (e1[i] === undefined || e2[i] === undefined) return {}
      if (depth === 2) return { value: 2 * e1[i]! - e2[i]! }
      return e3[i] === undefined ? {} : { value: 3 * e1[i]! - 3 * e2[i]! + e3[i]! }
    })
  }
})

export const dema = multiEma('DEMA', 2)
export const tema = multiEma('TEMA', 3)

export const envelopes = ind('ENV', {
  shortName: 'Envelopes', price: true, params: [20, 10], precision: 4,
  figures: [['upper', 'Upper: '], ['middle', 'Basis: '], ['lower', 'Lower: ']],
  calc: (data, { calcParams }) => {
    const pct = positiveNumber(calcParams[1], 10) / 100
    const basis = simpleMovingAverage(closes(data), positiveInt(calcParams[0], 20))
    return basis.map(v => v === undefined ? {} : { upper: v * (1 + pct), middle: v, lower: v * (1 - pct) })
  }
})

export const pivotPoints = ind<PivotResult>('PIVOT', {
  shortName: 'Pivot Points', price: true, precision: 4,
  figures: [['p', 'P: '], ['r1', 'R1: '], ['s1', 'S1: '], ['r2', 'R2: '], ['s2', 'S2: '], ['r3', 'R3: '], ['s3', 'S3: ']],
  calc: data => {
    if (!data.length) return []
    const bucket = inferPivotBucket(data), out: PivotResult[] = []
    let cur = pivotBucketKey(data[0].timestamp, bucket), hi = data[0].high, lo = data[0].low, cl = data[0].close, active: PivotResult = {}
    data.forEach((b, i) => {
      const k = pivotBucketKey(b.timestamp, bucket)
      if (i > 0 && k !== cur) {
        const p = (hi + lo + cl) / 3, r = hi - lo
        active = { p, r1: 2 * p - lo, s1: 2 * p - hi, r2: p + r, s2: p - r, r3: 2 * p + (hi - 2 * lo), s3: 2 * p - (2 * hi - lo) }
        cur = k; hi = b.high; lo = b.low
      } else { hi = Math.max(hi, b.high); lo = Math.min(lo, b.low) }
      cl = b.close
      out.push({ ...active })
    })
    return out
  },
  draw: ({ ctx, indicator, visibleRange, defaultStyles, xAxis, yAxis }) => {
    const from = Math.max(0, visibleRange.from - 1), to = Math.min(indicator.result.length, visibleRange.to)
    const plots = (indicator.styles as any)?.plots ?? {}
    indicator.figures.forEach((fig, fi) => {
      const plot = plots[fig.key] ?? {}
      if (plot.visible === false) return
      let prev: number | undefined, started = false
      ctx.beginPath()
      for (let i = from; i < to; i++) {
        const v = indicator.result[i][fig.key as keyof PivotResult]
        if (v === undefined) { started = false; prev = undefined; continue }
        const x = xAxis.convertToPixel(i), y = yAxis.convertToPixel(v)
        if (!started) { ctx.moveTo(x, y); started = true }
        else if (v !== prev) { ctx.lineTo(x, yAxis.convertToPixel(prev!)); ctx.lineTo(x, y) }
        else ctx.lineTo(x, y)
        prev = v
      }
      ctx.globalAlpha = fi === 0 ? 0.9 : 0.65
      ctx.lineWidth = plot.size ?? (fi === 0 ? 1.5 : 1)
      ctx.strokeStyle = plot.color ?? defaultStyles.lines[fi % defaultStyles.lines.length]?.color ?? '#76808f'
      ctx.setLineDash(plot.style === 'dashed' ? [4, 4] : [])
      ctx.stroke()
    })
    return true
  }
})

export const chaikinOscillator = ind('CHAIKIN', {
  shortName: 'Chaikin Oscillator', params: [3, 10], precision: 4, guides: [0], figures: [['value', 'Chaikin: ']],
  calc: (data, { calcParams }) => {
    let cum = 0
    const adl = data.map(b => {
      const r = b.high - b.low
      cum += (r === 0 ? 0 : (2 * b.close - b.low - b.high) / r) * (b.volume ?? 0)
      return cum
    })
    const fast = optionalEma(adl, positiveInt(calcParams[0], 3)), slow = optionalEma(adl, positiveInt(calcParams[1], 10))
    return data.map((_, i) => fast[i] === undefined || slow[i] === undefined ? {} : { value: fast[i]! - slow[i]! })
  }
})

export const historicalVolatility = ind('HV', {
  shortName: 'Historical Volatility', params: [20], minValue: 0, figures: [['value', 'HV: ']],
  calc: (data, { calcParams }) => {
    const p = positiveInt(calcParams[0], 20), ppy = 365.25 * DAY / medianDelta(data, 100, DAY)
    const rets = data.map((b, i) => i === 0 || b.close <= 0 || data[i - 1].close <= 0 ? undefined : Math.log(b.close / data[i - 1].close))
    const out: Array<{ value?: number }> = data.map(() => ({}))
    let sum = 0, sq = 0, cnt = 0
    for (let i = 0; i < rets.length; i++) {
      const v = rets[i]
      if (v !== undefined) { sum += v; sq += v * v; cnt++ }
      if (i > p) { const old = rets[i - p]; if (old !== undefined) { sum -= old; sq -= old * old; cnt-- } }
      if (i >= p && cnt === p) { const m = sum / p; out[i].value = Math.sqrt(Math.max(0, sq / p - m * m) * ppy) * 100 }
    }
    return out
  }
})

export const williamsAlligator = ind('ALLIGATOR', {
  shortName: 'Williams Alligator', price: true, params: [13, 8, 8, 5, 5, 3], precision: 4,
  figures: [['jaw', 'Jaw: ', '#2962ff'], ['teeth', 'Teeth: ', '#ef5350'], ['lips', 'Lips: ', '#26a69a']],
  calc: (data, indicator) => {
    const { calcParams } = indicator
    const med = hl2(data)
    const lines: Array<['jaw' | 'teeth' | 'lips', Value[], number]> = [
      ['jaw', wilderAverage(med, positiveInt(calcParams[0], 13)), nonNegativeInt(calcParams[1], 8)],
      ['teeth', wilderAverage(med, positiveInt(calcParams[2], 8)), nonNegativeInt(calcParams[3], 5)],
      ['lips', wilderAverage(med, positiveInt(calcParams[4], 5)), nonNegativeInt(calcParams[5], 3)]
    ]
    const out: Array<{ jaw?: number; teeth?: number; lips?: number }> = data.map(() => ({}))
    const future: Record<'jaw' | 'teeth' | 'lips', Value[]> = {
      jaw: new Array(lines[0][2]).fill(undefined),
      teeth: new Array(lines[1][2]).fill(undefined),
      lips: new Array(lines[2][2]).fill(undefined)
    }
    for (let i = 0; i < data.length; i++) {
      for (const [k, s, sh] of lines) {
        if (s[i] === undefined) continue
        if (i + sh < out.length) out[i + sh][k] = s[i]
        else {
          const fIdx = i + sh - out.length
          if (fIdx >= 0 && fIdx < sh) future[k][fIdx] = s[i]
        }
      }
    }
    ;(indicator as any).extendData = { ...((indicator as any).extendData ?? {}), future }
    return out
  },
  draw: ({ ctx, indicator, bounding, barSpace, xAxis, yAxis }) => {
    const future = (indicator as any).extendData?.future as Record<'jaw' | 'teeth' | 'lips', Value[]> | undefined
    const lastIdx = indicator.result.length - 1
    if (!future || lastIdx < 0 || !(barSpace?.bar > 0)) return false
    const step = barSpace.bar
    const offset = typeof (indicator as any).offset === 'number' ? (indicator as any).offset : 0
    const lastX = xAxis.convertToPixel(lastIdx) + offset * step
    if (!Number.isFinite(lastX) || lastX >= bounding.width) return false
    const lastRes = indicator.result[lastIdx] as Record<string, number | undefined>
    const defaults: Array<['jaw' | 'teeth' | 'lips', string]> = [['jaw', '#2962ff'], ['teeth', '#ef5350'], ['lips', '#26a69a']]
    for (const [key, defColor] of defaults) {
      const plotStyle = (indicator.styles as any)?.plots?.[key]
      if (plotStyle?.visible === false) continue
      const arr = future[key]
      if (!arr?.length) continue
      ctx.save()
      ctx.strokeStyle = plotStyle?.color || defColor
      ctx.lineWidth = plotStyle?.size ?? 1
      if (plotStyle?.style === 'dashed') ctx.setLineDash([4, 4])
      ctx.beginPath()
      let started = false
      if (lastRes?.[key] !== undefined) {
        ctx.moveTo(lastX, yAxis.convertToPixel(lastRes[key]!))
        started = true
      }
      for (let k = 0; k < arr.length; k++) {
        const val = arr[k]
        const x = lastX + (k + 1) * step
        if (x > bounding.width + step) break
        if (val === undefined) { started = false; continue }
        const y = yAxis.convertToPixel(val)
        if (!started) { ctx.moveTo(x, y); started = true } else ctx.lineTo(x, y)
      }
      ctx.stroke()
      ctx.restore()
    }
    return false
  }
})

const secondWaveIndicators: IndicatorTemplate[] = [
  moneyFlowIndex, chaikinMoneyFlow, stochastic, aroon, ultimateOscillator, trueStrengthIndex,
  dema, tema, envelopes, pivotPoints, chaikinOscillator, historicalVolatility, williamsAlligator
]
export default secondWaveIndicators
