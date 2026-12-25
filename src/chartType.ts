import { CandleType, type KLineData } from 'klinecharts'
import { atrSeries } from './indicator/math'
import type { Period } from './types'

export type SyntheticChartType = 'heikin_ashi' | 'renko' | 'line_break'
export type ChartType = CandleType | SyntheticChartType
export const SYNTHETIC_CHART_TYPES: SyntheticChartType[] = ['heikin_ashi', 'renko', 'line_break']

export const isSynthetic = (type: ChartType): type is SyntheticChartType => (SYNTHETIC_CHART_TYPES as string[]).includes(type)
export const isBrickType = (type: ChartType): boolean => type === 'renko' || type === 'line_break'
export const isLineLockedPeriod = (period: Period, allowSecondCandles = false): boolean =>
  !allowSecondCandles && period.timespan === 'second'
export const resolveChartTypeForPeriod = (period: Period, type: ChartType, allowSecondCandles = false): ChartType =>
  isLineLockedPeriod(period, allowSecondCandles) ? CandleType.Line : type
export const nativeCandleType = (type: ChartType): CandleType => isSynthetic(type) ? CandleType.CandleSolid : type

const bar = (timestamp: number, open: number, close: number, volume: number): KLineData =>
  ({ timestamp, open, close, high: Math.max(open, close), low: Math.min(open, close), volume })

export const heikinAshiBar = (s: KLineData, prev?: KLineData): KLineData => {
  const close = (s.open + s.high + s.low + s.close) / 4
  const open = prev ? (prev.open + prev.close) / 2 : (s.open + s.close) / 2
  return { ...s, open, close, high: Math.max(s.high, open, close), low: Math.min(s.low, open, close) }
}

export const heikinAshi = (data: KLineData[], prev?: KLineData): KLineData[] =>
  data.map(s => (prev = heikinAshiBar(s, prev)))

export const renkoBoxSize = (data: KLineData[], period = 14): number => {
  const atr = atrSeries(data, Math.min(period, Math.max(1, data.length))), v = atr[atr.length - 1]
  return v !== undefined && v > 0 ? v : Math.max(Math.abs(data[data.length - 1]?.close ?? 1) * 0.001, 1e-8)
}

export const renko = (data: KLineData[], boxSize: number): KLineData[] => {
  const res: KLineData[] = []
  if (!data.length || !(boxSize > 0)) return res
  let top = data[0].close, bottom = top, volume = 0
  for (let i = 1; i < data.length; i++) {
    const { close, timestamp } = data[i]
    volume += data[i].volume ?? 0
    let offset = 0
    while (close >= top + boxSize) { res.push(bar(timestamp + offset++, top, top + boxSize, volume)); volume = 0; bottom = top; top += boxSize }
    while (close <= bottom - boxSize) { res.push(bar(timestamp + offset++, bottom, bottom - boxSize, volume)); volume = 0; top = bottom; bottom -= boxSize }
  }
  return res
}

export const lineBreak = (data: KLineData[], lineCount = 3): KLineData[] => {
  const res: KLineData[] = []
  let volume = 0
  for (const s of data) {
    volume += s.volume ?? 0
    const last = res[res.length - 1]
    if (!last) { if (s.close !== s.open) { res.push(bar(s.timestamp, s.open, s.close, volume)); volume = 0 } continue }
    const recent = res.slice(-lineCount), rising = last.close > last.open
    const up = s.close > (rising ? last.high : Math.max(...recent.map(l => l.high)))
    const down = s.close < (rising ? Math.min(...recent.map(l => l.low)) : last.low)
    if (up || down) { res.push(bar(s.timestamp, up ? last.high : last.low, s.close, volume)); volume = 0 }
  }
  return res
}

export const divergenceIndex = (current: KLineData[], next: KLineData[]): number | null => {
  let i = 0
  while (i < current.length && i < next.length && current[i].timestamp === next[i].timestamp && current[i].close === next[i].close) i++
  return i === current.length && i === next.length ? null : i === next.length ? Math.max(0, i - 1) : i
}

export const transformBars = (type: ChartType, data: KLineData[], boxSize: number): KLineData[] =>
  type === 'heikin_ashi' ? heikinAshi(data) : type === 'renko' ? renko(data, boxSize) : type === 'line_break' ? lineBreak(data) : data
