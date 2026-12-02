import { OverlayTemplate, OverlayFigure, Coordinate, OverlayCreateFiguresCallbackParams } from 'klinecharts'
import { createLabel, arrowHead, formatDuration, formatSigned, formatPercent, barsBetween, valueAt, FONT_FAMILY } from './label'

const UP = { line: '#2962ff', fill: 'rgba(41, 98, 255, 0.15)', label: 'rgba(41, 98, 255, 0.9)' }
const DOWN = { line: '#f23645', fill: 'rgba(242, 54, 69, 0.15)', label: 'rgba(242, 54, 69, 0.9)' }
const FONT = { size: 12, family: FONT_FAMILY, padding: 6, color: '#ffffff' }
const base = { totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true }

export interface Measurement { change: number; percent: string; bars: number; duration: string | null; up: boolean }

export function measure (from: Coordinate, to: Coordinate, fVal: number, tVal: number, fTime: number | undefined, tTime: number | undefined, barSpace: number): Measurement {
  const change = tVal - fVal
  return {
    change, percent: formatPercent(change, fVal), bars: barsBetween(from.x, to.x, barSpace),
    duration: typeof fTime === 'number' && typeof tTime === 'number' ? formatDuration(tTime - fTime) : null, up: change >= 0
  }
}

const read = ({ overlay, coordinates, barSpace, yAxis }: OverlayCreateFiguresCallbackParams) => {
  if (coordinates.length < 2) return null
  const [from, to] = coordinates
  return { from, to, m: measure(from, to, valueAt(overlay.points, 0, from.y, yAxis), valueAt(overlay.points, 1, to.y, yAxis), overlay.points[0]?.timestamp, overlay.points[1]?.timestamp, barSpace.bar) }
}
const pText = (m: Measurement, prec: number) => `${formatSigned(m.change, prec)} (${m.percent})`
const tText = (m: Measurement) => m.duration === null ? `${m.bars} bars` : `${m.bars} bars, ${m.duration}`
const labelAt = (lines: string[], x: number, edgeY: number, otherY: number, bg: string) => {
  const below = edgeY >= otherY
  return createLabel(lines, { x, y: edgeY + (below ? 8 : -8) }, 'center', below ? 'top' : 'bottom', { ...FONT, background: bg }).figures
}
const box = (a: Coordinate, b: Coordinate, color: string): OverlayFigure => ({
  type: 'rect', attrs: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }, styles: { style: 'fill', color }
})
const arr = (a: Coordinate, b: Coordinate, color: string): OverlayFigure => ({
  type: 'line', attrs: [{ coordinates: [a, b] }, { coordinates: arrowHead(a, b) }], styles: { color }
})

export const priceRange: OverlayTemplate = {
  ...base, name: 'priceRange',
  createPointFigures: p => {
    const r = read(p)
    if (!r) return []
    const { from: a, to: b, m } = r, c = m.up ? UP : DOWN, mx = (a.x + b.x) / 2
    return [
      box(a, b, c.fill),
      { type: 'line', attrs: [{ coordinates: [a, { x: b.x, y: a.y }] }, { coordinates: [{ x: a.x, y: b.y }, b] }], styles: { color: c.line } },
      arr({ x: mx, y: a.y }, { x: mx, y: b.y }, c.line),
      ...labelAt([pText(m, p.precision.price)], mx, b.y, a.y, c.label)
    ]
  }
}

export const dateRange: OverlayTemplate = {
  ...base, name: 'dateRange',
  createPointFigures: p => {
    const r = read(p)
    if (!r) return []
    const { from: a, to: b, m } = r, my = (a.y + b.y) / 2
    return [
      box(a, b, UP.fill),
      { type: 'line', attrs: [{ coordinates: [a, { x: a.x, y: b.y }] }, { coordinates: [{ x: b.x, y: a.y }, b] }], styles: { color: UP.line } },
      arr({ x: a.x, y: my }, { x: b.x, y: my }, UP.line),
      ...labelAt([tText(m)], (a.x + b.x) / 2, Math.max(a.y, b.y), Math.min(a.y, b.y), UP.label)
    ]
  }
}

const datePriceFigs = (p: OverlayCreateFiguresCallbackParams): OverlayFigure[] => {
  const r = read(p)
  if (!r) return []
  const { from: a, to: b, m } = r, c = m.up ? UP : DOWN, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
  return [
    box(a, b, c.fill), arr({ x: mx, y: a.y }, { x: mx, y: b.y }, c.line), arr({ x: a.x, y: my }, { x: b.x, y: my }, c.line),
    ...labelAt([pText(m, p.precision.price), tText(m)], mx, b.y, a.y, c.label)
  ]
}

export const datePriceRange: OverlayTemplate = { ...base, name: 'datePriceRange', createPointFigures: datePriceFigs }
export const measureTool: OverlayTemplate = { ...base, name: 'measure', createPointFigures: datePriceFigs }

export const infoLine: OverlayTemplate = {
  ...base, name: 'infoLine',
  createPointFigures: p => {
    const r = read(p)
    if (!r) return []
    const { from: a, to: b, m } = r, ang = Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI, right = b.x >= a.x
    return [
      { type: 'line', attrs: { coordinates: [a, b] } },
      ...createLabel([pText(m, p.precision.price), tText(m), `${ang.toFixed(1)}°`], { x: b.x + (right ? 10 : -10), y: b.y }, right ? 'left' : 'right', 'middle', { ...FONT, background: UP.label }).figures
    ]
  }
}
