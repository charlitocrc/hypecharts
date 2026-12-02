import type { Coordinate, OverlayTemplate } from 'klinecharts'

const linearY = (a: Coordinate, b: Coordinate, x: number) => a.x === b.x ? a.y : a.y + (x - a.x) * (b.y - a.y) / (b.x - a.x)

const segment: OverlayTemplate = {
  name: 'segment', totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
  createPointFigures: ({ overlay, coordinates, bounding }) => {
    if (coordinates.length < 2) return []
    const [a, b] = coordinates, extL = overlay.extendData?.extendLeft === true, extR = overlay.extendData?.extendRight === true
    if (!extL && !extR) return [{ type: 'line', attrs: { coordinates } }]
    if (a.x === b.x) return [{ type: 'line', attrs: { coordinates: [{ x: a.x, y: 0 }, { x: a.x, y: bounding.height }] } }]
    return [{ type: 'line', attrs: { coordinates: [extL ? { x: 0, y: linearY(a, b, 0) } : a, extR ? { x: bounding.width, y: linearY(a, b, bounding.width) } : b] } }]
  }
}

export default segment
