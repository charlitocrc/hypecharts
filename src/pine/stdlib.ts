import type { KLineData } from 'klinecharts'
import type { PineColor, PineTuple, PineValue } from './types'

// ---------------------------------------------------------------------------
// Value helpers
// ---------------------------------------------------------------------------

export const isNa = (v: PineValue | undefined): boolean =>
  v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v))

export const isPineColor = (v: PineValue | undefined): v is PineColor =>
  typeof v === 'object' && v !== null && '__pineType' in v && v.__pineType === 'color'

export const isPineTuple = (v: PineValue | undefined): v is PineTuple =>
  typeof v === 'object' && v !== null && '__pineType' in v && v.__pineType === 'tuple'

export const makeColor = (rgba: string): PineColor => ({ __pineType: 'color', rgba })
export const makeTuple = (items: PineValue[]): PineTuple => ({ __pineType: 'tuple', items })

export const toNum = (v: PineValue | undefined): number | null => {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'boolean') return v ? 1 : 0
  return null
}

export const toBool = (v: PineValue | undefined): boolean => {
  if (v === null || v === undefined) return false
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0
  if (typeof v === 'string') return v.length > 0
  return true
}

export const toStr = (v: PineValue | undefined): string => {
  if (v === null || v === undefined) return 'NaN'
  if (typeof v === 'string') return v
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NaN'
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (isPineColor(v)) return v.rgba
  return String(v)
}

export const toColorString = (v: PineValue | undefined): string | undefined => {
  if (v === null || v === undefined) return undefined
  if (isPineColor(v)) return v.rgba
  if (typeof v === 'string' && v.length > 0) return v
  return undefined
}

// ---------------------------------------------------------------------------
// Color parsing & manipulation
// ---------------------------------------------------------------------------

export const NAMED_COLORS: Record<string, string> = {
  aqua: '#00bcd4',
  black: '#363a45',
  blue: '#2196f3',
  fuchsia: '#e040fb',
  gray: '#787b86',
  green: '#4caf50',
  lime: '#00e676',
  maroon: '#880e4f',
  navy: '#311b92',
  olive: '#808000',
  orange: '#ff9800',
  purple: '#9c27b0',
  red: '#ff5252',
  silver: '#b2b5be',
  teal: '#00897b',
  white: '#ffffff',
  yellow: '#ffeb3b'
}

export function parseRgba (colorStr: string): [number, number, number, number] {
  const s = colorStr.trim()
  if (s.startsWith('#')) {
    if (s.length === 7) {
      return [
        parseInt(s.slice(1, 3), 16),
        parseInt(s.slice(3, 5), 16),
        parseInt(s.slice(5, 7), 16),
        1
      ]
    }
    if (s.length === 9) {
      return [
        parseInt(s.slice(1, 3), 16),
        parseInt(s.slice(3, 5), 16),
        parseInt(s.slice(5, 7), 16),
        parseInt(s.slice(7, 9), 16) / 255
      ]
    }
  }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i)
  if (m) {
    return [
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
      m[4] !== undefined ? Number(m[4]) : 1
    ]
  }
  return [33, 150, 243, 1]
}

export function formatRgba (r: number, g: number, b: number, a: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)))
  const cg = Math.max(0, Math.min(255, Math.round(g)))
  const cb = Math.max(0, Math.min(255, Math.round(b)))
  const ca = Math.max(0, Math.min(1, a))
  if (ca >= 0.999) {
    return `#${cr.toString(16).padStart(2, '0')}${cg.toString(16).padStart(2, '0')}${cb.toString(16).padStart(2, '0')}`
  }
  return `rgba(${cr}, ${cg}, ${cb}, ${Number(ca.toFixed(3))})`
}

export function applyTransparency (colorStr: string, transp: number): string {
  const [r, g, b] = parseRgba(colorStr)
  const clamped = Math.max(0, Math.min(100, transp))
  return formatRgba(r, g, b, 1 - clamped / 100)
}

// ---------------------------------------------------------------------------
// Namespace constants
// ---------------------------------------------------------------------------

export const PINE_NAMESPACES: Record<string, Record<string, PineValue>> = {
  color: Object.fromEntries(
    Object.entries(NAMED_COLORS).map(([k, v]) => [k, makeColor(v)])
  ),
  plot: {
    style_line: 'line',
    style_stepline: 'stepline',
    style_stepline_diamond: 'stepline',
    style_histogram: 'histogram',
    style_columns: 'columns',
    style_circles: 'circles',
    style_cross: 'cross',
    style_area: 'area',
    style_areabr: 'area',
    style_linebr: 'linebr'
  },
  hline: {
    style_solid: 'solid',
    style_dashed: 'dashed',
    style_dotted: 'dotted'
  },
  shape: {
    triangleup: 'triangleup',
    triangledown: 'triangledown',
    circle: 'circle',
    cross: 'cross',
    xcross: 'xcross',
    diamond: 'diamond',
    square: 'square',
    labelup: 'labelup',
    labeldown: 'labeldown',
    arrowup: 'arrowup',
    arrowdown: 'arrowdown',
    flag: 'flag'
  },
  location: {
    abovebar: 'abovebar',
    belowbar: 'belowbar',
    top: 'top',
    bottom: 'bottom',
    absolute: 'absolute'
  },
  size: {
    auto: 'auto',
    tiny: 'tiny',
    small: 'small',
    normal: 'normal',
    large: 'large',
    huge: 'huge'
  },
  format: {
    inherit: 'inherit',
    price: 'price',
    volume: 'volume',
    percent: 'percent',
    mintick: 'mintick'
  },
  display: {
    all: 'all',
    none: 'none',
    pane: 'pane',
    status_line: 'status_line',
    price_scale: 'price_scale',
    data_window: 'data_window'
  },
  math: {
    pi: Math.PI,
    e: Math.E,
    phi: (1 + Math.sqrt(5)) / 2,
    rphi: (Math.sqrt(5) - 1) / 2
  },
  barmerge: {
    gaps_off: 'gaps_off',
    gaps_on: 'gaps_on',
    lookahead_off: 'lookahead_off',
    lookahead_on: 'lookahead_on'
  },
  strategy: {
    long: 'long',
    short: 'short',
    fixed: 'fixed',
    cash: 'cash',
    percent_of_equity: 'percent_of_equity',
    'commission.percent': 'percent',
    'commission.cash_per_contract': 'cash_per_contract',
    'commission.cash_per_order': 'cash_per_order'
  },
  line: {
    style_solid: 'solid',
    style_dashed: 'dashed',
    style_dotted: 'dotted',
    style_arrow_left: 'arrow_left',
    style_arrow_right: 'arrow_right',
    style_arrow_both: 'arrow_both'
  },
  label: {
    style_none: 'none',
    style_label_up: 'label_up',
    style_label_down: 'label_down',
    style_label_left: 'label_left',
    style_label_right: 'label_right',
    style_label_center: 'label_center',
    style_circle: 'circle',
    style_triangleup: 'triangleup',
    style_triangledown: 'triangledown',
    style_square: 'square',
    style_diamond: 'diamond',
    style_cross: 'cross',
    style_xcross: 'xcross',
    style_flag: 'flag'
  },
  extend: {
    none: 'none',
    left: 'left',
    right: 'right',
    both: 'both'
  },
  xloc: {
    bar_index: 'bar_index',
    bar_time: 'bar_time'
  },
  yloc: {
    price: 'price',
    abovebar: 'abovebar',
    belowbar: 'belowbar'
  },
  position: {
    top_left: 'top_left',
    top_center: 'top_center',
    top_right: 'top_right',
    middle_left: 'middle_left',
    middle_center: 'middle_center',
    middle_right: 'middle_right',
    bottom_left: 'bottom_left',
    bottom_center: 'bottom_center',
    bottom_right: 'bottom_right'
  },
  text: {
    align_left: 'left',
    align_center: 'center',
    align_right: 'right'
  },
  order: {
    ascending: 'ascending',
    descending: 'descending'
  }
}

// ---------------------------------------------------------------------------
// Resolved argument helper
// ---------------------------------------------------------------------------

export interface ResolvedArgs {
  pos: PineValue[]
  named: Record<string, PineValue>
}

export function arg (args: ResolvedArgs, index: number, name?: string, fallback: PineValue = null): PineValue {
  if (name && Object.prototype.hasOwnProperty.call(args.named, name)) {
    return args.named[name]
  }
  if (index < args.pos.length) {
    return args.pos[index]
  }
  return fallback
}

// ---------------------------------------------------------------------------
// math.* functions
// ---------------------------------------------------------------------------

export function evalMathBuiltin (fn: string, args: ResolvedArgs): PineValue {
  const n0 = toNum(arg(args, 0))
  const n1 = toNum(arg(args, 1))
  switch (fn) {
    case 'abs': return n0 === null ? null : Math.abs(n0)
    case 'acos': return n0 === null ? null : Math.acos(n0)
    case 'asin': return n0 === null ? null : Math.asin(n0)
    case 'atan': return n0 === null ? null : Math.atan(n0)
    case 'ceil': return n0 === null ? null : Math.ceil(n0)
    case 'cos': return n0 === null ? null : Math.cos(n0)
    case 'exp': return n0 === null ? null : Math.exp(n0)
    case 'floor': return n0 === null ? null : Math.floor(n0)
    case 'log': return n0 === null || n0 <= 0 ? null : Math.log(n0)
    case 'log10': return n0 === null || n0 <= 0 ? null : Math.log10(n0)
    case 'sin': return n0 === null ? null : Math.sin(n0)
    case 'sqrt': return n0 === null || n0 < 0 ? null : Math.sqrt(n0)
    case 'tan': return n0 === null ? null : Math.tan(n0)
    case 'sign': return n0 === null ? null : Math.sign(n0)
    case 'todegrees': return n0 === null ? null : n0 * (180 / Math.PI)
    case 'toradians': return n0 === null ? null : n0 * (Math.PI / 180)
    case 'pow': return n0 === null || n1 === null ? null : Math.pow(n0, n1)
    case 'round': {
      if (n0 === null) return null
      if (n1 === null) return Math.round(n0)
      const f = Math.pow(10, Math.floor(n1))
      return Math.round(n0 * f) / f
    }
    case 'max': {
      const nums = args.pos.map(toNum)
      if (nums.length === 0 || nums.some(v => v === null)) return null
      return Math.max(...(nums as number[]))
    }
    case 'min': {
      const nums = args.pos.map(toNum)
      if (nums.length === 0 || nums.some(v => v === null)) return null
      return Math.min(...(nums as number[]))
    }
    case 'avg': {
      const nums = args.pos.map(toNum)
      if (nums.length === 0 || nums.some(v => v === null)) return null
      return (nums as number[]).reduce((a, b) => a + b, 0) / nums.length
    }
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// color.* functions
// ---------------------------------------------------------------------------

export function evalColorBuiltin (fn: string, args: ResolvedArgs): PineValue {
  switch (fn) {
    case 'new': {
      const c = toColorString(arg(args, 0, 'color'))
      if (!c) return null
      const transp = toNum(arg(args, 1, 'transp', 0)) ?? 0
      return makeColor(applyTransparency(c, transp))
    }
    case 'rgb': {
      const r = toNum(arg(args, 0, 'red'))
      const g = toNum(arg(args, 1, 'green'))
      const b = toNum(arg(args, 2, 'blue'))
      const t = toNum(arg(args, 3, 'transp', 0)) ?? 0
      if (r === null || g === null || b === null) return null
      return makeColor(formatRgba(r, g, b, 1 - Math.max(0, Math.min(100, t)) / 100))
    }
    case 'from_gradient': {
      const val = toNum(arg(args, 0, 'value'))
      const bot = toNum(arg(args, 1, 'bottom_value'))
      const top = toNum(arg(args, 2, 'top_value'))
      const cBot = toColorString(arg(args, 3, 'bottom_color'))
      const cTop = toColorString(arg(args, 4, 'top_color'))
      if (val === null || bot === null || top === null || !cBot || !cTop) return null
      const ratio = top === bot ? 0 : Math.max(0, Math.min(1, (val - bot) / (top - bot)))
      const [r1, g1, b1, a1] = parseRgba(cBot)
      const [r2, g2, b2, a2] = parseRgba(cTop)
      return makeColor(formatRgba(
        r1 + (r2 - r1) * ratio,
        g1 + (g2 - g1) * ratio,
        b1 + (b2 - b1) * ratio,
        a1 + (a2 - a1) * ratio
      ))
    }
    case 'r': {
      const c = toColorString(arg(args, 0))
      return c ? parseRgba(c)[0] : null
    }
    case 'g': {
      const c = toColorString(arg(args, 0))
      return c ? parseRgba(c)[1] : null
    }
    case 'b': {
      const c = toColorString(arg(args, 0))
      return c ? parseRgba(c)[2] : null
    }
    case 't': {
      const c = toColorString(arg(args, 0))
      return c ? Math.round((1 - parseRgba(c)[3]) * 100) : null
    }
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// Stateful ta.* library (bar-by-bar per call-site)
// ---------------------------------------------------------------------------

export interface TaContext {
  bars: KLineData[]
  barIndex: number
  getState: (key: string) => Record<string, any>
}

const pushWindow = (buf: Array<number | null>, val: number | null, maxLen: number): void => {
  buf.push(val)
  if (buf.length > maxLen) buf.shift()
}

const stepSma = (st: Record<string, any>, src: number | null, len: number): number | null => {
  if (len <= 0) return null
  if (!st.buf) st.buf = [] as Array<number | null>
  pushWindow(st.buf, src, len)
  if (st.buf.length < len) return null
  let sum = 0
  for (let i = 0; i < len; i++) {
    const v = st.buf[i]
    if (v === null) return null
    sum += v
  }
  return sum / len
}

const stepEma = (st: Record<string, any>, src: number | null, len: number): number | null => {
  if (len <= 0) return null
  const alpha = 2 / (len + 1)
  if (src === null) return st.ema ?? null
  if (st.ema === undefined) {
    if (!st.seed) st.seed = [] as number[]
    st.seed.push(src)
    if (st.seed.length < len) return null
    let sum = 0
    for (let i = 0; i < len; i++) sum += st.seed[i]
    st.ema = sum / len
    return st.ema
  }
  st.ema = alpha * src + (1 - alpha) * st.ema
  return st.ema
}

const stepRma = (st: Record<string, any>, src: number | null, len: number): number | null => {
  if (len <= 0) return null
  const alpha = 1 / len
  if (src === null) return st.rma ?? null
  if (st.rma === undefined) {
    if (!st.seed) st.seed = [] as number[]
    st.seed.push(src)
    if (st.seed.length < len) return null
    let sum = 0
    for (let i = 0; i < len; i++) sum += st.seed[i]
    st.rma = sum / len
    return st.rma
  }
  st.rma = alpha * src + (1 - alpha) * st.rma
  return st.rma
}

const stepWma = (st: Record<string, any>, src: number | null, len: number): number | null => {
  if (len <= 0) return null
  if (!st.buf) st.buf = [] as Array<number | null>
  pushWindow(st.buf, src, len)
  if (st.buf.length < len) return null
  let num = 0
  let denom = 0
  for (let i = 0; i < len; i++) {
    const v = st.buf[i]
    if (v === null) return null
    const w = i + 1
    num += v * w
    denom += w
  }
  return num / denom
}

const barTrueRange = (bars: KLineData[], idx: number, handleNa = false): number | null => {
  const b = bars[idx]
  if (idx === 0) {
    return handleNa ? b.high - b.low : null
  }
  const pc = bars[idx - 1].close
  return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc))
}

const stepVariance = (buf: Array<number | null>, len: number, biased: boolean): number | null => {
  if (buf.length < len || len <= 0) return null
  let sum = 0
  for (let i = 0; i < len; i++) {
    if (buf[i] === null) return null
    sum += buf[i]!
  }
  const mean = sum / len
  let sq = 0
  for (let i = 0; i < len; i++) {
    const d = buf[i]! - mean
    sq += d * d
  }
  const denom = biased ? len : Math.max(1, len - 1)
  return sq / denom
}

export function evalTaBuiltin (fn: string, args: ResolvedArgs, ctx: TaContext, stateKey: string): PineValue {
  const st = ctx.getState(stateKey)
  const bar = ctx.bars[ctx.barIndex]

  switch (fn) {
    case 'sma': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      return stepSma(st, src, len)
    }

    case 'ema': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      return stepEma(st, src, len)
    }

    case 'rma': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      return stepRma(st, src, len)
    }

    case 'wma': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      return stepWma(st, src, len)
    }

    case 'vwma': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      const vol = bar.volume ?? 0
      const pv = src === null ? null : src * vol
      const num = stepSma(ctx.getState(`${stateKey}:pv`), pv, len)
      const den = stepSma(ctx.getState(`${stateKey}:v`), vol, len)
      return num === null || den === null || den === 0 ? null : num / den
    }

    case 'hma': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      if (len <= 0) return null
      const half = Math.max(1, Math.floor(len / 2))
      const sq = Math.max(1, Math.round(Math.sqrt(len)))
      const wHalf = stepWma(ctx.getState(`${stateKey}:h`), src, half)
      const wFull = stepWma(ctx.getState(`${stateKey}:f`), src, len)
      const diff = wHalf === null || wFull === null ? null : 2 * wHalf - wFull
      return stepWma(ctx.getState(`${stateKey}:s`), diff, sq)
    }

    case 'swma': {
      const src = toNum(arg(args, 0, 'source'))
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, 4)
      if (st.buf.length < 4 || st.buf.some((v: number | null) => v === null)) return null
      return st.buf[0] / 6 + (st.buf[1] * 2) / 6 + (st.buf[2] * 2) / 6 + st.buf[3] / 6
    }

    case 'alma': {
      const src = toNum(arg(args, 0, 'series'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      const offset = toNum(arg(args, 2, 'offset', 0.85)) ?? 0.85
      const sigma = toNum(arg(args, 3, 'sigma', 6)) ?? 6
      if (len <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      if (st.buf.length < len || st.buf.some((v: number | null) => v === null)) return null
      const m = offset * (len - 1)
      const s = len / sigma
      let norm = 0
      let sum = 0
      for (let i = 0; i < len; i++) {
        const w = Math.exp(-((i - m) * (i - m)) / (2 * s * s))
        norm += w
        sum += st.buf[i] * w
      }
      return norm === 0 ? null : sum / norm
    }

    case 'linreg': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      const offset = toNum(arg(args, 2, 'offset', 0)) ?? 0
      if (len <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      if (st.buf.length < len || st.buf.some((v: number | null) => v === null)) return null
      if (len === 1) return st.buf[0]
      let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0
      for (let i = 0; i < len; i++) {
        const y = st.buf[i]!
        sumX += i
        sumY += y
        sumXY += i * y
        sumX2 += i * i
      }
      const denom = len * sumX2 - sumX * sumX
      if (denom === 0) return null
      const slope = (len * sumXY - sumX * sumY) / denom
      const intercept = (sumY - slope * sumX) / len
      return intercept + slope * (len - 1 - offset)
    }

    case 'tr': {
      const handleNa = toBool(arg(args, 0, 'handle_na', false))
      return barTrueRange(ctx.bars, ctx.barIndex, handleNa)
    }

    case 'atr': {
      const len = Math.floor(toNum(arg(args, 0, 'length')) ?? 14)
      const tr = barTrueRange(ctx.bars, ctx.barIndex, true)
      return stepRma(st, tr, len)
    }

    case 'rsi': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 14)
      const prev: number | null = st.prev ?? null
      st.prev = src
      if (src === null || prev === null) return null
      const diff = src - prev
      const gain = diff > 0 ? diff : 0
      const loss = diff < 0 ? -diff : 0
      const avgGain = stepRma(ctx.getState(`${stateKey}:g`), gain, len)
      const avgLoss = stepRma(ctx.getState(`${stateKey}:l`), loss, len)
      if (avgGain === null || avgLoss === null) return null
      if (avgLoss === 0) return 100
      if (avgGain === 0) return 0
      const rs = avgGain / avgLoss
      return 100 - 100 / (1 + rs)
    }

    case 'macd': {
      const src = toNum(arg(args, 0, 'source'))
      const fastLen = Math.floor(toNum(arg(args, 1, 'fastlen')) ?? 12)
      const slowLen = Math.floor(toNum(arg(args, 2, 'slowlen')) ?? 26)
      const sigLen = Math.floor(toNum(arg(args, 3, 'siglen')) ?? 9)
      const fast = stepEma(ctx.getState(`${stateKey}:f`), src, fastLen)
      const slow = stepEma(ctx.getState(`${stateKey}:s`), src, slowLen)
      const macdLine = fast === null || slow === null ? null : fast - slow
      const sigLine = stepEma(ctx.getState(`${stateKey}:sig`), macdLine, sigLen)
      const histLine = macdLine === null || sigLine === null ? null : macdLine - sigLine
      return makeTuple([macdLine, sigLine, histLine])
    }

    case 'bb': {
      const src = toNum(arg(args, 0, 'series'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 20)
      const mult = toNum(arg(args, 2, 'mult')) ?? 2
      const basis = stepSma(ctx.getState(`${stateKey}:sma`), src, len)
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      const variance = stepVariance(st.buf, len, true)
      if (basis === null || variance === null) return makeTuple([null, null, null])
      const dev = mult * Math.sqrt(Math.max(0, variance))
      return makeTuple([basis, basis + dev, basis - dev])
    }

    case 'bbw': {
      const src = toNum(arg(args, 0, 'series'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 20)
      const mult = toNum(arg(args, 2, 'mult')) ?? 2
      const basis = stepSma(ctx.getState(`${stateKey}:sma`), src, len)
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      const variance = stepVariance(st.buf, len, true)
      if (basis === null || variance === null || basis === 0) return null
      const dev = mult * Math.sqrt(Math.max(0, variance))
      return (2 * dev) / basis
    }

    case 'kc': {
      const src = toNum(arg(args, 0, 'series'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 20)
      const mult = toNum(arg(args, 2, 'mult')) ?? 2
      const useTr = toBool(arg(args, 3, 'useTrueRange', true))
      const basis = stepEma(ctx.getState(`${stateKey}:ema`), src, len)
      const rangeVal = useTr ? barTrueRange(ctx.bars, ctx.barIndex, true) : bar.high - bar.low
      const rangeMa = stepEma(ctx.getState(`${stateKey}:rng`), rangeVal, len)
      if (basis === null || rangeMa === null) return makeTuple([null, null, null])
      return makeTuple([basis, basis + rangeMa * mult, basis - rangeMa * mult])
    }

    case 'supertrend': {
      const factor = toNum(arg(args, 0, 'factor')) ?? 3
      const atrPeriod = Math.floor(toNum(arg(args, 1, 'atrPeriod')) ?? 10)
      const tr = barTrueRange(ctx.bars, ctx.barIndex, true)
      const atr = stepRma(ctx.getState(`${stateKey}:atr`), tr, atrPeriod)
      if (atr === null) return makeTuple([null, null])
      const hl2 = (bar.high + bar.low) / 2
      let upperBand = hl2 + factor * atr
      let lowerBand = hl2 - factor * atr
      const prevLower: number | null = st.lowerBand ?? null
      const prevUpper: number | null = st.upperBand ?? null
      const prevClose = ctx.barIndex > 0 ? ctx.bars[ctx.barIndex - 1].close : bar.close
      if (prevLower !== null && !(lowerBand > prevLower || prevClose < prevLower)) {
        lowerBand = prevLower
      }
      if (prevUpper !== null && !(upperBand < prevUpper || prevClose > prevUpper)) {
        upperBand = prevUpper
      }
      let direction: number
      if (st.prevAtr === undefined) {
        direction = 1
      } else if (st.supertrend === prevUpper) {
        direction = bar.close > upperBand ? -1 : 1
      } else {
        direction = bar.close < lowerBand ? 1 : -1
      }
      const supertrend = direction === -1 ? lowerBand : upperBand
      st.lowerBand = lowerBand
      st.upperBand = upperBand
      st.supertrend = supertrend
      st.prevAtr = atr
      return makeTuple([supertrend, direction])
    }

    case 'stdev': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      const biased = toBool(arg(args, 2, 'biased', true))
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      const v = stepVariance(st.buf, len, biased)
      return v === null ? null : Math.sqrt(Math.max(0, v))
    }

    case 'variance': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      const biased = toBool(arg(args, 2, 'biased', true))
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      return stepVariance(st.buf, len, biased)
    }

    case 'dev': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      if (st.buf.length < len || len <= 0) return null
      let sum = 0
      for (let i = 0; i < len; i++) {
        if (st.buf[i] === null) return null
        sum += st.buf[i]!
      }
      const mean = sum / len
      let mad = 0
      for (let i = 0; i < len; i++) mad += Math.abs(st.buf[i]! - mean)
      return mad / len
    }

    case 'highest':
    case 'lowest':
    case 'highestbars':
    case 'lowestbars': {
      const isHigh = fn.startsWith('highest')
      const isBars = fn.endsWith('bars')
      let src: number | null
      let len: number
      if (args.pos.length === 1 && !('source' in args.named)) {
        src = isHigh ? bar.high : bar.low
        len = Math.floor(toNum(arg(args, 0, 'length')) ?? 0)
      } else {
        src = toNum(arg(args, 0, 'source'))
        len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      }
      if (len <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      if (st.buf.length < len) return null
      let bestVal: number | null = null
      let bestOffset = 0
      for (let i = 0; i < len; i++) {
        const v = st.buf[i]
        if (v === null) return null
        if (bestVal === null || (isHigh ? v >= bestVal : v <= bestVal)) {
          bestVal = v
          bestOffset = i - (len - 1) // 0 for current bar, negative for older bars
        }
      }
      return isBars ? bestOffset : bestVal
    }

    case 'stoch': {
      const src = toNum(arg(args, 0, 'source'))
      const hi = toNum(arg(args, 1, 'high'))
      const lo = toNum(arg(args, 2, 'low'))
      const len = Math.floor(toNum(arg(args, 3, 'length')) ?? 14)
      if (len <= 0) return null
      if (!st.hiBuf) { st.hiBuf = []; st.loBuf = [] }
      pushWindow(st.hiBuf, hi, len)
      pushWindow(st.loBuf, lo, len)
      if (src === null || st.hiBuf.length < len) return null
      let maxH = -Infinity
      let minL = Infinity
      for (let i = 0; i < len; i++) {
        if (st.hiBuf[i] === null || st.loBuf[i] === null) return null
        if (st.hiBuf[i] > maxH) maxH = st.hiBuf[i]
        if (st.loBuf[i] < minL) minL = st.loBuf[i]
      }
      return maxH === minL ? 0 : ((src - minL) / (maxH - minL)) * 100
    }

    case 'cci': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 20)
      if (len <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      if (src === null || st.buf.length < len) return null
      let sum = 0
      for (let i = 0; i < len; i++) {
        if (st.buf[i] === null) return null
        sum += st.buf[i]!
      }
      const mean = sum / len
      let mad = 0
      for (let i = 0; i < len; i++) mad += Math.abs(st.buf[i]! - mean)
      const avgDev = mad / len
      return avgDev === 0 ? 0 : (src - mean) / (0.015 * avgDev)
    }

    case 'cmo': {
      const src = toNum(arg(args, 0, 'series'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 9)
      const prev: number | null = st.prev ?? null
      st.prev = src
      const mom = src === null || prev === null ? null : src - prev
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, mom, len)
      if (st.buf.length < len || len <= 0) return null
      let s1 = 0, s2 = 0
      for (let i = 0; i < len; i++) {
        const m = st.buf[i]
        if (m === null) return null
        if (m >= 0) s1 += m
        else s2 -= m
      }
      return s1 + s2 === 0 ? 0 : (100 * (s1 - s2)) / (s1 + s2)
    }

    case 'mfi': {
      const src = toNum(arg(args, 0, 'series'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 14)
      const prev: number | null = st.prev ?? null
      st.prev = src
      const vol = bar.volume ?? 0
      const pos = src !== null && prev !== null && src > prev ? src * vol : 0
      const neg = src !== null && prev !== null && src < prev ? src * vol : 0
      if (!st.posBuf) { st.posBuf = []; st.negBuf = [] }
      pushWindow(st.posBuf, src !== null && prev !== null ? pos : null, len)
      pushWindow(st.negBuf, src !== null && prev !== null ? neg : null, len)
      if (st.posBuf.length < len || len <= 0) return null
      let pSum = 0, nSum = 0
      for (let i = 0; i < len; i++) {
        if (st.posBuf[i] === null || st.negBuf[i] === null) return null
        pSum += st.posBuf[i]
        nSum += st.negBuf[i]
      }
      if (nSum === 0) return 100
      if (pSum === 0) return 0
      return 100 - 100 / (1 + pSum / nSum)
    }

    case 'mom': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 10)
      if (len <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len + 1)
      if (st.buf.length <= len || src === null || st.buf[0] === null) return null
      return src - st.buf[0]
    }

    case 'roc': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 9)
      if (len <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len + 1)
      if (st.buf.length <= len || src === null || st.buf[0] === null || st.buf[0] === 0) return null
      return ((src - st.buf[0]) / st.buf[0]) * 100
    }

    case 'tsi': {
      const src = toNum(arg(args, 0, 'source'))
      const shortLen = Math.floor(toNum(arg(args, 1, 'short_length')) ?? 13)
      const longLen = Math.floor(toNum(arg(args, 2, 'long_length')) ?? 25)
      const prev: number | null = st.prev ?? null
      st.prev = src
      const pc = src === null || prev === null ? null : src - prev
      const apc = pc === null ? null : Math.abs(pc)
      const dsPc = stepEma(ctx.getState(`${stateKey}:s1`), stepEma(ctx.getState(`${stateKey}:l1`), pc, longLen), shortLen)
      const dsApc = stepEma(ctx.getState(`${stateKey}:s2`), stepEma(ctx.getState(`${stateKey}:l2`), apc, longLen), shortLen)
      return dsPc === null || dsApc === null || dsApc === 0 ? null : dsPc / dsApc
    }

    case 'dmi': {
      const diLen = Math.floor(toNum(arg(args, 0, 'diLength')) ?? 14)
      const adxLen = Math.floor(toNum(arg(args, 1, 'adxSmoothing')) ?? 14)
      const prevBar = ctx.barIndex > 0 ? ctx.bars[ctx.barIndex - 1] : null
      const up = prevBar ? bar.high - prevBar.high : null
      const down = prevBar ? prevBar.low - bar.low : null
      const plusDM = up === null || down === null ? null : (up > down && up > 0 ? up : 0)
      const minusDM = up === null || down === null ? null : (down > up && down > 0 ? down : 0)
      const tr = barTrueRange(ctx.bars, ctx.barIndex, true)
      const trur = stepRma(ctx.getState(`${stateKey}:tr`), tr, diLen)
      const pRma = stepRma(ctx.getState(`${stateKey}:p`), plusDM, diLen)
      const mRma = stepRma(ctx.getState(`${stateKey}:m`), minusDM, diLen)
      const plus = trur && pRma !== null ? (100 * pRma) / trur : null
      const minus = trur && mRma !== null ? (100 * mRma) / trur : null
      const sum = plus !== null && minus !== null ? plus + minus : null
      const dx = plus !== null && minus !== null && sum !== null ? (100 * Math.abs(plus - minus)) / (sum === 0 ? 1 : sum) : null
      const adx = stepRma(ctx.getState(`${stateKey}:adx`), dx, adxLen)
      return makeTuple([plus, minus, adx])
    }

    case 'crossover': {
      const a = toNum(arg(args, 0, 'source1'))
      const b = toNum(arg(args, 1, 'source2'))
      const prevA: number | null = st.a ?? null
      const prevB: number | null = st.b ?? null
      st.a = a
      st.b = b
      if (a === null || b === null || prevA === null || prevB === null) return false
      return a > b && prevA <= prevB
    }

    case 'crossunder': {
      const a = toNum(arg(args, 0, 'source1'))
      const b = toNum(arg(args, 1, 'source2'))
      const prevA: number | null = st.a ?? null
      const prevB: number | null = st.b ?? null
      st.a = a
      st.b = b
      if (a === null || b === null || prevA === null || prevB === null) return false
      return a < b && prevA >= prevB
    }

    case 'cross': {
      const a = toNum(arg(args, 0, 'source1'))
      const b = toNum(arg(args, 1, 'source2'))
      const prevA: number | null = st.a ?? null
      const prevB: number | null = st.b ?? null
      st.a = a
      st.b = b
      if (a === null || b === null || prevA === null || prevB === null) return false
      return (a > b && prevA <= prevB) || (a < b && prevA >= prevB)
    }

    case 'change': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length', 1)) ?? 1)
      if (len <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len + 1)
      if (st.buf.length <= len || src === null || st.buf[0] === null) return null
      return src - st.buf[0]
    }

    case 'rising':
    case 'falling': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 1)
      if (len <= 0) return false
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len + 1)
      if (st.buf.length <= len || src === null) return false
      for (let i = 0; i < len; i++) {
        const prev = st.buf[i]
        if (prev === null) return false
        if (fn === 'rising' ? !(src > prev) : !(src < prev)) return false
      }
      return true
    }

    case 'barssince': {
      const cond = toBool(arg(args, 0, 'condition'))
      if (cond) {
        st.count = 0
      } else if (typeof st.count === 'number') {
        st.count += 1
      }
      return st.count ?? null
    }

    case 'valuewhen': {
      const cond = toBool(arg(args, 0, 'condition'))
      const src = arg(args, 1, 'source')
      const occ = Math.floor(toNum(arg(args, 2, 'occurrence', 0)) ?? 0)
      if (!st.hits) st.hits = [] as PineValue[]
      if (cond) {
        st.hits.unshift(src)
        if (st.hits.length > 500) st.hits.pop()
      }
      return occ >= 0 && occ < st.hits.length ? st.hits[occ] : null
    }

    case 'cum': {
      const src = toNum(arg(args, 0, 'source'))
      if (src !== null) {
        st.acc = (st.acc ?? 0) + src
      }
      return st.acc ?? null
    }

    case 'pivothigh':
    case 'pivotlow': {
      const isHigh = fn === 'pivothigh'
      let src: number | null
      let left: number
      let right: number
      if (args.pos.length === 2 && !('source' in args.named)) {
        src = isHigh ? bar.high : bar.low
        left = Math.floor(toNum(arg(args, 0, 'leftbars')) ?? 0)
        right = Math.floor(toNum(arg(args, 1, 'rightbars')) ?? 0)
      } else {
        src = toNum(arg(args, 0, 'source'))
        left = Math.floor(toNum(arg(args, 1, 'leftbars')) ?? 0)
        right = Math.floor(toNum(arg(args, 2, 'rightbars')) ?? 0)
      }
      const win = left + right + 1
      if (left < 0 || right < 0 || win <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, win)
      if (st.buf.length < win) return null
      const pivotVal = st.buf[left]
      if (pivotVal === null) return null
      for (let i = 0; i < win; i++) {
        if (i === left) continue
        const v = st.buf[i]
        if (v === null) return null
        if (isHigh ? v > pivotVal : v < pivotVal) return null
        if (i > left && (isHigh ? v >= pivotVal : v <= pivotVal)) return null
      }
      return pivotVal
    }

    case 'percentrank': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      if (len <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len + 1)
      if (src === null || st.buf.length <= len) return null
      let count = 0
      for (let i = 0; i < len; i++) {
        const v = st.buf[i]
        if (v === null) return null
        if (v <= src) count++
      }
      return (count / len) * 100
    }

    case 'median': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      if (len <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      if (st.buf.length < len) return null
      const vals: number[] = []
      for (let i = 0; i < len; i++) {
        if (st.buf[i] === null) return null
        vals.push(st.buf[i]!)
      }
      vals.sort((a, b) => a - b)
      const mid = Math.floor(len / 2)
      return len % 2 === 1 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2
    }

    case 'range': {
      const src = toNum(arg(args, 0, 'source'))
      const len = Math.floor(toNum(arg(args, 1, 'length')) ?? 0)
      if (len <= 0) return null
      if (!st.buf) st.buf = [] as Array<number | null>
      pushWindow(st.buf, src, len)
      if (st.buf.length < len) return null
      let max = -Infinity, min = Infinity
      for (let i = 0; i < len; i++) {
        const v = st.buf[i]
        if (v === null) return null
        if (v > max) max = v
        if (v < min) min = v
      }
      return max - min
    }

    case 'vwap': {
      const src = toNum(arg(args, 0, 'source')) ?? (bar.high + bar.low + bar.close) / 3
      const dayKey = Math.floor(bar.timestamp / 86_400_000)
      if (st.dayKey !== dayKey) {
        st.dayKey = dayKey
        st.cumPV = 0
        st.cumV = 0
      }
      const vol = bar.volume ?? 0
      st.cumPV += src * vol
      st.cumV += vol
      return st.cumV > 0 ? st.cumPV / st.cumV : src
    }

    case 'sar': {
      const start = toNum(arg(args, 0, 'start', 0.02)) ?? 0.02
      const inc = toNum(arg(args, 1, 'inc', 0.02)) ?? 0.02
      const maxAf = toNum(arg(args, 2, 'max', 0.2)) ?? 0.2
      if (ctx.barIndex === 0) return null
      const prevBar = ctx.bars[ctx.barIndex - 1]
      if (st.sar === undefined) {
        st.isLong = bar.close >= prevBar.close
        st.sar = st.isLong ? prevBar.low : prevBar.high
        st.ep = st.isLong ? bar.high : bar.low
        st.af = start
        return st.sar
      }
      let sar = st.sar + st.af * (st.ep - st.sar)
      if (st.isLong) {
        sar = Math.min(sar, prevBar.low, ctx.barIndex >= 2 ? ctx.bars[ctx.barIndex - 2].low : prevBar.low)
        if (bar.low < sar) {
          st.isLong = false
          sar = st.ep
          st.ep = bar.low
          st.af = start
        } else if (bar.high > st.ep) {
          st.ep = bar.high
          st.af = Math.min(maxAf, st.af + inc)
        }
      } else {
        sar = Math.max(sar, prevBar.high, ctx.barIndex >= 2 ? ctx.bars[ctx.barIndex - 2].high : prevBar.high)
        if (bar.high > sar) {
          st.isLong = true
          sar = st.ep
          st.ep = bar.high
          st.af = start
        } else if (bar.low < st.ep) {
          st.ep = bar.low
          st.af = Math.min(maxAf, st.af + inc)
        }
      }
      st.sar = sar
      return sar
    }

    default:
      return null
  }
}
