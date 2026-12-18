import type { Coordinate, LineAttrs, OverlayFigure, OverlayTemplate, TextAttrs } from 'klinecharts'
import { getDistance, getRayLine } from './utils'
import { fibLevels, isLevelVisible, levelColor, levelStylesOf, showLevelLabels, withAlpha } from './fibLevels'

const anchored = { needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true }
const FILL_STYLE = { polygon: { color: 'rgba(41, 98, 255, 0.10)' } }
const BLUE = '#2962ff'

const arcPolyline = (cx: number, cy: number, r: number, startRad: number, endRad: number, steps = 36): Coordinate[] => {
  if (r <= 0) return []
  const pts: Coordinate[] = []
  for (let i = 0; i <= steps; i++) {
    const a = startRad + (endRad - startRad) * (i / steps)
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r })
  }
  return pts
}

export function trendBasedFibTimeXs (aX: number, bX: number, cX: number, levels: number[]): Array<{ x: number; level: number }> {
  const dx = bX - aX
  if (dx === 0) return []
  return levels.map(level => ({ x: cX + dx * level, level }))
}

export const trendBasedFibTime: OverlayTemplate = {
  ...anchored,
  needDefaultYAxisFigure: false,
  name: 'trendBasedFibTime',
  totalStep: 4,
  createPointFigures: ({ coordinates: c, bounding, overlay }) => {
    if (c.length < 2) return []
    const figs: OverlayFigure[] = [{ type: 'line', ignoreEvent: true, attrs: { coordinates: c }, styles: { style: 'dashed' } }]
    if (c.length < 3) return figs
    const levels = fibLevels(overlay, 'trendBasedFibTime')
    const styles = levelStylesOf(overlay)
    const labels = showLevelLabels(overlay)
    for (const item of trendBasedFibTimeXs(c[0].x, c[1].x, c[2].x, levels)) {
      if (!isLevelVisible(styles, item.level)) continue
      const color = levelColor(styles, item.level)
      figs.push({
        type: 'line',
        attrs: { coordinates: [{ x: item.x, y: 0 }, { x: item.x, y: bounding.height }] },
        styles: { color }
      })
      if (labels) {
        figs.push({
          type: 'text',
          ignoreEvent: true,
          attrs: { x: item.x + 3, y: 4, text: String(item.level), baseline: 'top' },
          styles: { color }
        })
      }
    }
    return figs
  }
}

export const fibSpeedResistanceArcs: OverlayTemplate = {
  ...anchored,
  name: 'fibSpeedResistanceArcs',
  totalStep: 3,
  createPointFigures: ({ coordinates: c, overlay }) => {
    if (c.length < 2) return []
    const [a, b] = c
    const dist = getDistance(a, b)
    if (dist === 0) return []
    const ang = Math.atan2(a.y - b.y, a.x - b.x)
    const levels = fibLevels(overlay, 'fibSpeedResistanceArcs')
    const styles = levelStylesOf(overlay)
    const labels = showLevelLabels(overlay)
    const figs: OverlayFigure[] = [{ type: 'line', attrs: { coordinates: [a, b] }, styles: { style: 'dashed' } }]
    for (const lv of levels) {
      if (!isLevelVisible(styles, lv) || lv <= 0) continue
      const r = dist * lv
      const color = levelColor(styles, lv)
      figs.push({
        type: 'line',
        attrs: { coordinates: arcPolyline(b.x, b.y, r, ang - Math.PI / 2, ang + Math.PI / 2) },
        styles: { color }
      })
      if (labels) {
        figs.push({
          type: 'text',
          ignoreEvent: true,
          attrs: { x: b.x + Math.cos(ang) * r, y: b.y + Math.sin(ang) * r, text: lv.toFixed(3), baseline: 'bottom' },
          styles: { color }
        })
      }
    }
    return figs
  }
}

export const fibWedge: OverlayTemplate = {
  ...anchored,
  name: 'fibWedge',
  totalStep: 4,
  createPointFigures: ({ coordinates: c, overlay }) => {
    if (c.length < 2) return []
    const [a, b, p] = c
    const figs: OverlayFigure[] = [{ type: 'line', attrs: { coordinates: [a, b] } }]
    if (!p) return figs
    figs.push({ type: 'line', attrs: { coordinates: [a, p] } })
    const r = Math.max(getDistance(a, b), getDistance(a, p))
    if (r === 0) return figs
    const a1 = Math.atan2(b.y - a.y, b.x - a.x)
    let a2 = Math.atan2(p.y - a.y, p.x - a.x)
    let diff = a2 - a1
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    a2 = a1 + diff
    const levels = fibLevels(overlay, 'fibWedge')
    const styles = levelStylesOf(overlay)
    const labels = showLevelLabels(overlay)
    for (const lv of levels) {
      if (!isLevelVisible(styles, lv) || lv <= 0) continue
      const rad = r * lv
      const color = levelColor(styles, lv)
      figs.push({
        type: 'line',
        attrs: { coordinates: arcPolyline(a.x, a.y, rad, a1, a2, 28) },
        styles: { color }
      })
      if (labels) {
        figs.push({
          type: 'text',
          ignoreEvent: true,
          attrs: { x: a.x + Math.cos(a1) * rad, y: a.y + Math.sin(a1) * rad, text: lv.toFixed(3), baseline: 'bottom' },
          styles: { color }
        })
      }
    }
    return figs
  }
}

const PITCHFAN_LEVELS = [
  { value: 0.25, color: '#089981', fill: 'rgba(8, 153, 129, 0.08)' },
  { value: 0.5, color: '#2962ff', fill: 'rgba(41, 98, 255, 0.10)' },
  { value: 0.75, color: '#089981', fill: 'rgba(8, 153, 129, 0.08)' },
  { value: 1, color: '#2962ff', fill: 'rgba(41, 98, 255, 0.10)' }
]

export const pitchfan: OverlayTemplate = {
  ...anchored,
  name: 'pitchfan',
  totalStep: 4,
  styles: FILL_STYLE,
  createPointFigures: ({ coordinates: c, bounding }) => {
    if (c.length < 2) return []
    const [a, b, p] = c
    const figs: OverlayFigure[] = [{ type: 'line', attrs: { coordinates: [a, b] }, styles: { color: '#f23645' } }]
    if (!p) return figs
    const mid: Coordinate = { x: (b.x + p.x) / 2, y: (b.y + p.y) / 2 }
    const ray = (target: Coordinate): LineAttrs | null => {
      if (target.x === a.x && target.y === a.y) return null
      const r = getRayLine([a, target], bounding)
      return Array.isArray(r) ? null : r
    }
    const median = ray(mid)
    if (!median) return figs
    let prevPos = median
    let prevNeg = median
    for (const lv of PITCHFAN_LEVELS) {
      const pos = ray({ x: mid.x + (b.x - mid.x) * lv.value, y: mid.y + (b.y - mid.y) * lv.value })
      const neg = ray({ x: mid.x + (p.x - mid.x) * lv.value, y: mid.y + (p.y - mid.y) * lv.value })
      if (pos) {
        figs.push({
          type: 'polygon',
          ignoreEvent: true,
          attrs: { coordinates: [a, prevPos.coordinates[1], pos.coordinates[1]] },
          styles: { style: 'fill', color: lv.fill }
        })
        figs.push({ type: 'line', attrs: pos, styles: { color: lv.color } })
        prevPos = pos
      }
      if (neg) {
        figs.push({
          type: 'polygon',
          ignoreEvent: true,
          attrs: { coordinates: [a, prevNeg.coordinates[1], neg.coordinates[1]] },
          styles: { style: 'fill', color: lv.fill }
        })
        figs.push({ type: 'line', attrs: neg, styles: { color: lv.color } })
        prevNeg = neg
      }
    }
    figs.push({ type: 'line', attrs: [{ coordinates: [b, p] }, median], styles: { color: '#f23645' } })
    return figs
  }
}

const gannSquareFigures = (a: Coordinate, b: Coordinate, fixed: boolean): OverlayFigure[] => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const side = Math.max(Math.abs(dx), Math.abs(dy))
  const end: Coordinate = fixed
    ? { x: a.x + (dx >= 0 ? side : -side), y: a.y + (dy >= 0 ? side : -side) }
    : b
  const w = end.x - a.x
  const h = end.y - a.y
  const corners: Coordinate[] = [a, { x: end.x, y: a.y }, end, { x: a.x, y: end.y }]
  const border: LineAttrs[] = corners.map((pt, i) => ({ coordinates: [pt, corners[(i + 1) % 4]] }))
  const grid: LineAttrs[] = []
  for (const r of [0.25, 0.5, 0.75]) {
    grid.push({ coordinates: [{ x: a.x + w * r, y: a.y }, { x: a.x + w * r, y: end.y }] })
    grid.push({ coordinates: [{ x: a.x, y: a.y + h * r }, { x: end.x, y: a.y + h * r }] })
  }
  const fan: LineAttrs[] = [
    { coordinates: [a, end] },
    { coordinates: [{ x: a.x, y: end.y }, { x: end.x, y: a.y }] },
    { coordinates: [a, { x: end.x, y: a.y + h * 0.5 }] },
    { coordinates: [a, { x: a.x + w * 0.5, y: end.y }] },
    { coordinates: [{ x: a.x, y: end.y }, { x: end.x, y: a.y + h * 0.5 }] },
    { coordinates: [{ x: a.x, y: end.y }, { x: a.x + w * 0.5, y: a.y }] }
  ]
  const figs: OverlayFigure[] = [
    { type: 'polygon', ignoreEvent: true, attrs: { coordinates: corners }, styles: { style: 'fill' } },
    { type: 'line', attrs: border },
    { type: 'line', ignoreEvent: true, attrs: grid, styles: { style: 'dashed' } },
    { type: 'line', ignoreEvent: true, attrs: fan }
  ]
  const r = Math.min(Math.abs(w), Math.abs(h))
  if (r > 0) {
    const startA = w >= 0 ? (h >= 0 ? 0 : -Math.PI / 2) : (h >= 0 ? Math.PI / 2 : Math.PI)
    for (const frac of [0.5, 1]) {
      figs.push({
        type: 'line',
        ignoreEvent: true,
        attrs: { coordinates: arcPolyline(a.x, a.y, r * frac, startA, startA + Math.PI / 2, 24) },
        styles: { style: 'dashed' }
      })
    }
  }
  return figs
}

export const gannSquareFixed: OverlayTemplate = {
  ...anchored,
  name: 'gannSquareFixed',
  totalStep: 3,
  styles: FILL_STYLE,
  createPointFigures: ({ coordinates: c }) => c.length < 2 ? [] : gannSquareFigures(c[0], c[1], true)
}

export const gannSquare: OverlayTemplate = {
  ...anchored,
  name: 'gannSquare',
  totalStep: 3,
  styles: FILL_STYLE,
  createPointFigures: ({ coordinates: c }) => c.length < 2 ? [] : gannSquareFigures(c[0], c[1], false)
}

export const GANN_FAN_RATIOS: Array<{ label: string; ratio: number; color: string }> = [
  { label: '1/8', ratio: 1 / 8, color: '#787B86' },
  { label: '1/4', ratio: 1 / 4, color: '#5880AD' },
  { label: '1/3', ratio: 1 / 3, color: '#3F8D82' },
  { label: '1/2', ratio: 1 / 2, color: '#61A257' },
  { label: '1/1', ratio: 1, color: BLUE },
  { label: '2/1', ratio: 2, color: '#61A257' },
  { label: '3/1', ratio: 3, color: '#3F8D82' },
  { label: '4/1', ratio: 4, color: '#5880AD' },
  { label: '8/1', ratio: 8, color: '#787B86' }
]

export const gannFan: OverlayTemplate = {
  ...anchored,
  name: 'gannFan',
  totalStep: 3,
  styles: FILL_STYLE,
  createPointFigures: ({ coordinates: c, bounding }) => {
    if (c.length < 2) return []
    const [a, b] = c
    const dx = b.x - a.x
    const dy = b.y - a.y
    if (dx === 0 && dy === 0) return []
    const figs: OverlayFigure[] = []
    const rays: Array<{ line: LineAttrs; label: string; color: string }> = []
    for (const item of GANN_FAN_RATIOS) {
      const target = { x: a.x + dx, y: a.y + dy * item.ratio }
      const r = getRayLine([a, target], bounding)
      if (!Array.isArray(r)) rays.push({ line: r, label: item.label, color: item.color })
    }
    for (let i = 1; i < rays.length; i++) {
      figs.push({
        type: 'polygon',
        ignoreEvent: true,
        attrs: { coordinates: [a, rays[i - 1].line.coordinates[1], rays[i].line.coordinates[1]] },
        styles: { style: 'fill', color: withAlpha(rays[i].color, 0.06) }
      })
    }
    for (const r of rays) {
      figs.push({ type: 'line', attrs: r.line, styles: { color: r.color } })
      const end = r.line.coordinates[1]
      const lx = a.x + (end.x - a.x) * 0.72
      const ly = a.y + (end.y - a.y) * 0.72
      const txt: TextAttrs = { x: lx, y: ly, text: r.label, baseline: 'bottom' }
      figs.push({ type: 'text', ignoreEvent: true, attrs: txt, styles: { color: r.color } })
    }
    return figs
  }
}

export default [
  trendBasedFibTime,
  fibSpeedResistanceArcs,
  fibWedge,
  pitchfan,
  gannSquareFixed,
  gannSquare,
  gannFan
]
