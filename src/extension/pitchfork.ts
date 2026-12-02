import { OverlayTemplate, OverlayFigure, Coordinate, Bounding, LineAttrs } from 'klinecharts'
import { getRayLine } from './utils'

export const PITCHFORK_LEVELS = [
  { value: 0.5, color: '#089981', fill: 'rgba(8, 153, 129, 0.12)' },
  { value: 1, color: '#2962ff', fill: 'rgba(41, 98, 255, 0.12)' }
]
export type PitchforkVariant = 'pitchfork' | 'schiffPitchfork' | 'modifiedSchiffPitchfork' | 'insidePitchfork'
export interface PitchforkGeometry { legs: LineAttrs[]; median: LineAttrs | null; spine: LineAttrs | null; tines: Array<[LineAttrs, LineAttrs]> }

export function getPitchfork (c: Coordinate[], bounding: Bounding, variant: PitchforkVariant = 'pitchfork'): PitchforkGeometry {
  const g: PitchforkGeometry = { legs: [], median: null, spine: null, tines: [] }
  if (c.length < 2) return g
  const [p0, p1, p2] = c
  g.legs.push({ coordinates: [p0, p1] })
  if (!p2) return g
  g.legs.push({ coordinates: [p1, p2] })
  const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2
  const orig = variant === 'pitchfork' ? p0 : variant === 'schiffPitchfork' ? { x: p0.x, y: (p0.y + p1.y) / 2 } : { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }
  const tgt = variant === 'insidePitchfork' ? p2 : { x: mx, y: my }, dx = tgt.x - orig.x, dy = tgt.y - orig.y
  if (!dx && !dy) return g
  const ray = (x: number, y: number): LineAttrs => getRayLine([{ x, y }, { x: x + dx, y: y + dy }], bounding) as LineAttrs
  g.spine = ray(mx, my)
  g.median = variant === 'insidePitchfork' ? g.spine : { coordinates: [orig, g.spine.coordinates[1]] }
  for (const { value: v } of PITCHFORK_LEVELS) {
    g.tines.push([ray(mx + (p1.x - mx) * v, my + (p1.y - my) * v), ray(mx + (p2.x - mx) * v, my + (p2.y - my) * v)])
  }
  return g
}

const makePitchfork = (name: PitchforkVariant): OverlayTemplate => ({
  name, totalStep: 4, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
  createPointFigures: ({ coordinates, bounding }) => {
    const { legs, median, spine, tines } = getPitchfork(coordinates, bounding, name), figs: OverlayFigure[] = []
    if (spine && median) {
      let inner: [LineAttrs, LineAttrs] = [spine, spine]
      tines.forEach((outer, i) => {
        for (let s = 0; s < 2; s++) {
          const a = inner[s].coordinates, b = outer[s].coordinates
          figs.push({ type: 'polygon', ignoreEvent: true, attrs: { coordinates: [a[0], a[1], b[1], b[0]] }, styles: { style: 'fill', color: PITCHFORK_LEVELS[i].fill } })
        }
        inner = outer
      })
      legs.push(median)
      tines.forEach((pair, i) => figs.push({ type: 'line', attrs: pair, styles: { color: PITCHFORK_LEVELS[i].color } }))
    }
    figs.push({ type: 'line', attrs: legs, styles: { color: '#f23645' } })
    return figs
  }
})

export const pitchfork = makePitchfork('pitchfork')
export const schiffPitchfork = makePitchfork('schiffPitchfork')
export const modifiedSchiffPitchfork = makePitchfork('modifiedSchiffPitchfork')
export const insidePitchfork = makePitchfork('insidePitchfork')
