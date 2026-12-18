import type { Coordinate, OverlayFigure, OverlayTemplate, RectAttrs } from 'klinecharts'
import { arrowHead, createLabel, FONT_FAMILY, formatSigned, valueAt } from './label'
import { measure } from './measure'
import { getDistance } from './utils'

const anchored = { needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true }
const UP = { line: '#089981', fill: 'rgba(8, 153, 129, 0.16)', label: 'rgba(8, 153, 129, 0.92)' }
const DOWN = { line: '#f23645', fill: 'rgba(242, 54, 69, 0.16)', label: 'rgba(242, 54, 69, 0.92)' }
const FONT = { size: 11, family: FONT_FAMILY, padding: 5, color: '#ffffff' }

export const forecast: OverlayTemplate = {
  ...anchored,
  name: 'forecast',
  totalStep: 3,
  createPointFigures: ({ overlay, coordinates, barSpace, yAxis, precision }) => {
    if (coordinates.length < 2) return []
    const [a, b] = coordinates
    const fromVal = valueAt(overlay.points, 0, a.y, yAxis)
    const toVal = valueAt(overlay.points, 1, b.y, yAxis)
    const m = measure(a, b, fromVal, toVal, overlay.points[0]?.timestamp, overlay.points[1]?.timestamp, barSpace.bar)
    const palette = m.up ? UP : DOWN
    const left = Math.min(a.x, b.x)
    const top = Math.min(a.y, b.y)
    const width = Math.abs(b.x - a.x)
    const height = Math.abs(b.y - a.y)
    const info = `${formatSigned(m.change, precision.price)} (${m.percent}) · ${m.bars} bars${m.duration ? `, ${m.duration}` : ''}`
    return [
      { type: 'rect', ignoreEvent: true, attrs: { x: left, y: top, width, height }, styles: { style: 'fill', color: palette.fill } },
      {
        type: 'line',
        ignoreEvent: true,
        attrs: [
          { coordinates: [{ x: a.x, y: a.y }, { x: b.x, y: a.y }] },
          { coordinates: [{ x: a.x, y: b.y }, { x: b.x, y: b.y }] }
        ],
        styles: { color: palette.line, style: 'dashed' }
      },
      { type: 'line', attrs: [{ coordinates: [a, b] }, { coordinates: arrowHead(a, b) }], styles: { color: palette.line } },
      ...createLabel([info], { x: (a.x + b.x) / 2, y: b.y + (b.y <= a.y ? -8 : 8) }, 'center', b.y <= a.y ? 'bottom' : 'top', { ...FONT, background: palette.label }).figures
    ]
  }
}

export interface GhostCandle { x: number; open: number; high: number; low: number; close: number }

export function buildGhostCandles (a: Coordinate, b: Coordinate, barWidth: number): GhostCandle[] {
  const spanX = b.x - a.x
  const step = Math.max(4, barWidth)
  const count = Math.max(2, Math.min(80, Math.round(Math.abs(spanX) / step)))
  const dir = spanX >= 0 ? 1 : -1
  const dx = Math.abs(spanX) / count
  const rangeY = Math.max(12, Math.abs(b.y - a.y) * 0.25)
  const candles: GhostCandle[] = []
  let prevClose = a.y
  for (let i = 0; i < count; i++) {
    const t = (i + 1) / count
    const target = a.y + (b.y - a.y) * t
    // Deterministic wave jitter that dampens to 0 at the final candle
    const wave = Math.sin((i + 1) * 1.9) * 0.6 + Math.cos((i + 1) * 3.1) * 0.4
    const jitter = i === count - 1 ? 0 : wave * rangeY * 0.35
    const open = prevClose
    const close = i === count - 1 ? b.y : target + jitter
    const wick = Math.abs(Math.sin((i + 1) * 2.7)) * rangeY * 0.22 + 2
    const high = Math.min(open, close) - wick
    const low = Math.max(open, close) + wick
    candles.push({ x: a.x + dir * (i + 0.5) * dx, open, high, low, close })
    prevClose = close
  }
  return candles
}

export const ghostFeed: OverlayTemplate = {
  ...anchored,
  name: 'ghostFeed',
  totalStep: 3,
  createPointFigures: ({ coordinates, barSpace }) => {
    if (coordinates.length < 2) return []
    const [a, b] = coordinates
    const figs: OverlayFigure[] = [
      { type: 'line', attrs: { coordinates: [a, b] }, styles: { color: 'rgba(120, 123, 134, 0.55)', style: 'dashed' } }
    ]
    if (Math.abs(b.x - a.x) < 4) return figs
    const candles = buildGhostCandles(a, b, barSpace.bar)
    const hw = Math.max(1.5, Math.min(5, barSpace.bar * 0.32))
    const upW: Array<{ coordinates: Coordinate[] }> = []
    const dnW: Array<{ coordinates: Coordinate[] }> = []
    const upB: RectAttrs[] = []
    const dnB: RectAttrs[] = []
    for (const c of candles) {
      const up = c.close <= c.open // screen Y: lower Y is higher price
      ;(up ? upW : dnW).push({ coordinates: [{ x: c.x, y: c.high }, { x: c.x, y: c.low }] })
      ;(up ? upB : dnB).push({ x: c.x - hw, y: Math.min(c.open, c.close), width: hw * 2, height: Math.max(1, Math.abs(c.close - c.open)) })
    }
    if (upW.length) {
      figs.push(
        { type: 'line', ignoreEvent: true, attrs: upW, styles: { color: 'rgba(8, 153, 129, 0.7)' } },
        { type: 'rect', ignoreEvent: true, attrs: upB, styles: { style: 'stroke_fill', color: 'rgba(8, 153, 129, 0.45)', borderColor: '#089981' } }
      )
    }
    if (dnW.length) {
      figs.push(
        { type: 'line', ignoreEvent: true, attrs: dnW, styles: { color: 'rgba(242, 54, 69, 0.7)' } },
        { type: 'rect', ignoreEvent: true, attrs: dnB, styles: { style: 'stroke_fill', color: 'rgba(242, 54, 69, 0.45)', borderColor: '#f23645' } }
      )
    }
    return figs
  }
}

export function projectionSectorPoints (a: Coordinate, b: Coordinate, c: Coordinate, steps = 28): Coordinate[] {
  const r1 = getDistance(a, b)
  const r2 = getDistance(a, c)
  if (r1 === 0 && r2 === 0) return [a]
  const a1 = Math.atan2(b.y - a.y, b.x - a.x)
  let diff = Math.atan2(c.y - a.y, c.x - a.x) - a1
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  const pts: Coordinate[] = [a]
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const r = r1 + (r2 - r1) * t
    const ang = a1 + diff * t
    pts.push({ x: a.x + Math.cos(ang) * r, y: a.y + Math.sin(ang) * r })
  }
  return pts
}

export const projection: OverlayTemplate = {
  ...anchored,
  name: 'projection',
  totalStep: 4,
  styles: { polygon: { color: 'rgba(41, 98, 255, 0.14)' } },
  createPointFigures: ({ coordinates: c }) => {
    if (c.length < 2) return []
    const [a, b, p] = c
    if (!p) return [{ type: 'line', attrs: { coordinates: [a, b] } }]
    const poly = projectionSectorPoints(a, b, p)
    return [
      { type: 'polygon', attrs: { coordinates: poly }, styles: { style: 'stroke_fill' } }
    ]
  }
}

export default [forecast, ghostFeed, projection]
