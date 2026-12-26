import { describe, expect, it, vi } from 'vitest'
import { matchesCombo } from './shortcuts'
import { createMemoryStorage, createScopedStorage, read, write } from './persist'
import { resolveTheme, themeToCanvasStyles, themeToCssVars } from './theme'
import { TradingOverlayController } from './trading'
import { MarksAndShapesController } from './marks'

describe('customization APIs', () => {
  it('matches keyboard shortcut combos accurately', () => {
    expect(matchesCombo({ key: 'k', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }, 'Mod+K')).toBe(true)
    expect(matchesCombo({ key: 'k', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false }, 'Mod+K')).toBe(true)
    expect(matchesCombo({ key: 'R', ctrlKey: false, metaKey: false, altKey: true, shiftKey: true }, 'Alt+Shift+R')).toBe(true)
    expect(matchesCombo({ key: 'f', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }, 'f')).toBe(true)
    expect(matchesCombo({ key: 'f', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }, 'f')).toBe(false)
  })

  it('isolates persisted keys with createScopedStorage', () => {
    const backing = createMemoryStorage()
    const chartA = createScopedStorage(backing, 'desk-a')
    const chartB = createScopedStorage(backing, 'desk-b')
    write('settings', { timezone: 'UTC' }, chartA)
    write('settings', { timezone: 'America/New_York' }, chartB)
    expect(read('settings', chartA)).toEqual({ timezone: 'UTC' })
    expect(read('settings', chartB)).toEqual({ timezone: 'America/New_York' })
  })

  it('maps typography, radius, and density tokens to CSS vars and canvas styles', () => {
    const theme = resolveTheme({
      label: 'Desk',
      base: 'dark',
      density: 'compact',
      typography: { fontFamily: 'Inter, sans-serif', monoFontFamily: 'JetBrains Mono', fontSize: 11 },
      radius: { sm: 2, md: 6, lg: '12px' }
    })
    const vars = themeToCssVars(theme)
    expect(vars['--klinecharts-pro-font-family']).toBe('Inter, sans-serif')
    expect(vars['--klinecharts-pro-mono-font-family']).toBe('JetBrains Mono')
    expect(vars['--klinecharts-pro-font-size']).toBe('11px')
    expect(vars['--klinecharts-pro-radius-sm']).toBe('2px')
    expect(vars['--klinecharts-pro-radius-lg']).toBe('12px')

    const canvas = themeToCanvasStyles(theme)
    expect(canvas.yAxis?.tickText?.family).toBe('JetBrains Mono')
    expect(canvas.yAxis?.tickText?.size).toBe(11)
  })

  it('supports beforeOrderMove snapping/rejection and position TP/SL/close/reverse', () => {
    const created: any[] = []
    const chart = {
      createOverlay: (o: any) => { created.push(o); return o.id },
      removeOverlay: () => {}
    }
    const onOrderMove = vi.fn()
    const onPositionClose = vi.fn()
    const onPositionReverse = vi.fn()

    const ctrl = new TradingOverlayController(() => chart as any, {
      onOrderMove,
      onOrderCancel: () => {},
      onPositionClose,
      onPositionReverse,
      beforeOrderMove: ({ price }) => price < 0 ? false : Math.round(price)
    })

    ctrl.setOrders([{ id: 'o1', side: 'buy', price: 100, lineStyle: 'dotted', lineWidth: 2 }])
    ctrl.setPositions([{ id: 'p1', side: 'long', entryPrice: 105, takeProfitPrice: 120, stopLossPrice: 95, closable: true, reversible: true }])

    const orderOverlay = created.find(o => o.id === 'hc_order_o1')
    orderOverlay.onPressedMoveEnd({ overlay: { points: [{ value: 102.7 }] } })
    expect(onOrderMove).toHaveBeenCalledWith({ order: expect.objectContaining({ id: 'o1', price: 103 }), price: 103 })

    // Rejected negative price does not emit
    orderOverlay.onPressedMoveEnd({ overlay: { points: [{ value: -5 }] } })
    expect(onOrderMove).toHaveBeenCalledTimes(1)

    // TP & SL lines created
    expect(created.some(o => o.id === 'hc_tp_p1')).toBe(true)
    expect(created.some(o => o.id === 'hc_sl_p1')).toBe(true)

    const posOverlay = created.find(o => o.id === 'hc_pos_p1')
    expect(posOverlay.onRightClick()).toBe(true)
    expect(onPositionClose).toHaveBeenCalledTimes(1)
    expect(posOverlay.onDoubleClick()).toBe(true)
    expect(onPositionReverse).toHaveBeenCalledTimes(1)
  })

  it('supports updateShape, getShapes, and clearShapes on MarksAndShapesController', () => {
    const overrideOverlay = vi.fn()
    const removeOverlay = vi.fn()
    const chart = {
      createOverlay: (o: any) => o.id,
      overrideOverlay,
      removeOverlay
    }
    const ctrl = new MarksAndShapesController(() => chart as any)
    const id = ctrl.createShape('horizontalStraightLine', { points: [{ value: 50 }] })
    expect(id).toBeTruthy()
    expect(ctrl.getShapes()).toHaveLength(1)

    expect(ctrl.updateShape(id!, { points: [{ value: 55 }], lock: true })).toBe(true)
    expect(overrideOverlay).toHaveBeenCalledTimes(1)
    expect(ctrl.getShapes()[0].points[0].value).toBe(55)
    expect(ctrl.getShapes()[0].lock).toBe(true)

    ctrl.clearShapes()
    expect(ctrl.getShapes()).toEqual([])
  })
})
