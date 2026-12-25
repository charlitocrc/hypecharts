import { describe, expect, it } from 'vitest'
import {
  TRADING_GROUP_ID,
  TradingOverlayController,
  formatOrderBadge,
  formatPositionBadge,
  type ChartOrder,
  type ChartPosition,
  type OrderCancelEvent,
  type OrderMoveEvent,
  type TradingChartAdapter
} from './trading'

function createMockChart () {
  const overlays: any[] = []
  const removed: any[] = []
  const adapter: TradingChartAdapter = {
    createOverlay (value: any) {
      overlays.push(value)
      return value.id ?? null
    },
    removeOverlay (filter: any) {
      removed.push(filter)
      if (filter?.groupId) {
        for (let i = overlays.length - 1; i >= 0; i--) {
          if (overlays[i].groupId === filter.groupId) overlays.splice(i, 1)
        }
      }
    }
  }
  return { adapter, overlays, removed }
}

describe('TradingOverlayController', () => {
  it('formats default order and position badges cleanly', () => {
    expect(formatOrderBadge({ id: '1', side: 'buy', price: 60000, quantity: 0.5, type: 'limit' })).toBe('LIMIT BUY 0.5')
    expect(formatOrderBadge({ id: '2', side: 'sell', price: 65000, label: 'Take Profit' })).toBe('Take Profit')
    expect(formatPositionBadge({ id: 'p1', side: 'long', entryPrice: 61000, quantity: 1, pnl: 250.5 })).toBe('LONG 1 +250.50')
    expect(formatPositionBadge({ id: 'p2', side: 'short', entryPrice: 62000, pnl: '-42.00' })).toBe('SHORT -42.00')
  })

  it('isolates host-owned orders and positions into TRADING_GROUP_ID', () => {
    const mock = createMockChart()
    const moves: OrderMoveEvent[] = []
    const cancels: OrderCancelEvent[] = []
    const ctrl = new TradingOverlayController(() => mock.adapter, {
      onOrderMove: e => moves.push(e),
      onOrderCancel: e => cancels.push(e)
    })

    const orders: ChartOrder[] = [{ id: 'o1', side: 'buy', price: 50000, quantity: 0.25, editable: true }]
    const positions: ChartPosition[] = [{ id: 'p1', side: 'long', entryPrice: 51000, liquidationPrice: 45000 }]
    ctrl.setOrders(orders)
    ctrl.setPositions(positions)

    expect(mock.overlays).toHaveLength(3)
    expect(mock.overlays.every(o => o.groupId === TRADING_GROUP_ID)).toBe(true)
    expect(mock.overlays.map(o => o.id)).toEqual(['hc_order_o1', 'hc_pos_p1', 'hc_liq_p1'])

    // Simulate dragging the editable order to a new price
    const orderOverlay = mock.overlays[0]
    orderOverlay.onPressedMoveEnd({ overlay: { points: [{ value: 49500 }] } })
    expect(moves).toHaveLength(1)
    expect(moves[0].price).toBe(49500)
    expect(ctrl.getOrders()[0].price).toBe(49500)

    // Simulate right-click cancel
    expect(orderOverlay.onRightClick()).toBe(true)
    expect(cancels).toHaveLength(1)
    expect(cancels[0].order.id).toBe('o1')

    ctrl.clear()
    expect(mock.overlays).toHaveLength(0)
    expect(ctrl.getOrders()).toEqual([])
    expect(ctrl.getPositions()).toEqual([])
  })
})
