import { describe, expect, it, vi } from 'vitest'
import { createChartSyncGroup } from './multiChart'
import { toPlotStyles, type StoredDrawing } from './persist'
import { diffPlotStyles, parseGuideLevels, plotDefaults } from './widget/indicator-setting-modal/model'
import { guideLines } from './indicator/math'

describe('IND-003: Ichimoku cloud & guide-level customization', () => {
  it('exposes an editable Cloud plot for ICHIMOKU with 14% default opacity', () => {
    const plots = plotDefaults({ name: 'ICHIMOKU', figures: [{ key: 'conversion', title: 'Conv: ', type: 'line' }] }, {}, [])
    const cloud = plots.find(p => p.key === 'cloud')
    expect(cloud).toMatchObject({ key: 'cloud', title: 'Cloud', bar: true, upColor: '#26a69a', downColor: '#ef5350', opacity: 14, visible: true })

    const modified = plots.map(p => p.key === 'cloud' ? { ...p, upColor: '#00ff66', opacity: 30 } : p)
    const diff = diffPlotStyles(plots, modified)
    expect(diff?.cloud).toEqual({ upColor: '#00ff66', opacity: 30 })
  })

  it('parses and persists custom guide levels and honors them in guideLines draw', () => {
    expect(parseGuideLevels('30, 70')).toEqual([30, 70])
    expect(parseGuideLevels('-20; -50; -80')).toEqual([-20, -50, -80])
    expect(parseGuideLevels('abc')).toBeNull()

    const cleaned = toPlotStyles({ guides: { levels: [30, 70], color: '#ff9800', opacity: 60 } })
    expect(cleaned?.guides).toEqual({ levels: [30, 70], color: '#ff9800', opacity: 60 })

    const ys: number[] = []
    const ctx = {
      globalAlpha: 1, lineWidth: 1, strokeStyle: '',
      setLineDash: vi.fn(), beginPath: vi.fn(),
      moveTo: (_x: number, y: number) => ys.push(y),
      lineTo: vi.fn(), stroke: vi.fn()
    } as any
    const draw = guideLines([20, 80])
    draw({
      ctx,
      bounding: { width: 400, height: 200, left: 0, right: 400, top: 0, bottom: 200 },
      defaultStyles: { lines: [{ color: '#888' }] } as any,
      indicator: { styles: { plots: { guides: { levels: [30, 70] } } } } as any,
      yAxis: { convertToPixel: (v: number) => v } as any
    } as any)
    expect(ys).toEqual([30.5, 70.5])
  })
})

describe('WORK-002: multi-chart drawing sync', () => {
  const makeMockChart = (ticker: string, initialDrawings: StoredDrawing[] = []) => {
    let drawings = [...initialDrawings]
    const drawListeners = new Set<(d: StoredDrawing[]) => void>()
    const setDrawingsSpy = vi.fn((next: StoredDrawing[]) => { drawings = next })
    const core = {
      subscribeAction: vi.fn(),
      unsubscribeAction: vi.fn(),
      getDataList: () => [],
      getSize: () => ({ width: 500, height: 300 })
    }
    const chart: any = {
      getChart: () => core,
      getSelection: () => ({
        symbol: { exchange: 'BINANCE', market: 'crypto', ticker },
        period: { multiplier: 15, timespan: 'minute', text: '15m' },
        loading: false, dataReady: true, timeBased: true
      }),
      subscribeSelectionChange: () => () => {},
      subscribeDispose: () => () => {},
      getDrawings: () => drawings,
      setDrawings: setDrawingsSpy,
      subscribeDrawingsChange: (fn: (d: StoredDrawing[]) => void) => {
        drawListeners.add(fn)
        return () => { drawListeners.delete(fn) }
      },
      emitDrawings: (next: StoredDrawing[]) => {
        drawings = next
        drawListeners.forEach(fn => fn(next))
      }
    }
    return { chart, setDrawingsSpy }
  }

  it('syncs drawings across same-symbol panes and skips different-symbol panes', () => {
    const group = createChartSyncGroup({ drawings: true })
    const btc1 = makeMockChart('BTCUSDT')
    const btc2 = makeMockChart('BTCUSDT')
    const eth1 = makeMockChart('ETHUSDT')
    group.add(btc1.chart)
    group.add(btc2.chart)
    group.add(eth1.chart)

    const sample: StoredDrawing[] = [{ name: 'horizontalStraightLine', points: [{ timestamp: 1000, value: 65000 }] }]
    btc1.chart.emitDrawings(sample)

    expect(btc2.setDrawingsSpy).toHaveBeenCalledWith(sample)
    expect(eth1.setDrawingsSpy).not.toHaveBeenCalled()
    group.destroy()
  })
})
