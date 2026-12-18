import type { Coordinate, OverlayTemplate } from 'klinecharts'

const anchored = { needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true }
const FILL_STYLE = { polygon: { color: 'rgba(41, 98, 255, 0.14)' } }

export function arrowMarkerPolygon (a: Coordinate, b: Coordinate): Coordinate[] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  if (len < 2) return [a, b]
  const ux = dx / len
  const uy = dy / len
  const nx = -uy
  const ny = ux
  const headLen = Math.min(20, Math.max(10, len * 0.28))
  const shaftW = 3
  const headW = 9
  const baseX = b.x - ux * headLen
  const baseY = b.y - uy * headLen
  return [
    { x: a.x + nx * shaftW, y: a.y + ny * shaftW },
    { x: baseX + nx * shaftW, y: baseY + ny * shaftW },
    { x: baseX + nx * headW, y: baseY + ny * headW },
    b,
    { x: baseX - nx * headW, y: baseY - ny * headW },
    { x: baseX - nx * shaftW, y: baseY - ny * shaftW },
    { x: a.x - nx * shaftW, y: a.y - ny * shaftW }
  ]
}

export const arrowMarker: OverlayTemplate = {
  ...anchored,
  name: 'arrowMarker',
  totalStep: 3,
  styles: { polygon: { color: 'rgba(41, 98, 255, 0.85)' } },
  createPointFigures: ({ coordinates: c }) => c.length < 2 ? [] : [
    { type: 'polygon', attrs: { coordinates: arrowMarkerPolygon(c[0], c[1]) }, styles: { style: 'stroke_fill' } }
  ]
}

const arrowMarkCoords = (p: Coordinate, up: boolean): Coordinate[] => {
  const s = up ? 1 : -1
  return [
    { x: p.x, y: p.y },
    { x: p.x + 8, y: p.y + 9 * s },
    { x: p.x + 3.5, y: p.y + 9 * s },
    { x: p.x + 3.5, y: p.y + 18 * s },
    { x: p.x - 3.5, y: p.y + 18 * s },
    { x: p.x - 3.5, y: p.y + 9 * s },
    { x: p.x - 8, y: p.y + 9 * s }
  ]
}

export const arrowMarkUp: OverlayTemplate = {
  ...anchored,
  name: 'arrowMarkUp',
  totalStep: 2,
  createPointFigures: ({ coordinates: c }) => !c.length ? [] : [
    { type: 'polygon', attrs: { coordinates: arrowMarkCoords(c[0], true) }, styles: { style: 'fill', color: '#089981' } }
  ]
}

export const arrowMarkDown: OverlayTemplate = {
  ...anchored,
  name: 'arrowMarkDown',
  totalStep: 2,
  createPointFigures: ({ coordinates: c }) => !c.length ? [] : [
    { type: 'polygon', attrs: { coordinates: arrowMarkCoords(c[0], false) }, styles: { style: 'fill', color: '#f23645' } }
  ]
}

export function rotatedRectCorners (a: Coordinate, b: Coordinate, c: Coordinate): Coordinate[] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  if (len === 0) return [a, b, c, a]
  const nx = -dy / len
  const ny = dx / len
  const proj = (c.x - a.x) * nx + (c.y - a.y) * ny
  const ox = nx * proj
  const oy = ny * proj
  return [a, b, { x: b.x + ox, y: b.y + oy }, { x: a.x + ox, y: a.y + oy }]
}

export const rotatedRect: OverlayTemplate = {
  ...anchored,
  name: 'rotatedRect',
  totalStep: 4,
  styles: FILL_STYLE,
  createPointFigures: ({ coordinates: c }) => {
    if (c.length < 2) return []
    if (c.length === 2) return [{ type: 'line', attrs: { coordinates: c } }]
    return [{ type: 'polygon', attrs: { coordinates: rotatedRectCorners(c[0], c[1], c[2]) }, styles: { style: 'stroke_fill' } }]
  }
}

export function quadBezierPoints (p0: Coordinate, p1: Coordinate, p2: Coordinate, steps = 32): Coordinate[] {
  const pts: Coordinate[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const mt = 1 - t
    pts.push({
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y
    })
  }
  return pts
}

export function cubicBezierPoints (p0: Coordinate, p1: Coordinate, p2: Coordinate, p3: Coordinate, steps = 36): Coordinate[] {
  const pts: Coordinate[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const mt = 1 - t
    pts.push({
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y
    })
  }
  return pts
}

// Compute quadratic control point so the curve passes through midpoint M at t = 0.5
const controlThrough = (a: Coordinate, b: Coordinate, m: Coordinate): Coordinate => ({
  x: 2 * m.x - 0.5 * (a.x + b.x),
  y: 2 * m.y - 0.5 * (a.y + b.y)
})

export const arc: OverlayTemplate = {
  ...anchored,
  name: 'arc',
  totalStep: 4,
  styles: FILL_STYLE,
  createPointFigures: ({ coordinates: c }) => {
    if (c.length < 2) return []
    if (c.length === 2) return [{ type: 'line', attrs: { coordinates: c } }]
    const pts = quadBezierPoints(c[0], controlThrough(c[0], c[1], c[2]), c[1])
    return [
      { type: 'polygon', ignoreEvent: true, attrs: { coordinates: pts }, styles: { style: 'fill' } },
      { type: 'line', attrs: { coordinates: pts } }
    ]
  }
}

export const curve: OverlayTemplate = {
  ...anchored,
  name: 'curve',
  totalStep: 4,
  createPointFigures: ({ coordinates: c }) => {
    if (c.length < 2) return []
    if (c.length === 2) return [{ type: 'line', attrs: { coordinates: c } }]
    return [{ type: 'line', attrs: { coordinates: quadBezierPoints(c[0], controlThrough(c[0], c[1], c[2]), c[1]) } }]
  }
}

export const doubleCurve: OverlayTemplate = {
  ...anchored,
  name: 'doubleCurve',
  totalStep: 5,
  createPointFigures: ({ coordinates: c }) => {
    if (c.length < 2) return []
    if (c.length === 2) return [{ type: 'line', attrs: { coordinates: c } }]
    if (c.length === 3) return [{ type: 'line', attrs: { coordinates: quadBezierPoints(c[0], controlThrough(c[0], c[1], c[2]), c[1]) } }]
    return [{ type: 'line', attrs: { coordinates: cubicBezierPoints(c[0], c[2], c[3], c[1]) } }]
  }
}

export default [arrowMarker, arrowMarkUp, arrowMarkDown, rotatedRect, arc, curve, doubleCurve]
