import { describe, expect, it, vi } from 'vitest'
import { alignSeriesToBars, CustomSeriesController } from './series'

describe('CustomSeriesController', () => {
  it('aligns auxiliary series points to bar timestamps', () => {
    const bars = [
      { timestamp: 1000, open: 1, high: 2, low: 1, close: 1.5 },
      { timestamp: 2000, open: 1.5, high: 2.5, low: 1.2, close: 2 },
      { timestamp: 3000, open: 2, high: 3, low: 1.8, close: 2.5 }
    ]
    const pts = new Map<number, number | null>([[1000, 0.01], [3000, -0.02]])
    expect(alignSeriesToBars(bars, pts)).toEqual([{ value: 0.01 }, {}, { value: -0.02 }])
  })

  it('creates, updates, and removes auxiliary series handles', () => {
    const createIndicator = vi.fn((_ind: any, _stack?: boolean, paneOpts?: any) => paneOpts?.id ?? 'pane_1')
    const overrideIndicator = vi.fn()
    const removeIndicator = vi.fn()
    const ctrl = new CustomSeriesController(() => ({ createIndicator, overrideIndicator, removeIndicator } as any))

    const handle = ctrl.addSeries({
      id: 'funding',
      name: 'Funding Rate',
      type: 'histogram',
      data: [{ timestamp: 1000, value: 0.01 }]
    })

    expect(handle).not.toBeNull()
    expect(ctrl.getSeries()).toEqual(['funding'])
    expect(createIndicator).toHaveBeenCalledTimes(1)

    handle!.update({ timestamp: 2000, value: 0.02 })
    handle!.setOptions({ color: '#00ff88' })
    expect(overrideIndicator).toHaveBeenCalledTimes(2)

    handle!.remove()
    expect(ctrl.getSeries()).toEqual([])
    expect(removeIndicator).toHaveBeenCalledTimes(1)
  })
})
