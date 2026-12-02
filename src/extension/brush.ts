import { OverlayTemplate, Coordinate } from 'klinecharts'

export const FREEHAND_TOOLS = new Set<string>(['brush', 'highlighter'])
export const FREEHAND_MIN_STEP = 3

export const applyBarOffsets = (c: Coordinate[], dx: unknown, barSpace: number): Coordinate[] =>
  Array.isArray(dx) && dx.length === c.length
    ? c.map((p, i) => ({ x: p.x + (typeof dx[i] === 'number' ? dx[i] * barSpace : 0), y: p.y }))
    : c

export const shouldSample = (last: Coordinate | null, next: Coordinate): boolean =>
  last === null || Math.hypot(next.x - last.x, next.y - last.y) >= FREEHAND_MIN_STEP

const freehand = (name: string, size: number, color: string): OverlayTemplate => ({
  name, totalStep: 2, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
  createPointFigures: ({ overlay, coordinates, barSpace }) => {
    if (coordinates.length < 2) return []
    const path = applyBarOffsets(coordinates, overlay.extendData?.dx, barSpace.bar)
    return [{ type: 'line', attrs: { coordinates: path }, styles: { color, size, smooth: path.length > 2 } }]
  }
})

export const brush = freehand('brush', 2, '#2962ff')
export const highlighter = freehand('highlighter', 14, 'rgba(255, 213, 0, 0.35)')
