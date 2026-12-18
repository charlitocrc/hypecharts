import { describe, expect, it } from 'vitest'
import {
  arc,
  arrowMarkDown,
  arrowMarker,
  arrowMarkerPolygon,
  arrowMarkUp,
  cubicBezierPoints,
  curve,
  doubleCurve,
  quadBezierPoints,
  rotatedRect,
  rotatedRectCorners
} from './arrowsShapes'
import { comment, flagMark, parseTableRows, pin, priceNote, signpost, table, TEXT_TOOLS } from './annotation'

const bounding = { width: 800, height: 400, left: 0, right: 800, top: 0, bottom: 400 }
const render = (tpl: { createPointFigures?: any }, coordinates: Array<{ x: number; y: number }>, extendData?: any, points?: any[]) =>
  tpl.createPointFigures({
    coordinates,
    bounding,
    precision: { price: 2, volume: 0 },
    overlay: { extendData, points: points ?? [] }
  }) as any[]

describe('Arrows & Shapes', () => {
  it('builds a 7-vertex filled arrowMarker polygon ending at the tip', () => {
    const poly = arrowMarkerPolygon({ x: 100, y: 200 }, { x: 200, y: 200 })
    expect(poly).toHaveLength(7)
    expect(poly[3]).toEqual({ x: 200, y: 200 })
    expect(render(arrowMarker, [{ x: 100, y: 200 }, { x: 200, y: 200 }])[0].type).toBe('polygon')
  })

  it('renders upward green and downward red arrow marks', () => {
    const up = render(arrowMarkUp, [{ x: 150, y: 200 }])
    const down = render(arrowMarkDown, [{ x: 150, y: 200 }])
    expect(up[0].styles.color).toBe('#089981')
    expect(down[0].styles.color).toBe('#f23645')
  })

  it('computes orthogonal corners for rotatedRect', () => {
    const corners = rotatedRectCorners({ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 150, y: 160 })
    expect(corners).toEqual([
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 160 },
      { x: 100, y: 160 }
    ])
    expect(render(rotatedRect, [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 150, y: 160 }])[0].type).toBe('polygon')
  })

  it('samples arc, curve, and doubleCurve smoothly through endpoints', () => {
    const q = quadBezierPoints({ x: 0, y: 100 }, { x: 50, y: 0 }, { x: 100, y: 100 }, 16)
    expect(q[0]).toEqual({ x: 0, y: 100 })
    expect(q[q.length - 1]).toEqual({ x: 100, y: 100 })

    const c = cubicBezierPoints({ x: 0, y: 100 }, { x: 30, y: 0 }, { x: 70, y: 200 }, { x: 100, y: 100 }, 16)
    expect(c[0]).toEqual({ x: 0, y: 100 })
    expect(c[c.length - 1]).toEqual({ x: 100, y: 100 })

    expect(render(arc, [{ x: 0, y: 100 }, { x: 100, y: 100 }, { x: 50, y: 40 }])).toHaveLength(2)
    expect(render(curve, [{ x: 0, y: 100 }, { x: 100, y: 100 }, { x: 50, y: 40 }])).toHaveLength(1)
    expect(render(doubleCurve, [{ x: 0, y: 100 }, { x: 100, y: 100 }, { x: 30, y: 20 }, { x: 70, y: 180 }])).toHaveLength(1)
  })
})

describe('Text & Notes annotations', () => {
  it('parses pipe-delimited table rows and renders grid cells', () => {
    expect(parseTableRows('A | B\n1 | 2')).toEqual([['A', 'B'], ['1', '2']])
    const figs = render(table, [{ x: 100, y: 100 }], { text: 'Price | Action\n65000 | Long' })
    expect(figs.filter(f => f.type === 'text')).toHaveLength(4)
  })

  it('renders priceNote, pin, comment, signpost, and flagMark', () => {
    expect(TEXT_TOOLS.has('priceNote')).toBe(true)
    expect(TEXT_TOOLS.has('table')).toBe(true)
    const pn = render(priceNote, [{ x: 100, y: 200 }, { x: 180, y: 140 }], { text: 'Breakout' }, [{ value: 123.45 }])
    expect(pn.some(f => f.type === 'text' && f.attrs[0].text === '123.45')).toBe(true)
    expect(render(pin, [{ x: 100, y: 200 }], { text: 'Entry' }).length).toBeGreaterThanOrEqual(4)
    expect(render(comment, [{ x: 100, y: 200 }], { text: 'Nice' }).length).toBeGreaterThanOrEqual(3)
    expect(render(signpost, [{ x: 100, y: 200 }]).length).toBeGreaterThanOrEqual(3)
    expect(render(flagMark, [{ x: 100, y: 200 }])).toHaveLength(2)
  })
})
