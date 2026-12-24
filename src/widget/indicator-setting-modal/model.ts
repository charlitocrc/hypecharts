import type { IndicatorParamConfig } from './data'
import type { PlotStyle } from '../../persist'

export interface PlotDraft {
  key: string; title: string; line: boolean; bar: boolean
  color: string; upColor: string; downColor: string
  size: number; style: 'solid' | 'dashed'; opacity: number; visible: boolean
}
export type IndicatorParamError = 'required' | 'number' | 'precision' | 'min' | 'max' | 'sequence'
export interface IndicatorParamValidation { errors: Array<IndicatorParamError | undefined>; isValid: boolean; values: number[] }

export const toHexColor = (color: unknown, fallback = '#888888'): string => {
  if (typeof color !== 'string') return fallback
  const v = color.trim().toLowerCase()
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(v)) return v.slice(0, 7)
  if (/^#[0-9a-f]{3,4}$/.test(v)) return `#${[...v.slice(1, 4)].map(c => c + c).join('')}`
  const rgb = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  return rgb ? `#${rgb.slice(1, 4).map(n => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}` : fallback
}

const GROUPS: Record<string, string> = { line: 'lines', bar: 'bars', circle: 'circles' }

export const GUIDE_LEVEL_DEFAULTS: Record<string, number[]> = {
  RSI: [20, 80],
  KDJ: [20, 80],
  WR: [-20, -80],
  RCI: [80, 0, -80],
  WOODIES_CCI: [100, 0, -100],
  MAJORITY_RULE: [50],
  TECH_RATINGS: [0.5, 0, -0.5]
}

export const parseGuideLevels = (raw: string): number[] | null => {
  const parts = raw.split(/[\s,;]+/).filter(Boolean)
  if (!parts.length || parts.length > 12 || !parts.every(p => /^-?(\d+\.?\d*|\.\d+)$/.test(p))) return null
  return [...new Set(parts.map(Number))]
}

export const plotDefaults = (indicator: any, defaultStyles: any, dataList: unknown[]): PlotDraft[] => {
  const counts: Record<string, number> = {}, last = dataList.length - 1, res = indicator?.result ?? []
  const data = { prev: { kLineData: dataList[last - 1], indicatorData: res[last - 1] }, current: { kLineData: dataList[last], indicatorData: res[last] }, next: { kLineData: undefined, indicatorData: undefined } }
  const barBase = defaultStyles?.bars?.[0] ?? {}
  const basePlots = (indicator?.figures ?? []).flatMap((fig: any): PlotDraft[] => {
    const group = GROUPS[fig.type]
    if (!group || typeof fig.key !== 'string') return []
    const list = defaultStyles?.[group] ?? []
    const base = list[(counts[group] = (counts[group] ?? -1) + 1) % Math.max(1, list.length)] ?? {}
    let own: any = {}
    try { own = fig.styles?.(data, indicator, defaultStyles) ?? {} } catch {}
    const line = fig.type === 'line', bar = fig.type === 'bar'
    return [{
      key: fig.key, title: String(fig.title ?? fig.key).replace(/:\s*$/, ''), line, bar,
      color: bar ? '' : toHexColor(own.color ?? (line ? base.color : base.noChangeColor)),
      upColor: bar ? toHexColor(barBase.upColor, '#089981') : '',
      downColor: bar ? toHexColor(barBase.downColor, '#f23645') : '',
      size: typeof base.size === 'number' ? base.size : 1,
      style: line && (own.style ?? base.style) === 'dashed' ? 'dashed' : 'solid',
      opacity: 100, visible: true
    }]
  })
  if (String(indicator?.name ?? '').split('~')[0] === 'ICHIMOKU') {
    basePlots.push({
      key: 'cloud', title: 'Cloud', line: false, bar: true,
      color: '', upColor: '#26a69a', downColor: '#ef5350',
      size: 1, style: 'solid', opacity: 14, visible: true
    })
  }
  return basePlots
}

export const applyPlotStyles = (defaults: PlotDraft[], overrides?: Record<string, PlotStyle>): PlotDraft[] =>
  defaults.map(p => ({ ...p, ...overrides?.[p.key] }))

export const diffPlotStyles = (defaults: PlotDraft[], drafts: PlotDraft[]): Record<string, PlotStyle> | undefined => {
  const out: Record<string, PlotStyle> = {}
  for (const d of drafts) {
    const b = defaults.find(p => p.key === d.key)
    if (!b) continue
    const pl: PlotStyle = {}
    if (d.bar) {
      if (d.color && d.color !== b.color) pl.color = d.color
      if (d.upColor && d.upColor !== b.upColor) pl.upColor = d.upColor
      if (d.downColor && d.downColor !== b.downColor) pl.downColor = d.downColor
    } else if (d.color !== b.color) pl.color = d.color
    if (d.line && d.size !== b.size) pl.size = d.size
    if (d.line && d.style !== b.style) pl.style = d.style
    if (d.opacity !== b.opacity) pl.opacity = d.opacity
    if (d.visible !== b.visible) pl.visible = d.visible
    if (Object.keys(pl).length) out[d.key] = pl
  }
  return Object.keys(out).length ? out : undefined
}

const toDraft = (v: unknown): string => typeof v === 'number' && Number.isFinite(v) ? String(v) : ''
export const createParamDrafts = (cfg: IndicatorParamConfig[], params: unknown[]): string[] =>
  cfg.map((c, i) => toDraft(params[i]) || (c.optional ? '' : toDraft(c.default)))
export const createDefaultParamDrafts = (cfg: IndicatorParamConfig[]): string[] => cfg.map(c => toDraft(c.default))

export const validateParamDrafts = (cfg: IndicatorParamConfig[], drafts: string[]): IndicatorParamValidation => {
  const errors: Array<IndicatorParamError | undefined> = [], values: number[] = []
  cfg.forEach((c, i) => {
    const raw = (drafts[i] ?? '').trim()
    if (!raw) {
      errors[i] = c.optional ? (drafts.slice(i + 1).some(v => v.trim() !== '') ? 'sequence' : undefined) : 'required'
      return
    }
    if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(raw)) { errors[i] = 'number'; return }
    const v = Number(raw)
    if (!Number.isFinite(v)) errors[i] = 'number'
    else if ((raw.toLowerCase().split('e')[0].split('.')[1]?.length ?? 0) > c.precision) errors[i] = 'precision'
    else if (v < c.min) errors[i] = 'min'
    else if (c.max !== undefined && v > c.max) errors[i] = 'max'
    else values.push(v)
  })
  return { errors, isValid: errors.every(e => e === undefined), values }
}

export const stepParamDraft = (raw: string, c: IndicatorParamConfig, dir: -1 | 1): string => {
  const v = Number(raw)
  if (!raw.trim() || !Number.isFinite(v)) return String(c.default ?? c.min)
  const next = Math.min(c.max ?? Number.MAX_SAFE_INTEGER, Math.max(c.min, v + dir * 10 ** -c.precision))
  return String(Number(next.toFixed(c.precision)))
}
