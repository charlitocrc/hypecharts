import { Coordinate, LineAttrs, OverlayFigure, OverlayTemplate, TextAttrs } from 'klinecharts'
import { getEllipseCoordinates } from './utils'
import { FIB_LEVEL_DEFAULTS, bandPairs, fibLevels, isLevelVisible, levelColor, levelStylesOf, showLevelLabels, withAlpha } from './fibLevels'

const BLUE = '#2962ff', ORANGE = '#ff9800', FILL = 'rgba(41, 98, 255, 0.10)'
const FIB_TIME = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144]
const anchored = { needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true }
const ptLabels = (c: Coordinate[], ls: string[]): OverlayFigure => ({
  type: 'text', ignoreEvent: true, attrs: c.map((p, i) => ({ ...p, text: ls[i] ?? '', baseline: 'bottom' }))
})

export const polyline: OverlayTemplate = {
  ...anchored, name: 'polyline', totalStep: Number.MAX_SAFE_INTEGER,
  createPointFigures: ({ coordinates }) => ({ type: 'line', attrs: { coordinates } })
}

export const path: OverlayTemplate = {
  ...anchored, name: 'path', totalStep: Number.MAX_SAFE_INTEGER,
  createPointFigures: ({ coordinates }) => ({ type: 'line', attrs: { coordinates }, styles: { smooth: coordinates.length > 2 } })
}

export const ellipse: OverlayTemplate = {
  ...anchored, name: 'ellipse', totalStep: 3,
  createPointFigures: ({ coordinates: [a, b] }) => !b ? [] : {
    type: 'polygon', attrs: { coordinates: getEllipseCoordinates({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b) }, styles: { style: 'stroke_fill', color: FILL }
  }
}

export interface FibonacciChannelGeometry { lines: LineAttrs[]; fills: Coordinate[][]; labels: TextAttrs[] }

export function getFibonacciChannel (c: Coordinate[], levels = FIB_LEVEL_DEFAULTS.fibonacciChannel): FibonacciChannelGeometry {
  const res: FibonacciChannelGeometry = { lines: [], fills: [], labels: [] }
  if (c.length < 3) return res
  const [a, b, p] = c, dx = p.x - a.x, dy = p.y - a.y
  levels.forEach((lv, i) => {
    const s = { x: a.x + dx * lv, y: a.y + dy * lv }, e = { x: b.x + dx * lv, y: b.y + dy * lv }
    if (i > 0) res.fills.push([...res.lines[i - 1].coordinates, e, s])
    res.lines.push({ coordinates: [s, e] })
    res.labels.push({ x: e.x, y: e.y, text: `${(lv * 100).toFixed(1)}%`, baseline: 'bottom' })
  })
  return res
}

export const fibonacciChannel: OverlayTemplate = {
  ...anchored, name: 'fibonacciChannel', totalStep: 4,
  createPointFigures: ({ coordinates, overlay }) => {
    const levels = fibLevels(overlay, 'fibonacciChannel'), g = getFibonacciChannel(coordinates, levels)
    const styles = levelStylesOf(overlay), labels = showLevelLabels(overlay), figs: OverlayFigure[] = []
    for (const [o, inn] of bandPairs(levels)) {
      const oi = levels.indexOf(o), ii = levels.indexOf(inn)
      if (oi < 0 || ii < 0 || !isLevelVisible(styles, o) || !isLevelVisible(styles, inn)) continue
      figs.push({ type: 'polygon', ignoreEvent: true, attrs: [{ coordinates: [...g.lines[oi].coordinates, ...g.lines[ii].coordinates] }], styles: { style: 'fill', color: withAlpha(levelColor(styles, o), 0.1) } })
    }
    g.lines.forEach((line, i) => {
      if (!isLevelVisible(styles, levels[i])) return
      const color = levelColor(styles, levels[i])
      figs.push({ type: 'line', attrs: [line], styles: { color } })
      if (labels) figs.push({ type: 'text', ignoreEvent: true, attrs: [g.labels[i]], styles: { color } })
    })
    return figs
  }
}

export function fibonacciTimeZoneXs (start: number, interval: number, width: number): Array<{ x: number; level: number }> {
  if (interval === 0) return []
  return FIB_TIME.map(level => ({ x: start + interval * level, level })).filter(z => interval > 0 ? z.x <= width : z.x >= 0)
}

export const fibonacciTimeZone: OverlayTemplate = {
  ...anchored, needDefaultYAxisFigure: false, name: 'fibonacciTimeZone', totalStep: 3,
  createPointFigures: ({ coordinates: c, bounding }) => {
    if (c.length < 2) return []
    const zones = fibonacciTimeZoneXs(c[0].x, c[1].x - c[0].x, bounding.width)
    return [
      { type: 'line', attrs: zones.map(z => ({ coordinates: [{ x: z.x, y: 0 }, { x: z.x, y: bounding.height }] })), styles: { color: BLUE } },
      { type: 'text', ignoreEvent: true, attrs: zones.map(z => ({ x: z.x + 3, y: 4, text: String(z.level), baseline: 'top' })) }
    ]
  }
}

export const headAndShoulders: OverlayTemplate = {
  ...anchored, name: 'headAndShoulders', totalStep: 8,
  createPointFigures: ({ coordinates: c }) => [
    { type: 'line', attrs: { coordinates: c }, styles: { color: BLUE } },
    { type: 'line', attrs: c.length >= 5 ? { coordinates: [c[2], c[4]] } : [], styles: { color: ORANGE, style: 'dashed' } },
    ptLabels(c, ['Start', 'LS', 'N1', 'Head', 'N2', 'RS', 'End'])
  ]
}

export const trianglePattern: OverlayTemplate = {
  ...anchored, name: 'trianglePattern', totalStep: 5,
  createPointFigures: ({ coordinates: c }) => [
    { type: 'line', attrs: { coordinates: c }, styles: { color: 'rgba(120, 123, 134, 0.70)', style: 'dashed' } },
    { type: 'line', attrs: c.length >= 4 ? [{ coordinates: [c[0], c[2]] }, { coordinates: [c[1], c[3]] }] : [], styles: { color: BLUE } },
    ptLabels(c, ['A', 'B', 'C', 'D'])
  ]
}

export const threeDrives: OverlayTemplate = {
  ...anchored, name: 'threeDrives', totalStep: 7,
  createPointFigures: ({ coordinates: c }) => [
    ...(c.length > 2 ? [{ type: 'polygon' as const, ignoreEvent: true, attrs: { coordinates: c }, styles: { style: 'fill', color: FILL } }] : []),
    { type: 'line', attrs: { coordinates: c }, styles: { color: BLUE } },
    ptLabels(c, ['1', 'A', '2', 'B', '3', 'C'])
  ]
}

export default [polyline, path, ellipse, fibonacciChannel, fibonacciTimeZone, headAndShoulders, trianglePattern, threeDrives]
