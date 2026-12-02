import { Coordinate, OverlayFigure, Point, utils } from 'klinecharts'

export const FONT_FAMILY = 'Helvetica Neue'
export interface LabelStyle { color: string; background: string; border?: string; size?: number; weight?: string | number; family?: string; padding?: number; radius?: number }
export interface Box { x: number; y: number; width: number; height: number }

let measureCtx: CanvasRenderingContext2D | null | undefined

export function measureText (text: string, size: number, weight: string | number = 'normal', family = FONT_FAMILY): number {
  if (measureCtx === undefined) measureCtx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!measureCtx) return text.length * size * 0.6
  measureCtx.font = `${weight} ${size}px ${family}`
  return measureCtx.measureText(text).width
}

export function createLabel (
  lines: string[], anchor: Coordinate, align: 'left' | 'center' | 'right',
  baseline: 'top' | 'middle' | 'bottom', style: LabelStyle, ignoreEvent = true
): { figures: OverlayFigure[]; box: Box } {
  const size = style.size ?? 12, weight = style.weight ?? 'normal', family = style.family ?? FONT_FAMILY
  const pad = style.padding ?? 6, lh = Math.round(size * 1.35)
  const tw = lines.reduce((m, l) => Math.max(m, measureText(l, size, weight, family)), 0)
  const width = Math.ceil(tw) + pad * 2, height = lines.length * lh + pad * 2
  const x = align === 'left' ? anchor.x : align === 'right' ? anchor.x - width : anchor.x - width / 2
  const y = baseline === 'top' ? anchor.y : baseline === 'bottom' ? anchor.y - height : anchor.y - height / 2
  const box = { x, y, width, height }, textY = y + pad + (lh - size) / 2
  return {
    box,
    figures: [
      {
        type: 'rect', ignoreEvent, attrs: box,
        styles: { style: style.border !== undefined ? 'stroke_fill' : 'fill', color: style.background, borderColor: style.border ?? style.background, borderSize: 1, borderRadius: style.radius ?? 3 }
      },
      {
        type: 'text', ignoreEvent: true,
        attrs: lines.map((text, i) => ({ x: x + pad, y: textY + i * lh, text, align: 'left', baseline: 'top' })),
        styles: { color: style.color, size, weight, family }
      }
    ]
  }
}

export function arrowHead (from: Coordinate, tip: Coordinate, size = 7): Coordinate[] {
  const a = Math.atan2(tip.y - from.y, tip.x - from.x), sp = Math.PI / 7
  return [{ x: tip.x - size * Math.cos(a - sp), y: tip.y - size * Math.sin(a - sp) }, tip, { x: tip.x - size * Math.cos(a + sp), y: tip.y - size * Math.sin(a + sp) }]
}

export function formatDuration (ms: number): string {
  if (Math.abs(ms) < 60000) return `${Math.round(Math.abs(ms) / 1000)}s`
  const m = Math.round(Math.abs(ms) / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), min = m % 60
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`
  return h > 0 ? (min > 0 ? `${h}h ${min}m` : `${h}h`) : `${min}m`
}

export const formatSigned = (v: number, prec: number): string => `${v < 0 ? '-' : '+'}${utils.formatPrecision(Math.abs(v), prec)}`
export const formatPercent = (ch: number, base: number): string => base === 0 ? '—' : `${formatSigned(ch / base * 100, 2)}%`
export const barsBetween = (x1: number, x2: number, barSpace: number): number => barSpace > 0 ? Math.round((x2 - x1) / barSpace) : 0
export const valueAt = (pts: Array<Partial<Point>>, i: number, y: number, yAxis: { convertFromPixel: (y: number) => number } | null): number =>
  typeof pts[i]?.value === 'number' ? pts[i].value! : (yAxis?.convertFromPixel(y) ?? 0)
