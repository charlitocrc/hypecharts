import { Coordinate, Bounding, LineAttrs, utils } from 'klinecharts'

export const getRotateCoordinate = (c: Coordinate, t: Coordinate, a: number): Coordinate => ({
  x: (c.x - t.x) * Math.cos(a) - (c.y - t.y) * Math.sin(a) + t.x,
  y: (c.x - t.x) * Math.sin(a) + (c.y - t.y) * Math.cos(a) + t.y
})

export function getRayLine (c: Coordinate[], bounding: Bounding): LineAttrs | LineAttrs[] {
  if (c.length < 2) return []
  const end: Coordinate = c[0].x === c[1].x && c[0].y !== c[1].y
    ? { x: c[0].x, y: c[0].y < c[1].y ? bounding.height : 0 }
    : { x: c[0].x > c[1].x ? 0 : bounding.width, y: utils.getLinearYFromCoordinates(c[0], c[1], { x: c[0].x > c[1].x ? 0 : bounding.width, y: c[0].y }) }
  return { coordinates: [c[0], end] }
}

export const getDistance = (a: Coordinate, b: Coordinate): number => Math.hypot(a.x - b.x, a.y - b.y)

export function getEllipseCoordinates (center: Coordinate, corner: Coordinate, scale = 1): Coordinate[] {
  const rx = Math.abs(corner.x - center.x) * scale, ry = Math.abs(corner.y - center.y) * scale
  const n = Math.ceil(Math.min(360, Math.max(24, Math.PI * Math.sqrt(Math.max(rx, ry)))) / 4) * 4
  return Array.from({ length: n }, (_, i) => {
    const a = i / n * Math.PI * 2
    return { x: center.x + rx * Math.cos(a), y: center.y + ry * Math.sin(a) }
  })
}
