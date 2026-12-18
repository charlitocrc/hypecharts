import type { StoredDrawing, StoredPoint } from '../../persist'
import i18n from '../../i18n'
import { TEXT_TOOLS } from '../../extension/annotation'
import { FREEHAND_TOOLS } from '../../extension/brush'
import { DATA_DRAWING_TOOLS } from '../../extension/derived'
import { FIB_LEVEL_DEFAULTS, sanitizeLevelStyles } from '../../extension/fibLevels'
import { POSITION_TOOLS } from '../../extension/position'

export interface DrawingItem extends StoredDrawing { id: string }
export type LineStyle = 'solid' | 'dashed' | 'dotted'
export interface DrawingStyleDraft {
  lineColor?: string; lineWidth?: number; lineStyle?: LineStyle; lineOpacity?: number
  fillColor?: string; fillOpacity?: number; textColor?: string; textSize?: number; textBold?: boolean; textBackground?: string
}
export interface PointDraft { value?: string; time?: string; dataIndex?: number }

export const drawingLabel = (name: string, locale: string): string =>
  i18n(name.replace(/[A-Z]/g, l => `_${l.toLowerCase()}`), locale)

const UNSTYLED = new Set([...POSITION_TOOLS, ...DATA_DRAWING_TOOLS, ...FREEHAND_TOOLS, 'priceRange', 'dateRange', 'datePriceRange', 'measure', 'forecast', 'ghostFeed'])
const FILL_TOOLS = new Set([
  'rect', 'rotatedRect', 'arc', 'circle', 'triangle', 'parallelogram', 'ellipse', 'projection', 'arrowMarker',
  'gannBox', 'gannSquareFixed', 'gannSquare', 'gannFan', 'pitchfan',
  'fibonacciChannel', 'xabcd', 'cypherPattern',
  'pitchfork', 'schiffPitchfork', 'modifiedSchiffPitchfork', 'insidePitchfork',
  'parallelChannel', 'flatTopBottom', 'disjointChannel'
])

export const drawingStyleSections = (name: string) => {
  if (UNSTYLED.has(name)) return { line: false, fill: false, text: false, levels: false, bands: false }
  const levels = name in FIB_LEVEL_DEFAULTS
  return { line: name !== 'text' && !levels, fill: FILL_TOOLS.has(name), text: TEXT_TOOLS.has(name), levels, bands: name === 'fibonacciLine' || name === 'fibonacciSegment' }
}

const hexToRgba = (hex: string, op: number) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')}, ${Math.round(op) / 100})`
const rgbaToFill = (c: unknown): Pick<DrawingStyleDraft, 'fillColor' | 'fillOpacity'> => {
  const m = typeof c === 'string' ? c.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/) : null
  return m ? { fillColor: `#${m.slice(1, 4).map(n => Number(n).toString(16).padStart(2, '0')).join('')}`, fillOpacity: Math.round(Number(m[4]) * 100) } : {}
}

export const toUserStyles = (d: DrawingStyleDraft): Record<string, any> | undefined => {
  const user: Record<string, any> = {}, line: Record<string, unknown> = {}, border: Record<string, unknown> = {}
  const op = d.lineOpacity !== undefined && d.lineOpacity < 100 ? Math.max(0, d.lineOpacity) / 100 : 1
  const col = (h: string) => op < 1 ? hexToRgba(h, Math.round(op * 100)) : h
  if (d.lineColor) { line.color = col(d.lineColor); border.borderColor = line.color }
  if (d.lineWidth) { line.size = d.lineWidth; border.borderSize = d.lineWidth }
  if (d.lineStyle) {
    line.style = border.borderStyle = d.lineStyle === 'solid' ? 'solid' : 'dashed'
    line.dashedValue = border.borderDashedValue = d.lineStyle === 'dotted' ? [1, 3] : [4, 4]
  }
  if (d.fillColor) border.color = hexToRgba(d.fillColor, d.fillOpacity ?? 20)
  if (Object.keys(line).length) { user.line = line; user.arc = { ...line } }
  if (Object.keys(border).length) for (const k of ['polygon', 'rect', 'circle']) user[k] = { ...border }
  const text: Record<string, unknown> = {}
  if (d.textColor) text.color = d.textColor
  if (d.textSize) text.size = d.textSize
  if (d.textBold) text.weight = 'bold'
  if (Object.keys(text).length) user.text = text
  if (d.textBackground) user.rect = { color: d.textBackground }
  return Object.keys(user).length ? user : undefined
}

export const fromUserStyles = (u: any): DrawingStyleDraft => {
  const d: DrawingStyleDraft = { ...rgbaToFill(u?.polygon?.color) }
  if (typeof u?.line?.color === 'string') {
    const f = rgbaToFill(u.line.color)
    if (f.fillColor) { d.lineColor = f.fillColor; d.lineOpacity = f.fillOpacity } else d.lineColor = u.line.color
  }
  if (typeof u?.line?.size === 'number') d.lineWidth = u.line.size
  if (u?.line?.style !== undefined) d.lineStyle = u.line.style === 'solid' ? 'solid' : u.line.dashedValue?.[0] === 1 ? 'dotted' : 'dashed'
  if (typeof u?.text?.color === 'string') d.textColor = u.text.color
  if (typeof u?.text?.size === 'number') d.textSize = u.text.size
  if (u?.text?.weight === 'bold') d.textBold = true
  if (typeof u?.rect?.color === 'string' && /^#[0-9a-f]{6}$/i.test(u.rect.color)) d.textBackground = u.rect.color
  return d
}

const DRAFT_KEYS = ['lineColor', 'lineWidth', 'lineStyle', 'lineOpacity', 'fillColor', 'fillOpacity', 'textColor', 'textSize', 'textBold', 'textBackground'] as const

export const presetToOverlayParts = (draft: Record<string, unknown>, tool: string): { styles?: any; extendData?: any } => {
  const sd: DrawingStyleDraft = {}
  for (const k of DRAFT_KEYS) if (draft[k] !== undefined && draft[k] !== '') (sd as any)[k] = draft[k]
  const sec = drawingStyleSections(tool)
  const styles = sec.levels ? withLevelAwareStyles(undefined, sd, true) : toUserStyles(sd)
  const ext: Record<string, unknown> = {}
  if (sec.levels) {
    const clean = sanitizeLevelStyles(draft.levelStyles)
    if (clean) ext.levelStyles = clean
    if (draft.showLabels === false) ext.showLabels = false
  }
  if (sec.bands && draft.showBands === false) ext.showBands = false
  return { styles: styles ?? undefined, extendData: Object.keys(ext).length ? ext : undefined }
}

export const withUserStyles = (styles: any, draft: DrawingStyleDraft): any => {
  const { user, ...rest } = styles ?? {}, next = toUserStyles(draft)
  return next ? { ...rest, user: next } : (Object.keys(rest).length ? rest : null)
}

export const withLevelAwareStyles = (styles: any, draft: DrawingStyleDraft, levels: boolean): any => {
  if (!levels) return withUserStyles(styles, draft)
  const { lineColor: _1, lineWidth: _2, lineStyle: _3, lineOpacity: _4, textColor: _5, textSize: _6, textBold: _7, ...rest } = draft
  return withUserStyles(styles, rest)
}

export const pointDrafts = (pts: StoredPoint[]): PointDraft[] => pts.map(p => ({
  value: p.value === undefined ? undefined : String(p.value),
  time: p.timestamp === undefined ? undefined : new Date(p.timestamp).toISOString().slice(0, 19),
  dataIndex: p.timestamp === undefined ? p.dataIndex : undefined
}))

export const parsePoints = (drafts: PointDraft[]): StoredPoint[] | null => {
  const pts: StoredPoint[] = []
  for (const d of drafts) {
    const p: StoredPoint = {}
    if (d.value !== undefined) { if (!d.value.trim() || !Number.isFinite(Number(d.value))) return null; p.value = Number(d.value) }
    if (d.time !== undefined) { const ts = Date.parse(`${d.time}Z`); if (!d.time || !Number.isFinite(ts)) return null; p.timestamp = ts }
    else if (d.dataIndex !== undefined) p.dataIndex = d.dataIndex
    pts.push(p)
  }
  return pts
}
