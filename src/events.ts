import type { KLineData } from 'klinecharts'
import type { AlertDeleteEvent, AlertMoveEvent } from './alerts'
import type { ChartType } from './chartType'
import type { StoredDrawing } from './persist'
import type { ReplayState } from './replay'
import type { OrderCancelEvent, OrderMoveEvent, PositionCloseEvent, PositionReverseEvent } from './trading'
import type { ChartIndicatorInfo, ChartSelection, Period, SymbolInfo } from './types'

export interface ChartCrosshairEvent {
  timestamp?: number
  price?: number
  dataIndex?: number
  bar?: KLineData
}

export interface ChartVisibleRangeEvent {
  from: number
  to: number
  fromTimestamp?: number
  toTimestamp?: number
}

export interface ChartPointerEvent {
  x: number
  y: number
  price?: number
  timestamp?: number
  dataIndex?: number
  bar?: KLineData
  paneId: string
}

export interface ChartBarUpdateEvent {
  bar: KLineData
  symbol: SymbolInfo
  period: Period
}

export interface ChartHistoryLoadedEvent {
  count: number
  symbol: SymbolInfo
  period: Period
}

export interface ChartIndicatorChangeEvent {
  indicators: ChartIndicatorInfo[]
}

export interface ChartEventMap {
  selection: ChartSelection
  theme: string
  drawings: StoredDrawing[]
  crosshair: ChartCrosshairEvent
  visibleRange: ChartVisibleRangeEvent
  click: ChartPointerEvent
  doubleClick: ChartPointerEvent
  barUpdate: ChartBarUpdateEvent
  historyLoaded: ChartHistoryLoadedEvent
  indicatorChange: ChartIndicatorChangeEvent
  chartTypeChange: ChartType
  replay: ReplayState
  orderMove: OrderMoveEvent
  orderCancel: OrderCancelEvent
  positionClose: PositionCloseEvent
  positionReverse: PositionReverseEvent
  alertMove: AlertMoveEvent
  alertDelete: AlertDeleteEvent
  dispose: void
}

export type ChartEventName = keyof ChartEventMap
export type ChartEventListener<K extends ChartEventName> = (payload: ChartEventMap[K]) => void

export class TypedEventEmitter<Events extends Record<string, any>> {
  private _map = new Map<keyof Events, Set<(payload: any) => void>>()

  on<K extends keyof Events> (event: K, listener: (payload: Events[K]) => void): () => void {
    let set = this._map.get(event)
    if (!set) {
      set = new Set()
      this._map.set(event, set)
    }
    set.add(listener)
    return () => {
      set?.delete(listener)
      if (set?.size === 0) this._map.delete(event)
    }
  }

  emit<K extends keyof Events> (event: K, payload: Events[K]): void {
    const set = this._map.get(event)
    if (!set || set.size === 0) return
    for (const fn of [...set]) {
      try {
        fn(payload)
      } catch (err) {
        console.error(`Chart '${String(event)}' listener failed`, err)
      }
    }
  }

  listenerCount (event: keyof Events): number {
    return this._map.get(event)?.size ?? 0
  }

  clear (): void {
    this._map.clear()
  }
}
