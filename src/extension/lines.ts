import type { Bounding, Coordinate, LineAttrs, Overlay, OverlayFigure, OverlayTemplate } from 'klinecharts'
import { FONT_FAMILY } from './label'

const anchored = { needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true }
const CHANNEL_FILL = { polygon: { color: 'rgba(41, 98, 255, 0.12)' } }

export const EXTENDABLE_TOOLS = new Set<string>(['segment', 'parallelChannel', 'flatTopBottom', 'disjointChannel'])

const linearY = (a: Coordinate, b: Coordinate, x: number): number =>
  a.x === b.x ? a.y : a.y + (x - a.x) * (b.y - a.y) / (b.x - a.x)

function extendPair (a: Coordinate, b: Coordinate, bounding: Bounding, extL: boolean, extR: boolean): [Coordinate, Coordinate] {
  if (!extL && !extR) return [a, b]
  if (a.x === b.x) return [{ x: a.x, y: 0 }, { x: a.x, y: bounding.height }]
  const leftFirst = a.x <= b.x
  const left = leftFirst ? a : b
  const right = leftFirst ? b : a
  const pL = extL ? { x: 0, y: linearY(a, b, 0) } : left
  const pR = extR ? { x: bounding.width, y: linearY(a, b, bounding.width) } : right
  return leftFirst ? [pL, pR] : [pR, pL]
}

export interface ChannelGeometry {
  first: [Coordinate, Coordinate]
  second: [Coordinate, Coordinate]
  mid: [Coordinate, Coordinate]
  fill: Coordinate[]
}

const buildChannel = (
  first: [Coordinate, Coordinate],
  second: [Coordinate, Coordinate],
  bounding: Bounding,
  extL: boolean,
  extR: boolean
): ChannelGeometry => {
  const f = extendPair(first[0], first[1], bounding, extL, extR)
  const s = extendPair(second[0], second[1], bounding, extL, extR)
  const mid: [Coordinate, Coordinate] = [
    { x: (f[0].x + s[0].x) / 2, y: (f[0].y + s[0].y) / 2 },
    { x: (f[1].x + s[1].x) / 2, y: (f[1].y + s[1].y) / 2 }
  ]
  return { first: f, second: s, mid, fill: [f[0], f[1], s[1], s[0]] }
}

const channelFigures = (
  coordinates: Coordinate[],
  bounding: Bounding,
  overlay: Pick<Overlay, 'extendData'>,
  secondLine: (a: Coordinate, b: Coordinate, c: Coordinate) => [Coordinate, Coordinate]
): OverlayFigure[] => {
  if (coordinates.length < 2) return []
  const extL = overlay.extendData?.extendLeft === true
  const extR = overlay.extendData?.extendRight === true
  const [a, b, c] = coordinates
  if (!c) {
    return [{ type: 'line', attrs: { coordinates: extendPair(a, b, bounding, extL, extR) } }]
  }
  const g = buildChannel([a, b], secondLine(a, b, c), bounding, extL, extR)
  return [
    { type: 'polygon', ignoreEvent: true, attrs: { coordinates: g.fill }, styles: { style: 'fill' } },
    { type: 'line', attrs: [{ coordinates: g.first }, { coordinates: g.second }] },
    { type: 'line', ignoreEvent: true, attrs: { coordinates: g.mid }, styles: { style: 'dashed' } }
  ]
}

export function getTrendAngle (a: Coordinate, b: Coordinate): {
  degrees: number
  startAngle: number
  endAngle: number
  radius: number
  refEnd: Coordinate
  labelPos: Coordinate
} {
  const dx = b.x - a.x
  const dy = a.y - b.y
  const dist = Math.hypot(dx, dy)
  const degrees = Math.atan2(dy, dx) * 180 / Math.PI
  const canvasRad = Math.atan2(b.y - a.y, b.x - a.x)
  const startAngle = canvasRad < 0 ? canvasRad : 0
  const endAngle = canvasRad < 0 ? 0 : canvasRad
  const radius = Math.min(36, Math.max(16, dist * 0.35))
  const refLen = Math.min(64, Math.max(36, dist * 0.5))
  const midRad = (startAngle + endAngle) / 2
  return {
    degrees,
    startAngle,
    endAngle,
    radius,
    refEnd: { x: a.x + refLen, y: a.y },
    labelPos: { x: a.x + Math.cos(midRad) * (radius + 14), y: a.y + Math.sin(midRad) * (radius + 14) }
  }
}

export const trendAngle: OverlayTemplate = {
  ...anchored,
  name: 'trendAngle',
  totalStep: 3,
  createPointFigures: ({ coordinates }) => {
    if (coordinates.length < 2) return []
    const [a, b] = coordinates
    const info = getTrendAngle(a, b)
    return [
      { type: 'line', attrs: { coordinates: [a, b] } },
      { type: 'line', ignoreEvent: true, attrs: { coordinates: [a, info.refEnd] }, styles: { style: 'dashed' } },
      { type: 'arc', ignoreEvent: true, attrs: { x: a.x, y: a.y, r: info.radius, startAngle: info.startAngle, endAngle: info.endAngle } },
      {
        type: 'text',
        ignoreEvent: true,
        attrs: { x: info.labelPos.x, y: info.labelPos.y, text: `${Math.round(info.degrees)}°`, align: 'left', baseline: 'middle' },
        styles: { family: FONT_FAMILY, size: 12 }
      }
    ]
  }
}

export const crossLine: OverlayTemplate = {
  ...anchored,
  name: 'crossLine',
  totalStep: 2,
  createPointFigures: ({ coordinates, bounding }) => {
    if (!coordinates.length) return []
    const p = coordinates[0]
    const lines: LineAttrs[] = [
      { coordinates: [{ x: 0, y: p.y }, { x: bounding.width, y: p.y }] },
      { coordinates: [{ x: p.x, y: 0 }, { x: p.x, y: bounding.height }] }
    ]
    return [{ type: 'line', attrs: lines }]
  }
}

export function getParallelChannelSecondLine (a: Coordinate, b: Coordinate, c: Coordinate): [Coordinate, Coordinate] {
  if (a.x === b.x) {
    const dx = c.x - a.x
    return [{ x: a.x + dx, y: a.y }, { x: b.x + dx, y: b.y }]
  }
  const dy = c.y - linearY(a, b, c.x)
  return [{ x: a.x, y: a.y + dy }, { x: b.x, y: b.y + dy }]
}

export function getFlatTopBottomSecondLine (a: Coordinate, b: Coordinate, c: Coordinate): [Coordinate, Coordinate] {
  return [{ x: a.x, y: c.y }, { x: b.x, y: c.y }]
}

export function getDisjointChannelSecondLine (a: Coordinate, b: Coordinate, c: Coordinate): [Coordinate, Coordinate] {
  if (a.x === b.x) {
    const dx = c.x - a.x
    return [{ x: a.x + dx, y: a.y }, { x: b.x + dx, y: b.y }]
  }
  const k = (b.y - a.y) / (b.x - a.x)
  return [
    { x: a.x, y: c.y - k * (a.x - c.x) },
    { x: b.x, y: c.y - k * (b.x - c.x) }
  ]
}

export const parallelChannel: OverlayTemplate = {
  ...anchored,
  name: 'parallelChannel',
  totalStep: 4,
  styles: CHANNEL_FILL,
  createPointFigures: ({ coordinates, bounding, overlay }) =>
    channelFigures(coordinates, bounding, overlay, getParallelChannelSecondLine)
}

export const flatTopBottom: OverlayTemplate = {
  ...anchored,
  name: 'flatTopBottom',
  totalStep: 4,
  styles: CHANNEL_FILL,
  createPointFigures: ({ coordinates, bounding, overlay }) =>
    channelFigures(coordinates, bounding, overlay, getFlatTopBottomSecondLine)
}

export const disjointChannel: OverlayTemplate = {
  ...anchored,
  name: 'disjointChannel',
  totalStep: 4,
  styles: CHANNEL_FILL,
  createPointFigures: ({ coordinates, bounding, overlay }) =>
    channelFigures(coordinates, bounding, overlay, getDisjointChannelSecondLine)
}

export default [trendAngle, crossLine, parallelChannel, flatTopBottom, disjointChannel]
