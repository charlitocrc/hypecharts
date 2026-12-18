import { describe, expect, it } from 'vitest'
import {
  crossLine,
  disjointChannel,
  flatTopBottom,
  getDisjointChannelSecondLine,
  getFlatTopBottomSecondLine,
  getParallelChannelSecondLine,
  getTrendAngle,
  parallelChannel,
  trendAngle
} from './lines'

const bounding = { width: 800, height: 400, left: 0, right: 800, top: 0, bottom: 400 }

const render = (tpl: { createPointFigures?: any }, coordinates: Array<{ x: number; y: number }>, extendData?: any) =>
  tpl.createPointFigures({ coordinates, bounding, overlay: { extendData } }) as any[]

describe('trendAngle', () => {
  it('computes upward and downward angles with clockwise canvas arcs', () => {
    const up = getTrendAngle({ x: 100, y: 200 }, { x: 200, y: 100 })
    expect(up.degrees).toBeCloseTo(45)
    expect(up.startAngle).toBeCloseTo(-Math.PI / 4)
    expect(up.endAngle).toBe(0)

    const down = getTrendAngle({ x: 100, y: 100 }, { x: 200, y: 200 })
    expect(down.degrees).toBeCloseTo(-45)
    expect(down.startAngle).toBe(0)
    expect(down.endAngle).toBeCloseTo(Math.PI / 4)
  })

  it('renders trend line, dashed horizontal reference, arc, and degree label', () => {
    const figs = render(trendAngle, [{ x: 100, y: 200 }, { x: 200, y: 100 }])
    expect(figs.map(f => f.type)).toEqual(['line', 'line', 'arc', 'text'])
    expect(figs[3].attrs.text).toBe('45°')
  })
})

describe('crossLine', () => {
  it('spans full viewport width and height through the anchor', () => {
    const figs = render(crossLine, [{ x: 250, y: 120 }])
    expect(figs).toHaveLength(1)
    expect(figs[0].attrs).toEqual([
      { coordinates: [{ x: 0, y: 120 }, { x: 800, y: 120 }] },
      { coordinates: [{ x: 250, y: 0 }, { x: 250, y: 400 }] }
    ])
  })
})

describe('channels (parallelChannel, flatTopBottom, disjointChannel)', () => {
  const a = { x: 100, y: 200 }
  const b = { x: 300, y: 100 }
  const c = { x: 200, y: 250 }

  it('computes parallelChannel second line shifted vertically to pass through anchor 3', () => {
    const [s0, s1] = getParallelChannelSecondLine(a, b, c)
    // On base line at x=200, y=150; c.y=250 => dy=+100
    expect(s0).toEqual({ x: 100, y: 300 })
    expect(s1).toEqual({ x: 300, y: 200 })
  })

  it('computes flatTopBottom second line horizontally across the base x-span', () => {
    expect(getFlatTopBottomSecondLine(a, b, c)).toEqual([{ x: 100, y: 250 }, { x: 300, y: 250 }])
  })

  it('computes disjointChannel second line with negated slope through anchor 3', () => {
    // Base slope k = (100 - 200) / (300 - 100) = -0.5; opposite slope = +0.5 through (200, 250)
    const [s0, s1] = getDisjointChannelSecondLine(a, b, c)
    expect(s0).toEqual({ x: 100, y: 200 })
    expect(s1).toEqual({ x: 300, y: 300 })
  })

  it('renders fill polygon, outer lines, dashed midline, and supports extendLeft/extendRight', () => {
    for (const tpl of [parallelChannel, flatTopBottom, disjointChannel]) {
      expect(render(tpl, [a, b])).toHaveLength(1)
      const figs = render(tpl, [a, b, c])
      expect(figs.map(f => f.type)).toEqual(['polygon', 'line', 'line'])
      expect(figs[0].ignoreEvent).toBe(true)
      expect(figs[2].styles).toEqual({ style: 'dashed' })

      const extended = render(tpl, [a, b, c], { extendLeft: true, extendRight: true })
      const [firstLine, secondLine] = extended[1].attrs
      expect(firstLine.coordinates[0].x).toBe(0)
      expect(firstLine.coordinates[1].x).toBe(800)
      expect(secondLine.coordinates[0].x).toBe(0)
      expect(secondLine.coordinates[1].x).toBe(800)
    }
  })
})
