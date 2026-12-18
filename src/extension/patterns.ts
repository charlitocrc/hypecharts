import type { Coordinate, LineAttrs, OverlayFigure, OverlayTemplate, PolygonAttrs } from 'klinecharts'

const anchored = { needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true }
const POLY_FILL = { polygon: { color: 'rgba(41, 98, 255, 0.14)' } }
const BLUE = '#2962ff'

export const cypherPattern: OverlayTemplate = {
  ...anchored,
  name: 'cypherPattern',
  totalStep: 6,
  styles: POLY_FILL,
  createPointFigures: ({ coordinates: c }) => {
    const tags = ['X', 'A', 'B', 'C', 'D']
    const dashed: LineAttrs[] = []
    const polys: PolygonAttrs[] = []
    if (c.length > 2) {
      dashed.push({ coordinates: [c[0], c[2]] })
      polys.push({ coordinates: [c[0], c[1], c[2]] })
      if (c.length > 3) {
        dashed.push({ coordinates: [c[0], c[3]] }, { coordinates: [c[1], c[3]] })
        if (c.length > 4) {
          dashed.push({ coordinates: [c[2], c[4]] })
          polys.push({ coordinates: [c[2], c[3], c[4]] })
        }
      }
    }
    return [
      { type: 'polygon', ignoreEvent: true, attrs: polys, styles: { style: 'fill' } },
      { type: 'line', attrs: { coordinates: c } },
      { type: 'line', ignoreEvent: true, attrs: dashed, styles: { style: 'dashed' } },
      { type: 'text', ignoreEvent: true, attrs: c.map((pt, i) => ({ ...pt, baseline: 'bottom', text: `(${tags[i] ?? ''})` })) }
    ]
  }
}

const elliottWave = (name: string, labels: string[]): OverlayTemplate => ({
  ...anchored,
  name,
  totalStep: labels.length + 1,
  createPointFigures: ({ coordinates: c }) => [
    { type: 'line', attrs: { coordinates: c } },
    { type: 'text', ignoreEvent: true, attrs: c.map((pt, i) => ({ ...pt, baseline: 'bottom', text: `(${labels[i] ?? ''})` })) }
  ]
})

export const elliottImpulse = elliottWave('elliottImpulse', ['0', '1', '2', '3', '4', '5'])
export const elliottCorrection = elliottWave('elliottCorrection', ['0', 'A', 'B', 'C'])
export const elliottTriangle = elliottWave('elliottTriangle', ['0', 'A', 'B', 'C', 'D', 'E'])
export const elliottDoubleCombo = elliottWave('elliottDoubleCombo', ['0', 'W', 'X', 'Y'])
export const elliottTripleCombo = elliottWave('elliottTripleCombo', ['0', 'W', 'X', 'Y', 'X', 'Z'])

export function cyclicLineXs (startX: number, interval: number, width: number): number[] {
  const step = Math.abs(interval)
  if (step < 1 || width <= 0) return []
  const first = startX - Math.ceil(startX / step) * step
  const xs: number[] = []
  for (let x = first; x <= width && xs.length < 400; x += step) {
    if (x >= 0) xs.push(x)
  }
  return xs
}

export const cyclicLines: OverlayTemplate = {
  ...anchored,
  needDefaultYAxisFigure: false,
  name: 'cyclicLines',
  totalStep: 3,
  createPointFigures: ({ coordinates: c, bounding }) => {
    if (c.length < 2) return []
    const xs = cyclicLineXs(c[0].x, c[1].x - c[0].x, bounding.width)
    return [
      { type: 'line', attrs: xs.map(x => ({ coordinates: [{ x, y: 0 }, { x, y: bounding.height }] })), styles: { color: BLUE } }
    ]
  }
}

export const timeCycles: OverlayTemplate = {
  ...anchored,
  needDefaultYAxisFigure: false,
  name: 'timeCycles',
  totalStep: 3,
  createPointFigures: ({ coordinates: c, bounding }) => {
    if (c.length < 2) return []
    const step = Math.abs(c[1].x - c[0].x)
    if (step < 2) return []
    const r = step / 2
    const y = bounding.height - 2
    const first = c[0].x - Math.ceil(c[0].x / step) * step
    const arcs: Array<{ x: number; y: number; r: number; startAngle: number; endAngle: number }> = []
    for (let x = first; x - r <= bounding.width && arcs.length < 200; x += step) {
      const cx = x + r
      if (cx + r >= 0 && cx - r <= bounding.width) {
        arcs.push({ x: cx, y, r, startAngle: Math.PI, endAngle: Math.PI * 2 })
      }
    }
    return [{ type: 'arc', attrs: arcs, styles: { color: BLUE } }]
  }
}

export function sineWavePoints (a: Coordinate, b: Coordinate, width: number): Coordinate[] {
  const halfPeriod = b.x - a.x
  if (Math.abs(halfPeriod) < 1 || width <= 0) return []
  const midY = (a.y + b.y) / 2
  const amp = (a.y - b.y) / 2
  const samplesPerHalf = Math.max(8, Math.min(32, Math.round(Math.abs(halfPeriod) / 4)))
  const step = Math.abs(halfPeriod) / samplesPerHalf
  const yAt = (x: number) => midY + amp * Math.cos(Math.PI * (x - a.x) / halfPeriod)
  const first = a.x - Math.ceil(a.x / step) * step
  const pts: Coordinate[] = [{ x: 0, y: yAt(0) }]
  for (let x = first; x <= width; x += step) {
    if (x > 0 && x < width) pts.push({ x, y: yAt(x) })
  }
  pts.push({ x: width, y: yAt(width) })
  return pts
}

export const sineLine: OverlayTemplate = {
  ...anchored,
  name: 'sineLine',
  totalStep: 3,
  createPointFigures: ({ coordinates: c, bounding }) => {
    if (c.length < 2) return []
    const pts = sineWavePoints(c[0], c[1], bounding.width)
    const figs: OverlayFigure[] = []
    if (pts.length) figs.push({ type: 'line', attrs: { coordinates: pts }, styles: { color: BLUE } })
    return figs
  }
}

export default [
  cypherPattern,
  elliottImpulse,
  elliottCorrection,
  elliottTriangle,
  elliottDoubleCombo,
  elliottTripleCombo,
  cyclicLines,
  timeCycles,
  sineLine
]
