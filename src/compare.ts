import type { KLineData } from 'klinecharts'

export type CompareMode = 'pinned' | 'independent' | 'raw'
export const COMPARE_COLORS = ['#f0a020', '#9b59b6', '#e91e63', '#00bcd4', '#8bc34a', '#ff7043']

export function alignSeries (timestamps: number[], bars: KLineData[]): number[] {
  let cursor = 0, last = Number.NaN
  return timestamps.map(ts => {
    while (cursor < bars.length && bars[cursor].timestamp <= ts) last = bars[cursor++].close
    return last
  })
}

export function fillLeadingGaps (values: number[]): number[] {
  const first = values.find(Number.isFinite)
  if (first === undefined) return values
  const out = values.slice()
  for (let i = 0; i < out.length && !Number.isFinite(out[i]); i++) out[i] = first
  return out
}

export function normalizeCompareValues (values: number[], anchorClose: number, mode: CompareMode = 'pinned'): number[] | null {
  if (!values.length) return []
  if (mode === 'raw' || mode === 'independent') return values.slice()
  const first = values[0]
  if (!Number.isFinite(first) || !Number.isFinite(anchorClose) || first === 0) return null
  const factor = anchorClose / first
  return values.map(v => Number.isFinite(v) ? v * factor : Number.NaN)
}

export const nextCompareColor = (taken: string[]): string =>
  COMPARE_COLORS.find(c => !taken.includes(c)) ?? COMPARE_COLORS[taken.length % COMPARE_COLORS.length]
