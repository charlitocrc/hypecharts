import {
  IndicatorSeries,
  type Indicator,
  type IndicatorDrawCallback,
  type IndicatorFigure,
  type IndicatorTemplate,
  type KLineData
} from 'klinecharts'

export type Value = number | undefined
export const DAY = 86_400_000

export const positiveInt = (v: unknown, fb: number): number => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n > 0 ? n : fb
}

export const nonNegativeInt = (v: unknown, fb: number): number => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n >= 0 ? n : fb
}

export const positiveNumber = (v: unknown, fb: number): number => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : fb
}

export const closes = (d: KLineData[]): number[] => d.map(b => b.close)
export const highs = (d: KLineData[]): number[] => d.map(b => b.high)
export const lows = (d: KLineData[]): number[] => d.map(b => b.low)
export const vols = (d: KLineData[]): number[] => d.map(b => b.volume ?? 0)
export const hlc3 = (d: KLineData[]): number[] => d.map(b => (b.high + b.low + b.close) / 3)
export const hl2 = (d: KLineData[]): number[] => d.map(b => (b.high + b.low) / 2)

export const toSingle = (vals: Value[]): Array<{ value?: number }> =>
  vals.map(v => v === undefined ? {} : { value: v })

export const toRows = <T extends Record<string, number | undefined>>(
  len: number,
  cols: Record<keyof T, Value[]>
): T[] => {
  const keys = Object.keys(cols) as Array<keyof T>
  const out = new Array<T>(len)
  for (let i = 0; i < len; i++) {
    const row = {} as T
    for (let k = 0; k < keys.length; k++) {
      const v = cols[keys[k]][i]
      if (v !== undefined) row[keys[k]] = v as T[keyof T]
    }
    out[i] = row
  }
  return out
}

export type FigSpec =
  | [key: string, title: string]
  | [key: string, title: string, color: string]
  | IndicatorFigure<any>

export const figs = (...items: FigSpec[]): IndicatorFigure<any>[] =>
  items.map(f => Array.isArray(f)
    ? { key: f[0], title: f[1], type: 'line', ...(f[2] ? { styles: () => ({ color: f[2] }) } : {}) }
    : f)

export const barColor = (key: string, up = '#2DC08E', down = '#F92855'): IndicatorFigure<any>['styles'] =>
  ({ current }) => ({ style: 'fill', color: ((current.indicatorData as any)?.[key] ?? 0) >= 0 ? up : down })

export const ind = <T = any>(
  name: string,
  spec: {
    shortName?: string
    price?: boolean
    params?: any[]
    precision?: number
    minValue?: number
    maxValue?: number
    bounds?: [number, number]
    big?: boolean
    guides?: number[]
    figures: FigSpec[] | IndicatorFigure<T>[]
    draw?: IndicatorDrawCallback<T>
    calc: (dataList: KLineData[], indicator: Indicator<T>) => T[]
  }
): IndicatorTemplate<T> => ({
  name,
  shortName: spec.shortName ?? name,
  ...(spec.price ? { series: IndicatorSeries.Price, shouldOhlc: true } : {}),
  ...(spec.big ? { shouldFormatBigNumber: true } : {}),
  calcParams: spec.params ?? [],
  precision: spec.precision ?? 2,
  ...(spec.bounds ? { minValue: spec.bounds[0], maxValue: spec.bounds[1] } : {}),
  ...(spec.minValue !== undefined ? { minValue: spec.minValue } : {}),
  ...(spec.maxValue !== undefined ? { maxValue: spec.maxValue } : {}),
  figures: (spec.figures as FigSpec[]).map(f => Array.isArray(f) ? figs(f)[0] : f),
  ...(spec.draw ? { draw: spec.draw } : spec.guides ? { draw: guideLines(spec.guides) } : {}),
  calc: spec.calc
})

export const rollingSum = (values: number[], period: number): number[] => {
  const out = new Array<number>(values.length).fill(0)
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i]
    if (i >= period) sum -= values[i - period]
    out[i] = sum
  }
  return out
}

export const simpleMovingAverage = (values: Value[], period: number): Value[] => {
  const out: Value[] = new Array(values.length).fill(undefined)
  let sum = 0, count = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v === undefined) { sum = 0; count = 0; continue }
    sum += v; count++
    if (count > period) {
      const old = values[i - period]
      if (old === undefined) { sum = v; count = 1; continue }
      sum -= old; count--
    }
    if (count === period) out[i] = sum / period
  }
  return out
}

export const wilderAverage = (values: number[], period: number): Value[] => {
  const out: Value[] = new Array(values.length).fill(undefined)
  if (values.length < period) return out
  let sum = 0
  for (let i = 0; i < period; i++) sum += values[i]
  let avg = sum / period
  out[period - 1] = avg
  for (let i = period; i < values.length; i++) {
    avg = (avg * (period - 1) + values[i]) / period
    out[i] = avg
  }
  return out
}

export const trueRange = (dataList: KLineData[]): number[] => dataList.map((b, i) => {
  if (i === 0) return b.high - b.low
  const pc = dataList[i - 1].close
  return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc))
})

export const atrSeries = (dataList: KLineData[], period: number): Value[] =>
  wilderAverage(trueRange(dataList), period)

export const optionalEma = (values: Value[], period: number): Value[] => {
  const out: Value[] = new Array(values.length).fill(undefined)
  const alpha = 2 / (period + 1)
  let seed = 0, count = 0, ema: Value
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v === undefined) { seed = 0; count = 0; ema = undefined; continue }
    if (ema === undefined) {
      seed += v; count++
      if (count === period) { ema = seed / period; out[i] = ema }
      continue
    }
    ema += alpha * (v - ema)
    out[i] = ema
  }
  return out
}

export const rollingStdDev = (values: number[], period: number): Value[] => {
  const out: Value[] = new Array(values.length).fill(undefined)
  let mean = 0, sq = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (i < period) {
      const d = v - mean
      mean += d / (i + 1)
      sq += d * (v - mean)
    } else {
      const old = values[i - period]
      const next = mean + (v - old) / period
      sq += (v - old) * (v - next + old - mean)
      mean = next
    }
    if (i >= period - 1) out[i] = Math.sqrt(Math.max(0, sq / period))
  }
  return out
}

export const rollingExtrema = (values: number[], period: number, mode: 'min' | 'max', asIndex = false): Value[] => {
  const out: Value[] = new Array(values.length).fill(undefined)
  const dq: number[] = []
  let head = 0
  for (let i = 0; i < values.length; i++) {
    while (dq.length > head && dq[head] <= i - period) head++
    while (dq.length > head) {
      const last = dq[dq.length - 1]
      if (mode === 'max' ? values[last] > values[i] : values[last] < values[i]) break
      dq.pop()
    }
    dq.push(i)
    if (i >= period - 1) out[i] = asIndex ? dq[head] : values[dq[head]]
  }
  return out
}

export const rateOfChange = (values: Value[], period: number): Value[] => values.map((v, i) => {
  const prev = values[i - period]
  return v === undefined || prev === undefined || prev === 0 ? undefined : (v - prev) / prev * 100
})

export const weightedMovingAverage = (values: Value[], period: number): Value[] => {
  const out: Value[] = new Array(values.length).fill(undefined)
  const denom = period * (period + 1) / 2
  let sSum = 0, wSum = 0, count = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v === undefined) { sSum = 0; wSum = 0; count = 0; continue }
    if (count < period) {
      count++; sSum += v; wSum += count * v
      if (count === period) out[i] = wSum / denom
      continue
    }
    const old = values[i - period]
    if (old === undefined) { sSum = v; wSum = v; count = 1; continue }
    wSum = wSum - sSum + period * v
    sSum += v - old
    out[i] = wSum / denom
  }
  return out
}

export interface RegressionFit { value?: number, slope?: number }

export const rollingLeastSquares = (values: number[], period: number): RegressionFit[] => {
  const out: RegressionFit[] = values.map(() => ({}))
  if (period === 1) return values.map(value => ({ value, slope: 0 }))
  const cx = period * (period - 1) / 2
  const cx2 = (period - 1) * period * (2 * period - 1) / 6
  const denom = period * cx2 - cx * cx
  if (denom === 0) return out
  let sumY = 0, sumXY = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (i < period) { sumY += v; sumXY += i * v }
    else {
      const old = values[i - period]
      sumXY = sumXY - (sumY - old) + (period - 1) * v
      sumY = sumY - old + v
    }
    if (i >= period - 1) {
      const slope = (period * sumXY - cx * sumY) / denom
      out[i] = { value: (sumY - slope * cx) / period + slope * (period - 1), slope }
    }
  }
  return out
}

export const rsiSeries = (values: number[], period: number): Value[] => {
  const out: Value[] = new Array(values.length).fill(undefined)
  if (values.length <= period) return out
  let gain = 0, loss = 0
  for (let i = 1; i <= period; i++) {
    const ch = values[i] - values[i - 1]
    gain += Math.max(ch, 0); loss += Math.max(-ch, 0)
  }
  gain /= period; loss /= period
  const calc = () => loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss)
  out[period] = calc()
  for (let i = period + 1; i < values.length; i++) {
    const ch = values[i] - values[i - 1]
    gain = (gain * (period - 1) + Math.max(ch, 0)) / period
    loss = (loss * (period - 1) + Math.max(-ch, 0)) / period
    out[i] = calc()
  }
  return out
}

export const rollingRms = (values: Value[], period: number): Value[] => {
  const out: Value[] = new Array(values.length).fill(undefined)
  let sum = 0, count = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v === undefined) { sum = 0; count = 0; continue }
    const sq = v * v
    sum += sq; count++
    if (count > period) {
      const old = values[i - period]
      if (old === undefined) { sum = sq; count = 1; continue }
      sum -= old * old; count--
    }
    if (count === period) out[i] = Math.sqrt(sum / period)
  }
  return out
}

export const percentRank = (values: Value[], period: number): Value[] => {
  const out: Value[] = new Array(values.length).fill(undefined)
  const first = values.findIndex(v => v !== undefined)
  if (first === -1) return out
  for (let i = first + period; i < values.length; i++) {
    const v = values[i]!
    let count = 0
    for (let k = i - period; k < i; k++) if (values[k]! <= v) count++
    out[i] = count / period * 100
  }
  return out
}

export const rollingTimeExtrema = (dataList: KLineData[], windowMs: number, mode: 'high' | 'low'): Value[] => {
  const out: Value[] = new Array(dataList.length).fill(undefined)
  const dq: number[] = []
  let head = 0
  for (let i = 0; i < dataList.length; i++) {
    const cutoff = dataList[i].timestamp - windowMs
    while (dq.length > head && dataList[dq[head]].timestamp <= cutoff) head++
    while (dq.length > head) {
      const last = dq[dq.length - 1]
      if (mode === 'high' ? dataList[last].high > dataList[i].high : dataList[last].low < dataList[i].low) break
      dq.pop()
    }
    dq.push(i)
    out[i] = mode === 'high' ? dataList[dq[head]].high : dataList[dq[head]].low
  }
  return out
}

export const fillTriangle = (ctx: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, size = 5): void => {
  ctx.beginPath()
  ctx.moveTo(x, y - dir * size)
  ctx.lineTo(x - size, y + dir * size)
  ctx.lineTo(x + size, y + dir * size)
  ctx.closePath()
  ctx.fill()
}

export const guideLines = (levels: number[]): IndicatorDrawCallback =>
  ({ ctx, bounding, defaultStyles, indicator, yAxis }) => {
    const custom = (indicator.styles as any)?.plots?.guides
    if (custom?.visible === false) return false
    const active = Array.isArray(custom?.levels) && custom.levels.length > 0 ? custom.levels : levels
    ctx.globalAlpha = typeof custom?.opacity === 'number' ? Math.max(0.05, Math.min(1, custom.opacity / 100)) : 0.35
    ctx.lineWidth = 1
    ctx.strokeStyle = custom?.color ?? defaultStyles.lines[0]?.color ?? '#76808f'
    ctx.setLineDash([4, 4])
    for (const level of active) {
      const y = Math.round(yAxis.convertToPixel(level)) + 0.5
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(bounding.width, y)
      ctx.stroke()
    }
    return false
  }
