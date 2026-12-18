import type { Overlay } from 'klinecharts'

const RETRACEMENT = [1, 0.786, 0.618, 0.5, 0.382, 0.236, 0]
export const FIB_LEVEL_DEFAULTS: Record<string, number[]> = {
  fibonacciLine: RETRACEMENT,
  fibonacciSegment: RETRACEMENT,
  fibonacciExtension: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1],
  fibonacciSpeedResistanceFan: [1, 0.75, 0.618, 0.5, 0.382, 0.25, 0],
  fibonacciCircle: [0.236, 0.382, 0.5, 0.618, 0.786, 1],
  fibonacciChannel: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618],
  trendBasedFibTime: [0, 0.382, 0.618, 1, 1.382, 1.618, 2, 2.618, 3.618, 4.236],
  fibSpeedResistanceArcs: [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618],
  fibWedge: [0.236, 0.382, 0.5, 0.618, 0.786, 1]
}
export const FIB_LEVEL_COLORS: Record<string, string> = {
  0: '#787B86', 0.236: '#F23645', 0.382: '#83B07F', 0.5: '#61A257', 0.618: '#3F8D82',
  0.786: '#5880AD', 1: '#787B86', 1.618: '#4891E7', 2.618: '#F23645', 3.618: '#862FA0', 4.236: '#C2345D'
}
export interface LevelStyle { color?: string; visible?: boolean }

const isLevelList = (v: unknown): v is number[] =>
  Array.isArray(v) && v.length > 0 && v.length <= 24 && v.every(l => typeof l === 'number' && Number.isFinite(l) && l >= -10 && l <= 10)
const isValidHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)

export const fibLevels = (o: Pick<Overlay, 'name' | 'extendData'> | undefined, name: string): number[] =>
  isLevelList(o?.extendData?.levels) ? o!.extendData.levels : FIB_LEVEL_DEFAULTS[name]
export const defaultLevelColor = (level: number): string => FIB_LEVEL_COLORS[String(level)] ?? '#787B86'
export const formatFibLevels = (levels: number[]): string => levels.join(', ')
export const parseFibLevels = (text: string): number[] | null => {
  const parts = text.split(/[\s,;]+/).filter(Boolean)
  if (!parts.length || !parts.every(p => /^-?(\d+\.?\d*|\.\d+)$/.test(p))) return null
  const levels = [...new Set(parts.map(Number))]
  return isLevelList(levels) ? levels : null
}

export const sanitizeLevelStyles = (value: unknown): Record<string, LevelStyle> | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const out: Record<string, LevelStyle> = {}
  for (const [k, s] of Object.entries(value as Record<string, unknown>)) {
    if (typeof s !== 'object' || s === null) continue
    const clean: LevelStyle = {}
    if (isValidHex((s as LevelStyle).color)) clean.color = (s as LevelStyle).color
    if (typeof (s as LevelStyle).visible === 'boolean') clean.visible = (s as LevelStyle).visible
    if (Object.keys(clean).length) out[k] = clean
  }
  return Object.keys(out).length ? out : undefined
}

export const levelStylesOf = (o: Pick<Overlay, 'extendData'> | undefined | null): Record<string, LevelStyle> =>
  sanitizeLevelStyles(o?.extendData?.levelStyles) ?? {}
export const levelColor = (styles: Record<string, LevelStyle>, l: number): string => styles[String(l)]?.color ?? defaultLevelColor(l)
export const isLevelVisible = (styles: Record<string, LevelStyle>, l: number): boolean => styles[String(l)]?.visible !== false
export const showLevelLabels = (o: Pick<Overlay, 'extendData'> | undefined | null): boolean => o?.extendData?.showLabels !== false
export const showBandsOf = (o: Pick<Overlay, 'extendData'> | undefined | null): boolean => o?.extendData?.showBands !== false
export const bandPairs = (levels: number[]): Array<[number, number]> => {
  const s = [...levels].sort((a, b) => b - a)
  return s.slice(0, -1).map((v, i) => [v, s[i + 1]])
}
export const withAlpha = (hex: string, a: number): string =>
  `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')}, ${a})`
