import { describe, expect, it } from 'vitest'
import { anchoredVolumeProfile, anchoredVolumeProfileData, buildDerivedDrawingData } from './derived'
import { buildGhostCandles, forecast, ghostFeed, projection, projectionSectorPoints } from './projection'

const bounding = { width: 800, height: 400, left: 0, right: 800, top: 0, bottom: 400 }

describe('Projection tools', () => {
  it('renders forecast with fill zone, dashed target/entry lines, arrow, and badge', () => {
    const figs = forecast.createPointFigures!({
      coordinates: [{ x: 100, y: 250 }, { x: 220, y: 150 }],
      bounding,
      barSpace: { bar: 10, halfBar: 5, gapBar: 8, halfGapBar: 4 },
      precision: { price: 2, volume: 0 },
      overlay: {
        points: [
          { timestamp: 0, value: 100 },
          { timestamp: 12 * 3600_000, value: 115 }
        ]
      } as any
    } as any) as any[]
    expect(figs.some(f => f.type === 'rect')).toBe(true)
    expect(figs.some(f => f.type === 'text')).toBe(true)
    const textFig = figs.find(f => f.type === 'text')
    expect(textFig.attrs[0].text).toContain('+15.00 (+15.00%)')
  })

  it('generates deterministic ghostFeed candles ending cleanly at anchor 2', () => {
    const a = { x: 100, y: 250 }
    const b = { x: 260, y: 150 }
    const c1 = buildGhostCandles(a, b, 10)
    const c2 = buildGhostCandles(a, b, 10)
    expect(c1).toEqual(c2)
    expect(c1.length).toBeGreaterThanOrEqual(8)
    expect(c1[0].open).toBe(a.y)
    expect(c1[c1.length - 1].close).toBe(b.y)

    const figs = ghostFeed.createPointFigures!({
      coordinates: [a, b],
      bounding,
      barSpace: { bar: 10, halfBar: 5, gapBar: 8, halfGapBar: 4 },
      overlay: {} as any
    } as any) as any[]
    expect(figs.some(f => f.type === 'rect')).toBe(true)
  })

  it('builds projection sector polygon starting at origin and spanning anchor 2 to anchor 3', () => {
    const a = { x: 100, y: 200 }
    const b = { x: 200, y: 200 }
    const c = { x: 100, y: 100 }
    const pts = projectionSectorPoints(a, b, c, 10)
    expect(pts[0]).toEqual(a)
    expect(pts[1].x).toBeCloseTo(b.x, 4)
    expect(pts[1].y).toBeCloseTo(b.y, 4)
    expect(pts[pts.length - 1].x).toBeCloseTo(c.x, 4)
    expect(pts[pts.length - 1].y).toBeCloseTo(c.y, 4)

    const figs = projection.createPointFigures!({ coordinates: [a, b, c], bounding, overlay: {} as any } as any) as any[]
    expect(figs).toHaveLength(1)
    expect(figs[0].type).toBe('polygon')
  })
})

describe('Anchored Volume Profile', () => {
  const bars = Array.from({ length: 10 }, (_, i) => ({
    timestamp: i * 60_000,
    open: 100 + i,
    high: 105 + i,
    low: 98 + i,
    close: 102 + i,
    volume: (i + 1) * 10
  }))

  it('computes volume profile from anchor bar through the latest bar', () => {
    const data = anchoredVolumeProfileData(bars, { timestamp: 4 * 60_000 })
    expect(data.endIndex).toBe(9)
    expect(data.profile?.length).toBeGreaterThan(0)
    expect(data.maxVolume).toBeGreaterThan(0)
    expect(buildDerivedDrawingData('anchoredVolumeProfile', bars, [{ timestamp: 4 * 60_000 }])).toEqual(data)

    const xAxis = { convertToPixel: (idx: number) => idx * 20 }
    const yAxis = { convertToPixel: (val: number) => 400 - val }
    const figs = anchoredVolumeProfile.createPointFigures!({
      coordinates: [{ x: 80, y: 200 }],
      bounding,
      xAxis,
      yAxis,
      overlay: { extendData: data } as any
    } as any) as any[]
    expect(figs.filter(f => f.type === 'rect').length).toBeGreaterThan(0)
    expect(figs.filter(f => f.type === 'line').length).toBeGreaterThanOrEqual(2)
  })
})
