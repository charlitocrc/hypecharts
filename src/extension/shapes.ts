import { Coordinate, LineAttrs, OverlayFigure, OverlayTemplate, PolygonAttrs, utils } from 'klinecharts'
import { getDistance, getEllipseCoordinates, getRayLine, getRotateCoordinate } from './utils'
import { bandPairs, fibLevels, isLevelVisible, levelColor, levelStylesOf, showBandsOf, showLevelLabels, withAlpha } from './fibLevels'

const POLY_FILL = { polygon: { color: 'rgba(22, 119, 255, 0.15)' } }
const ov = (name: string, totalStep: number, createPointFigures: OverlayTemplate['createPointFigures'], extra?: Partial<OverlayTemplate>): OverlayTemplate => ({
  name, totalStep, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true, createPointFigures, ...extra
})
const lineAngle = (a: Coordinate, b: Coordinate): number => {
  const kb = utils.getLinearSlopeIntercept(a, b)
  return kb ? Math.atan(kb[0]) + (b.x > a.x ? 0 : Math.PI) : (b.y > a.y ? Math.PI / 2 : Math.PI * 1.5)
}
const rectCoords = (a: Coordinate, b: Coordinate): Coordinate[] => [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]

const arrow = ov('arrow', 3, ({ coordinates: c }) => {
  if (c.length < 2) return []
  const ang = lineAngle(c[0], c[1])
  const r1 = getRotateCoordinate({ x: c[1].x - 8, y: c[1].y + 4 }, c[1], ang)
  const r2 = getRotateCoordinate({ x: c[1].x - 8, y: c[1].y - 4 }, c[1], ang)
  return [{ type: 'line', attrs: { coordinates: c } }, { type: 'line', ignoreEvent: true, attrs: { coordinates: [r1, c[1], r2] } }]
})

const circle = ov('circle', 3, ({ coordinates: c }) => c.length > 1
  ? { type: 'polygon', attrs: { coordinates: getEllipseCoordinates(c[0], c[1]) }, styles: { style: 'stroke_fill' } } : [], { styles: POLY_FILL })

const rect = ov('rect', 3, ({ coordinates: c }) => c.length > 1
  ? [{ type: 'polygon', attrs: { coordinates: rectCoords(c[0], c[1]) }, styles: { style: 'stroke_fill' } }] : [], { styles: POLY_FILL })

const triangle = ov('triangle', 4, ({ coordinates }) => [{ type: 'polygon', attrs: { coordinates }, styles: { style: 'stroke_fill' } }], { styles: POLY_FILL })

const parallelogram = ov('parallelogram', 4, ({ coordinates: c }) => {
  if (c.length === 2) return [{ type: 'line', ignoreEvent: true, attrs: { coordinates: c } }]
  if (c.length === 3) return [{ type: 'polygon', attrs: { coordinates: [c[0], c[1], c[2], { x: c[0].x + c[2].x - c[1].x, y: c[2].y }] }, styles: { style: 'stroke_fill' } }]
  return []
}, {
  styles: POLY_FILL,
  performEventPressedMove: ({ points, performPointIndex, performPoint }) => {
    if (performPointIndex < 2) { (points[0] as any).price = (points[1] as any).price = (performPoint as any).price }
  },
  performEventMoveForDrawing: ({ currentStep, points, performPoint }) => {
    if (currentStep === 2) (points[0] as any).price = (performPoint as any).price
  }
})

const wave = (name: string, totalStep: number) => ov(name, totalStep, ({ coordinates }) => [
  { type: 'line', attrs: { coordinates } },
  { type: 'text', ignoreEvent: true, attrs: coordinates.map((c, i) => ({ ...c, text: `(${i})`, baseline: 'bottom' })) }
])

const harmonic = (name: 'abcd' | 'xabcd', tags: string[]) => ov(name, tags.length + 1, ({ coordinates: c }) => {
  const dashed: LineAttrs[] = [], polys: PolygonAttrs[] = []
  if (c.length > 2) {
    dashed.push({ coordinates: [c[0], c[2]] })
    if (name === 'xabcd') polys.push({ coordinates: [c[0], c[1], c[2]] })
    if (c.length > 3) {
      dashed.push({ coordinates: [c[1], c[3]] })
      if (name === 'xabcd' && c.length > 4) { dashed.push({ coordinates: [c[2], c[4]] }); polys.push({ coordinates: [c[2], c[3], c[4]] }) }
    }
  }
  return [
    { type: 'line', attrs: { coordinates: c } },
    { type: 'line', attrs: name === 'abcd' ? [{ coordinates: c.length > 2 ? [c[0], c[2]] : [] }, { coordinates: c.length > 3 ? [c[1], c[3]] : [] }] : dashed, styles: { style: 'dashed' } },
    ...(name === 'xabcd' ? [{ type: 'polygon' as const, ignoreEvent: true, attrs: polys }] : []),
    { type: 'text', ignoreEvent: true, attrs: c.map((pt, i) => ({ ...pt, baseline: 'bottom', text: `(${tags[i]})` })) }
  ]
}, name === 'xabcd' ? { styles: POLY_FILL } : undefined)

const fibRetracement = (name: 'fibonacciSegment' | 'fibonacciLine') => ov(name, 3, ({ coordinates: c, overlay, precision, bounding }) => {
  const figs: OverlayFigure[] = []
  if (c.length < 2) return figs
  const left = name === 'fibonacciLine' ? 0 : Math.min(c[0].x, c[1].x)
  const right = name === 'fibonacciLine' ? bounding.width : Math.max(c[0].x, c[1].x)
  const percents = fibLevels(overlay, name), styles = levelStylesOf(overlay), labels = showLevelLabels(overlay)
  const yOf = (p: number) => c[1].y + (c[0].y - c[1].y) * p
  const v0 = (overlay.points[0] as any).value, v1 = (overlay.points[1] as any).value
  if (showBandsOf(overlay)) {
    for (const [o, inn] of bandPairs(percents)) {
      if (!isLevelVisible(styles, o) || !isLevelVisible(styles, inn)) continue
      const yO = yOf(o), yI = yOf(inn)
      figs.push({ type: 'polygon', ignoreEvent: true, attrs: [{ coordinates: [{ x: left, y: yO }, { x: right, y: yO }, { x: right, y: yI }, { x: left, y: yI }] }], styles: { style: 'fill', color: withAlpha(levelColor(styles, o), 0.1) } })
    }
  }
  for (const p of percents) {
    if (!isLevelVisible(styles, p)) continue
    const y = yOf(p), color = levelColor(styles, p)
    figs.push({ type: 'line', attrs: [{ coordinates: [{ x: left, y }, { x: right, y }] }], styles: { color } })
    if (labels) figs.push({ type: 'text', ignoreEvent: true, attrs: [{ x: left, y, text: `${(v1 + (v0 - v1) * p).toFixed(precision.price)} (${(p * 100).toFixed(1)}%)`, baseline: 'bottom' }], styles: { color } })
  }
  return figs
})

const fibonacciCircle = ov('fibonacciCircle', 3, ({ coordinates: c, overlay }) => {
  if (c.length < 2) return []
  const yDis = Math.abs(c[1].y - c[0].y), styles = levelStylesOf(overlay), labels = showLevelLabels(overlay), figs: OverlayFigure[] = []
  for (const p of fibLevels(overlay, 'fibonacciCircle')) {
    if (!isLevelVisible(styles, p)) continue
    const color = levelColor(styles, p)
    figs.push({ type: 'polygon', attrs: [{ coordinates: getEllipseCoordinates(c[0], c[1], p) }], styles: { style: 'stroke', color } })
    if (labels) figs.push({ type: 'text', ignoreEvent: true, attrs: [{ x: c[0].x, y: c[0].y + yDis * p + 6, text: `${(p * 100).toFixed(1)}%` }], styles: { color } })
  }
  return figs
})

const fibonacciExtension = ov('fibonacciExtension', 4, ({ coordinates: c, overlay, precision }) => {
  const figs: OverlayFigure[] = [{ type: 'line', attrs: { coordinates: c }, styles: { style: 'dashed' } }]
  if (c.length > 2) {
    const pts = overlay.points as any[], vDif = pts[1].value - pts[0].value, yDif = c[1].y - c[0].y
    const styles = levelStylesOf(overlay), labels = showLevelLabels(overlay), tx = Math.min(c[1].x, c[2].x)
    for (const p of fibLevels(overlay, 'fibonacciExtension')) {
      if (!isLevelVisible(styles, p)) continue
      const y = c[2].y + yDif * p, color = levelColor(styles, p)
      figs.push({ type: 'line', attrs: [{ coordinates: [{ x: c[1].x, y }, { x: c[2].x, y }] }], styles: { color } })
      if (labels) figs.push({ type: 'text', ignoreEvent: true, attrs: [{ x: tx, y, text: `${(pts[2].value + vDif * p).toFixed(precision.price)} (${(p * 100).toFixed(1)}%)`, baseline: 'bottom' }], styles: { color } })
    }
  }
  return figs
})

const fibonacciSpeedResistanceFan = ov('fibonacciSpeedResistanceFan', 3, ({ coordinates: c, bounding, overlay }) => {
  const figs: OverlayFigure[] = []
  if (c.length < 2) return figs
  const xOff = c[1].x > c[0].x ? -38 : 4, yOff = c[1].y > c[0].y ? -2 : 20
  const dx = c[1].x - c[0].x, dy = c[1].y - c[0].y, styles = levelStylesOf(overlay), labels = showLevelLabels(overlay)
  const arr = (v: LineAttrs | LineAttrs[]) => Array.isArray(v) ? v : [v]
  for (const p of fibLevels(overlay, 'fibonacciSpeedResistanceFan')) {
    if (!isLevelVisible(styles, p)) continue
    const x = c[1].x - dx * p, y = c[1].y - dy * p, st = { color: levelColor(styles, p) }
    figs.push({
      type: 'line', styles: st,
      attrs: [
        { coordinates: [{ x, y: c[0].y }, { x, y: c[1].y }] },
        { coordinates: [{ x: c[0].x, y }, { x: c[1].x, y }] },
        ...arr(getRayLine([c[0], { x, y: c[1].y }], bounding)),
        ...arr(getRayLine([c[0], { x: c[1].x, y }], bounding))
      ]
    })
    if (labels) figs.push({ type: 'text', ignoreEvent: true, attrs: [{ x: c[0].x + xOff, y: y + 10, text: p.toFixed(3) }, { x: x - 18, y: c[0].y + yOff, text: p.toFixed(3) }], styles: st })
  }
  return figs
})

const fibonacciSpiral = ov('fibonacciSpiral', 3, ({ coordinates: c, bounding }) => {
  if (c.length < 2) return []
  const r0 = getDistance(c[0], c[1]) / Math.sqrt(24), ang = lineAngle(c[0], c[1])
  let x = c[0].x - r0, y = c[0].y - r0
  const arcs = [
    { ...getRotateCoordinate({ x: c[0].x - r0, y: c[0].y }, c[0], ang), r: r0, startAngle: ang, endAngle: ang + Math.PI / 2 },
    { ...getRotateCoordinate({ x, y }, c[0], ang), r: r0 * 2, startAngle: ang + Math.PI / 2, endAngle: ang + Math.PI }
  ]
  for (let i = 2; i < 9; i++) {
    const prev = arcs[i - 2].r, r = prev + arcs[i - 1].r, m = i % 4
    if (m === 0) x -= prev; else if (m === 1) y -= prev; else if (m === 2) x += prev; else y += prev
    const sa = ang + m * Math.PI / 2
    arcs.push({ ...getRotateCoordinate({ x, y }, c[0], ang), r, startAngle: sa, endAngle: sa + Math.PI / 2 })
  }
  return [{ type: 'arc', attrs: arcs }, { type: 'line', attrs: getRayLine(c, bounding) }]
})

const gannBox = ov('gannBox', 3, ({ coordinates: c }) => {
  if (c.length < 2) return []
  const qy = (c[1].y - c[0].y) / 4, dx = c[1].x - c[0].x, corners = rectCoords(c[0], c[1])
  const border = corners.map((p, i) => ({ coordinates: [p, corners[(i + 1) % 4]] }))
  const dashed = [
    [c[0], { x: c[1].x, y: c[1].y - qy }], [c[0], { x: c[1].x, y: c[1].y - qy * 2 }],
    [{ x: c[0].x, y: c[1].y }, { x: c[1].x, y: c[0].y + qy }], [{ x: c[0].x, y: c[1].y }, { x: c[1].x, y: c[0].y + qy * 2 }],
    [c[0], { x: c[0].x + dx * 0.236, y: c[1].y }], [c[0], { x: c[0].x + dx * 0.5, y: c[1].y }],
    [{ x: c[0].x, y: c[1].y }, { x: c[0].x + dx * 0.236, y: c[0].y }], [{ x: c[0].x, y: c[1].y }, { x: c[0].x + dx * 0.5, y: c[0].y }]
  ].map(coordinates => ({ coordinates }))
  return [
    { type: 'line', attrs: border },
    { type: 'polygon', ignoreEvent: true, attrs: { coordinates: corners }, styles: { style: 'fill' } },
    { type: 'line', attrs: dashed, styles: { style: 'dashed' } },
    { type: 'line', attrs: [{ coordinates: [c[0], c[1]] }, { coordinates: [{ x: c[0].x, y: c[1].y }, { x: c[1].x, y: c[0].y }] }] }
  ]
}, { styles: POLY_FILL })

export default [
  arrow, circle, rect, triangle, parallelogram,
  fibRetracement('fibonacciLine'), fibonacciCircle, fibRetracement('fibonacciSegment'),
  fibonacciSpiral, fibonacciSpeedResistanceFan, fibonacciExtension, gannBox,
  wave('threeWaves', 5), wave('fiveWaves', 7), wave('eightWaves', 10), wave('anyWaves', Number.MAX_SAFE_INTEGER),
  harmonic('abcd', ['A', 'B', 'C', 'D']), harmonic('xabcd', ['X', 'A', 'B', 'C', 'D'])
]
