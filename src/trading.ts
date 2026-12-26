import type { Chart, Nullable } from 'klinecharts'
import type { TradingLineData } from './extension/tradingLine'

export const TRADING_GROUP_ID = 'hypecharts_trading'

export interface ChartOrder {
  id: string
  side: 'buy' | 'sell'
  price: number
  quantity?: number | string
  type?: 'limit' | 'stop' | 'tp' | 'sl'
  label?: string
  color?: string
  lineStyle?: 'solid' | 'dashed' | 'dotted'
  lineWidth?: number
  badgeAlign?: 'left' | 'right'
  tooltip?: string
  editable?: boolean
  cancellable?: boolean
}

export interface ChartPosition {
  id: string
  side: 'long' | 'short'
  entryPrice: number
  quantity?: number | string
  pnl?: number | string
  liquidationPrice?: number
  takeProfitPrice?: number
  stopLossPrice?: number
  label?: string
  color?: string
  badgeAlign?: 'left' | 'right'
  closable?: boolean
  reversible?: boolean
}

export interface OrderMoveEvent {
  order: ChartOrder
  price: number
}

export interface OrderCancelEvent {
  order: ChartOrder
}

export interface PositionCloseEvent {
  position: ChartPosition
}

export interface PositionReverseEvent {
  position: ChartPosition
}

/**
 * Optional validation/snapping hook invoked before an order drag commits.
 * Return `false` to reject and snap back, a `number` to override the target price,
 * or `true` / `undefined` to accept as-is. Supports async confirmation dialogs.
 */
export type BeforeOrderMoveHook = (event: OrderMoveEvent) => boolean | number | void | Promise<boolean | number | void>

const BUY_COLOR = '#26a69a'
const SELL_COLOR = '#ef5350'
const LIQ_COLOR = '#f59e0b'
const TP_COLOR = '#10b981'
const SL_COLOR = '#f43f5e'

export function formatOrderBadge (order: ChartOrder): string {
  if (order.label) return order.label
  const kind = (order.type ?? 'limit').toUpperCase()
  const side = order.side.toUpperCase()
  const qty = order.quantity !== undefined && order.quantity !== '' ? ` ${order.quantity}` : ''
  return `${kind} ${side}${qty}`
}

export function formatPositionBadge (position: ChartPosition): string {
  if (position.label) return position.label
  const side = position.side.toUpperCase()
  const qty = position.quantity !== undefined && position.quantity !== '' ? ` ${position.quantity}` : ''
  let pnl = ''
  if (typeof position.pnl === 'number' && Number.isFinite(position.pnl)) {
    pnl = ` ${position.pnl >= 0 ? '+' : ''}${position.pnl.toFixed(2)}`
  } else if (typeof position.pnl === 'string' && position.pnl.trim()) {
    pnl = ` ${position.pnl.trim()}`
  }
  return `${side}${qty}${pnl}`
}

export type TradingChartAdapter = Pick<Chart, 'createOverlay' | 'removeOverlay'>

/**
 * Manages host-owned order and position overlays inside `TRADING_GROUP_ID`.
 * Strictly isolated from user drawing persistence, object management, and undo/redo.
 */
export class TradingOverlayController {
  private _orders: ChartOrder[] = []
  private _positions: ChartPosition[] = []
  private _getChart: () => Nullable<TradingChartAdapter>
  private _onOrderMove: (event: OrderMoveEvent) => void
  private _onOrderCancel: (event: OrderCancelEvent) => void
  private _onPositionClose?: (event: PositionCloseEvent) => void
  private _onPositionReverse?: (event: PositionReverseEvent) => void
  private _beforeOrderMove?: BeforeOrderMoveHook

  constructor (
    getChart: () => Nullable<TradingChartAdapter>,
    callbacks: {
      onOrderMove: (event: OrderMoveEvent) => void
      onOrderCancel: (event: OrderCancelEvent) => void
      onPositionClose?: (event: PositionCloseEvent) => void
      onPositionReverse?: (event: PositionReverseEvent) => void
      beforeOrderMove?: BeforeOrderMoveHook
    }
  ) {
    this._getChart = getChart
    this._onOrderMove = callbacks.onOrderMove
    this._onOrderCancel = callbacks.onOrderCancel
    this._onPositionClose = callbacks.onPositionClose
    this._onPositionReverse = callbacks.onPositionReverse
    this._beforeOrderMove = callbacks.beforeOrderMove
  }

  setBeforeOrderMove (hook?: BeforeOrderMoveHook): void {
    this._beforeOrderMove = hook
  }

  getOrders (): ChartOrder[] {
    return this._orders.map(o => ({ ...o }))
  }

  getPositions (): ChartPosition[] {
    return this._positions.map(p => ({ ...p }))
  }

  setOrders (orders: ChartOrder[]): void {
    this._orders = orders.filter(o => o && typeof o.id === 'string' && Number.isFinite(o.price)).map(o => ({ ...o }))
    this.sync()
  }

  setPositions (positions: ChartPosition[]): void {
    this._positions = positions.filter(p => p && typeof p.id === 'string' && Number.isFinite(p.entryPrice)).map(p => ({ ...p }))
    this.sync()
  }

  clear (): void {
    this._orders = []
    this._positions = []
    this.sync()
  }

  private _handleOrderDrag (order: ChartOrder, rawPrice: number): void {
    const commit = (finalPrice: number) => {
      const updated: ChartOrder = { ...order, price: finalPrice }
      this._orders = this._orders.map(o => o.id === order.id ? updated : o)
      if (finalPrice !== rawPrice) this.sync()
      this._onOrderMove({ order: updated, price: finalPrice })
    }

    if (!this._beforeOrderMove) {
      commit(rawPrice)
      return
    }

    const applyDecision = (decision: boolean | number | void) => {
      if (decision === false) {
        this.sync()
        return
      }
      const nextPrice = typeof decision === 'number' && Number.isFinite(decision) ? decision : rawPrice
      commit(nextPrice)
    }

    try {
      const res = this._beforeOrderMove({ order: { ...order }, price: rawPrice })
      if (res && typeof (res as Promise<any>).then === 'function') {
        void (res as Promise<boolean | number | void>).then(applyDecision, () => { this.sync() })
      } else {
        applyDecision(res as boolean | number | void)
      }
    } catch {
      this.sync()
    }
  }

  sync (): void {
    const chart = this._getChart()
    if (!chart) return
    chart.removeOverlay({ groupId: TRADING_GROUP_ID })

    for (const order of this._orders) {
      const color = order.color ?? (order.side === 'buy' ? BUY_COLOR : SELL_COLOR)
      const extendData: TradingLineData = {
        text: formatOrderBadge(order),
        color,
        dashed: order.lineStyle ? order.lineStyle !== 'solid' : true,
        lineStyle: order.lineStyle ?? 'dashed',
        lineWidth: order.lineWidth,
        badgeAlign: order.badgeAlign,
        kind: 'order'
      }
      chart.createOverlay({
        name: 'tradingLine',
        id: `hc_order_${order.id}`,
        groupId: TRADING_GROUP_ID,
        lock: order.editable === false,
        points: [{ value: order.price }],
        extendData,
        styles: { yAxis: { color: '#ffffff', backgroundColor: color } } as any,
        onPressedMoveEnd: (evt: any) => {
          const nextPrice = evt?.overlay?.points?.[0]?.value
          if (typeof nextPrice === 'number' && Number.isFinite(nextPrice)) {
            this._handleOrderDrag(order, nextPrice)
          }
          return false
        },
        onRightClick: () => {
          if (order.cancellable !== false) {
            this._onOrderCancel({ order: { ...order } })
            return true
          }
          return false
        }
      }, 'candle_pane')
    }

    for (const pos of this._positions) {
      const color = pos.color ?? (pos.side === 'long' ? BUY_COLOR : SELL_COLOR)
      const entryData: TradingLineData = {
        text: formatPositionBadge(pos),
        color,
        dashed: false,
        lineStyle: 'solid',
        badgeAlign: pos.badgeAlign,
        kind: 'position'
      }
      chart.createOverlay({
        name: 'tradingLine',
        id: `hc_pos_${pos.id}`,
        groupId: TRADING_GROUP_ID,
        lock: true,
        points: [{ value: pos.entryPrice }],
        extendData: entryData,
        styles: { yAxis: { color: '#ffffff', backgroundColor: color } } as any,
        onRightClick: () => {
          if (pos.closable) {
            this._onPositionClose?.({ position: { ...pos } })
            return true
          }
          return false
        },
        onDoubleClick: () => {
          if (pos.reversible) {
            this._onPositionReverse?.({ position: { ...pos } })
            return true
          }
          return false
        }
      } as any, 'candle_pane')

      if (typeof pos.takeProfitPrice === 'number' && Number.isFinite(pos.takeProfitPrice)) {
        const tpData: TradingLineData = {
          text: `TP ${pos.side.toUpperCase()}`,
          color: TP_COLOR,
          dashed: true,
          lineStyle: 'dashed',
          badgeAlign: pos.badgeAlign,
          kind: 'tp'
        }
        chart.createOverlay({
          name: 'tradingLine',
          id: `hc_tp_${pos.id}`,
          groupId: TRADING_GROUP_ID,
          lock: true,
          points: [{ value: pos.takeProfitPrice }],
          extendData: tpData,
          styles: { yAxis: { color: '#ffffff', backgroundColor: TP_COLOR } } as any
        }, 'candle_pane')
      }

      if (typeof pos.stopLossPrice === 'number' && Number.isFinite(pos.stopLossPrice)) {
        const slData: TradingLineData = {
          text: `SL ${pos.side.toUpperCase()}`,
          color: SL_COLOR,
          dashed: true,
          lineStyle: 'dashed',
          badgeAlign: pos.badgeAlign,
          kind: 'sl'
        }
        chart.createOverlay({
          name: 'tradingLine',
          id: `hc_sl_${pos.id}`,
          groupId: TRADING_GROUP_ID,
          lock: true,
          points: [{ value: pos.stopLossPrice }],
          extendData: slData,
          styles: { yAxis: { color: '#ffffff', backgroundColor: SL_COLOR } } as any
        }, 'candle_pane')
      }

      if (typeof pos.liquidationPrice === 'number' && Number.isFinite(pos.liquidationPrice)) {
        const liqData: TradingLineData = {
          text: `LIQ ${pos.side.toUpperCase()}`,
          color: LIQ_COLOR,
          dashed: true,
          lineStyle: 'dashed',
          badgeAlign: pos.badgeAlign,
          kind: 'liquidation'
        }
        chart.createOverlay({
          name: 'tradingLine',
          id: `hc_liq_${pos.id}`,
          groupId: TRADING_GROUP_ID,
          lock: true,
          points: [{ value: pos.liquidationPrice }],
          extendData: liqData,
          styles: { yAxis: { color: '#111317', backgroundColor: LIQ_COLOR } } as any
        }, 'candle_pane')
      }
    }
  }
}
