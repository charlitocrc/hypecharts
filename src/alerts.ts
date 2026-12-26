import type { Chart, Nullable } from 'klinecharts'
import type { TradingLineData } from './extension/tradingLine'

export const ALERTS_GROUP_ID = 'hypecharts_alerts'

export interface ChartAlert {
  id: string
  price: number
  label?: string
  color?: string
  condition?: 'above' | 'below' | 'cross'
  editable?: boolean
  deletable?: boolean
  active?: boolean
}

export interface AlertMoveEvent {
  alert: ChartAlert
  price: number
}

export interface AlertDeleteEvent {
  alert: ChartAlert
}

const DEFAULT_ALERT_COLOR = '#f59e0b'
const INACTIVE_ALERT_COLOR = '#64748b'

export function formatAlertBadge (alert: ChartAlert): string {
  if (alert.label) return alert.label
  const cond = alert.condition === 'above' ? '▲' : alert.condition === 'below' ? '▼' : '◆'
  return `ALERT ${cond} ${alert.price}`
}

export type AlertsChartAdapter = Pick<Chart, 'createOverlay' | 'removeOverlay'>

/**
 * Manages host-owned price alert overlays inside `ALERTS_GROUP_ID`.
 * Strictly isolated from user drawing persistence, object management, and undo/redo.
 */
export class AlertsOverlayController {
  private _alerts: ChartAlert[] = []
  private _getChart: () => Nullable<AlertsChartAdapter>
  private _onAlertMove: (event: AlertMoveEvent) => void
  private _onAlertDelete: (event: AlertDeleteEvent) => void

  constructor (
    getChart: () => Nullable<AlertsChartAdapter>,
    callbacks: {
      onAlertMove: (event: AlertMoveEvent) => void
      onAlertDelete: (event: AlertDeleteEvent) => void
    }
  ) {
    this._getChart = getChart
    this._onAlertMove = callbacks.onAlertMove
    this._onAlertDelete = callbacks.onAlertDelete
  }

  getAlerts (): ChartAlert[] {
    return this._alerts.map(a => ({ ...a }))
  }

  setAlerts (alerts: ChartAlert[]): void {
    this._alerts = alerts
      .filter(a => a && typeof a.id === 'string' && Number.isFinite(a.price))
      .map(a => ({ ...a }))
    this.sync()
  }

  clear (): void {
    this._alerts = []
    this.sync()
  }

  sync (): void {
    const chart = this._getChart()
    if (!chart) return
    chart.removeOverlay({ groupId: ALERTS_GROUP_ID })

    for (const alert of this._alerts) {
      const color = alert.color ?? (alert.active === false ? INACTIVE_ALERT_COLOR : DEFAULT_ALERT_COLOR)
      const extendData: TradingLineData = {
        text: formatAlertBadge(alert),
        color,
        dashed: true,
        lineStyle: 'dotted',
        lineWidth: 1.5,
        kind: 'alert'
      }
      chart.createOverlay({
        name: 'tradingLine',
        id: `hc_alert_${alert.id}`,
        groupId: ALERTS_GROUP_ID,
        lock: alert.editable === false,
        points: [{ value: alert.price }],
        extendData,
        styles: { yAxis: { color: '#111317', backgroundColor: color } } as any,
        onPressedMoveEnd: (evt: any) => {
          const nextPrice = evt?.overlay?.points?.[0]?.value
          if (typeof nextPrice === 'number' && Number.isFinite(nextPrice)) {
            const updated: ChartAlert = { ...alert, price: nextPrice }
            this._alerts = this._alerts.map(a => a.id === alert.id ? updated : a)
            this._onAlertMove({ alert: updated, price: nextPrice })
          }
          return false
        },
        onRightClick: () => {
          if (alert.deletable !== false) {
            this._onAlertDelete({ alert: { ...alert } })
            return true
          }
          return false
        }
      }, 'candle_pane')
    }
  }
}
