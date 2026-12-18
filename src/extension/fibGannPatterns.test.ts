import { describe, expect, it } from 'vitest'
import {
  fibSpeedResistanceArcs,
  fibWedge,
  GANN_FAN_RATIOS,
  gannFan,
  gannSquare,
  gannSquareFixed,
  pitchfan,
  trendBasedFibTime,
  trendBasedFibTimeXs
} from './fibGann'
import {
  cyclicLines,
  cyclicLineXs,
  cypherPattern,
  elliottCorrection,
  elliottDoubleCombo,
  elliottImpulse,
  elliottTriangle,
  elliottTripleCombo,
  sineLine,
  sineWavePoints,
  timeCycles
} from './patterns'

const bounding = { width: 800, height: 400, left: 0, right: 800, top: 0, bottom: 400 }
const render = (tpl: { createPointFigures?: any }, coordinates: Array<{ x: number; y: number }>, extendData?: any) =>
  tpl.createPointFigures({ coordinates, bounding, overlay: { extendData } }) as any[]

describe('Fibonacci & Gann tools', () => {
  it('projects trendBasedFibTime vertical lines from anchor C using A->B interval', () => {
    expect(trendBasedFibTimeXs(100, 150, 200, [0, 1, 2])).toEqual([
      { x: 200, level: 0 },
      { x: 250, level: 1 },
      { x: 300, level: 2 }
    ])
    const figs = render(trendBasedFibTime, [{ x: 100, y: 100 }, { x: 150, y: 100 }, { x: 200, y: 100 }], { levels: [0, 1] })
    expect(figs.filter(f => f.type === 'line')).toHaveLength(3) // connector + 2 vertical lines
    expect(figs.filter(f => f.type === 'text')).toHaveLength(2)
  })

  it('renders fibSpeedResistanceArcs centered on anchor 2 and fibWedge between two rays', () => {
    const arcs = render(fibSpeedResistanceArcs, [{ x: 100, y: 200 }, { x: 200, y: 200 }], { levels: [0.5, 1] })
    expect(arcs.filter(f => f.type === 'line')).toHaveLength(3) // base + 2 arcs
    expect(arcs.filter(f => f.type === 'text')).toHaveLength(2)

    const wedge = render(fibWedge, [{ x: 100, y: 200 }, { x: 200, y: 200 }, { x: 200, y: 100 }], { levels: [0.5, 1] })
    expect(wedge.filter(f => f.type === 'line')).toHaveLength(4) // 2 rays + 2 arcs
  })

  it('renders pitchfan median and symmetric fan rays with shaded polygons', () => {
    const figs = render(pitchfan, [{ x: 100, y: 300 }, { x: 200, y: 100 }, { x: 250, y: 200 }])
    expect(figs.filter(f => f.type === 'polygon')).toHaveLength(8) // 4 levels x 2 sides
    expect(figs.filter(f => f.type === 'line').length).toBeGreaterThanOrEqual(10)
  })

  it('enforces square aspect on gannSquareFixed and preserves free aspect on gannSquare', () => {
    const fixed = render(gannSquareFixed, [{ x: 100, y: 100 }, { x: 220, y: 150 }])
    const fixedCorners = fixed[0].attrs.coordinates
    expect(Math.abs(fixedCorners[2].x - fixedCorners[0].x)).toBe(120)
    expect(Math.abs(fixedCorners[2].y - fixedCorners[0].y)).toBe(120)

    const free = render(gannSquare, [{ x: 100, y: 100 }, { x: 220, y: 150 }])
    const freeCorners = free[0].attrs.coordinates
    expect(Math.abs(freeCorners[2].x - freeCorners[0].x)).toBe(120)
    expect(Math.abs(freeCorners[2].y - freeCorners[0].y)).toBe(50)
  })

  it('renders all 9 Gann Fan ratio rays and labels', () => {
    const figs = render(gannFan, [{ x: 100, y: 300 }, { x: 200, y: 200 }])
    expect(figs.filter(f => f.type === 'line')).toHaveLength(GANN_FAN_RATIOS.length)
    expect(figs.filter(f => f.type === 'text').map(f => f.attrs.text)).toEqual(GANN_FAN_RATIOS.map(r => r.label))
  })
})

describe('Patterns, Elliott Waves & Cycles', () => {
  it('renders cypherPattern with XABCD labels, two filled triangles, and dashed diagonals', () => {
    const pts = [
      { x: 50, y: 200 }, { x: 100, y: 100 }, { x: 150, y: 160 }, { x: 200, y: 80 }, { x: 250, y: 170 }
    ]
    const figs = render(cypherPattern, pts)
    expect(figs[0].attrs).toHaveLength(2) // 2 shaded triangles
    expect(figs[2].attrs).toHaveLength(4) // 4 dashed diagonals
    expect(figs[3].attrs.map((a: any) => a.text)).toEqual(['(X)', '(A)', '(B)', '(C)', '(D)'])
  })

  it('labels all 5 Elliott Wave variants accurately', () => {
    const pts6 = Array.from({ length: 6 }, (_, i) => ({ x: i * 40, y: i % 2 ? 100 : 200 }))
    const pts4 = pts6.slice(0, 4)
    expect(render(elliottImpulse, pts6)[1].attrs.map((a: any) => a.text)).toEqual(['(0)', '(1)', '(2)', '(3)', '(4)', '(5)'])
    expect(render(elliottCorrection, pts4)[1].attrs.map((a: any) => a.text)).toEqual(['(0)', '(A)', '(B)', '(C)'])
    expect(render(elliottTriangle, pts6)[1].attrs.map((a: any) => a.text)).toEqual(['(0)', '(A)', '(B)', '(C)', '(D)', '(E)'])
    expect(render(elliottDoubleCombo, pts4)[1].attrs.map((a: any) => a.text)).toEqual(['(0)', '(W)', '(X)', '(Y)'])
    expect(render(elliottTripleCombo, pts6)[1].attrs.map((a: any) => a.text)).toEqual(['(0)', '(W)', '(X)', '(Y)', '(X)', '(Z)'])
  })

  it('repeats cyclicLines and timeCycles across the viewport', () => {
    expect(cyclicLineXs(100, 200, 800)).toEqual([100, 300, 500, 700])
    const lines = render(cyclicLines, [{ x: 100, y: 100 }, { x: 300, y: 100 }])
    expect(lines[0].attrs).toHaveLength(4)

    const cycles = render(timeCycles, [{ x: 100, y: 100 }, { x: 300, y: 100 }])
    expect(cycles[0].type).toBe('arc')
    expect(cycles[0].attrs.length).toBeGreaterThanOrEqual(4)
  })

  it('samples sineLine passing through both anchor points', () => {
    const a = { x: 100, y: 100 }
    const b = { x: 200, y: 200 }
    const pts = sineWavePoints(a, b, 800)
    expect(pts.length).toBeGreaterThan(50)
    const atA = pts.find(p => Math.abs(p.x - a.x) < 1)!
    const atB = pts.find(p => Math.abs(p.x - b.x) < 1)!
    expect(atA.y).toBeCloseTo(a.y, 1)
    expect(atB.y).toBeCloseTo(b.y, 1)
    expect(render(sineLine, [a, b])).toHaveLength(1)
  })
})
