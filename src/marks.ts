import type { Chart, Nullable } from 'klinecharts'
import type { ChartMarkRenderData } from './extension/chartMark'

export const MARKS_GROUP_ID = 'hypecharts_marks'
export const SHAPES_GROUP_ID = 'hypecharts_shapes'

export interface ChartMark {
  id: string
  timestamp: number
  price: number
  label?: string
  color?: string
  textColor?: string
  shape?: 'circle' | 'arrowUp' | 'arrowDown' | 'square' | 'flag'
  size?: number
  tooltip?: string
  onClick?: (mark: ChartMark) => void
}

export interface ChartShapePoint {
  timestamp?: number
  dataIndex?: number
  value?: number
}

export interface ChartShapeOptions {
  id?: string
  points: ChartShapePoint[]
  styles?: Record<string, any>
  extendData?: any
  lock?: boolean
  visible?: boolean
  paneId?: string
}

export interface ChartShapeRecord {
  id: string
  name: string
  points: ChartShapePoint[]
  styles?: Record<string, any>
  extendData?: any
  lock: boolean
  visible: boolean
  paneId: string
}

export type MarksChartAdapter = Pick<Chart, 'createOverlay' | 'removeOverlay'> & {
  overrideOverlay?: Chart['overrideOverlay']
}

/**
 * Manages host-owned candle marks (`setMarks`) and programmatic shapes (`createShape`).
 * Isolated from user drawing persistence, object management, and undo/redo.
 */
export class MarksAndShapesController {
  private _marks: ChartMark[] = []
  private _shapes = new Map<string, ChartShapeRecord>()
  private _shapeSeq = 0
  private _getChart: () => Nullable<MarksChartAdapter>

  constructor (getChart: () => Nullable<MarksChartAdapter>) {
    this._getChart = getChart
  }

  getMarks (): ChartMark[] {
    return this._marks.map(m => ({ ...m }))
  }

  setMarks (marks: ChartMark[]): void {
    this._marks = marks
      .filter(m => m && typeof m.id === 'string' && Number.isFinite(m.timestamp) && Number.isFinite(m.price))
      .map(m => ({ ...m }))
    this.syncMarks()
  }

  clearMarks (): void {
    this._marks = []
    this.syncMarks()
  }

  syncMarks (): void {
    const chart = this._getChart()
    if (!chart) return
    chart.removeOverlay({ groupId: MARKS_GROUP_ID })

    for (const mark of this._marks) {
      const extendData: ChartMarkRenderData = {
        label: mark.label ?? '',
        color: mark.color ?? (mark.shape === 'arrowUp' ? '#26a69a' : mark.shape === 'arrowDown' ? '#ef5350' : '#2962ff'),
        textColor: mark.textColor ?? '#ffffff',
        shape: mark.shape ?? 'circle',
        size: mark.size
      }
      chart.createOverlay({
        name: 'chartMark',
        id: `hc_mark_${mark.id}`,
        groupId: MARKS_GROUP_ID,
        lock: true,
        points: [{ timestamp: mark.timestamp, value: mark.price }],
        extendData,
        onClick: () => {
          mark.onClick?.({ ...mark })
          return false
        }
      }, 'candle_pane')
    }
  }

  createShape (name: string, options: ChartShapeOptions): string | null {
    const chart = this._getChart()
    if (!chart || !name.trim() || !options.points.length) return null
    const id = options.id ?? `hc_shape_${++this._shapeSeq}`
    const paneId = options.paneId ?? 'candle_pane'
    const record: ChartShapeRecord = {
      id,
      name: name.trim(),
      points: options.points.map(p => ({ ...p })),
      styles: options.styles,
      extendData: options.extendData,
      lock: options.lock ?? false,
      visible: options.visible ?? true,
      paneId
    }
    const created = chart.createOverlay({
      name: record.name,
      id,
      groupId: SHAPES_GROUP_ID,
      lock: record.lock,
      visible: record.visible,
      points: record.points,
      styles: record.styles,
      extendData: record.extendData
    }, paneId)
    const finalId = typeof created === 'string' ? created : id
    record.id = finalId
    this._shapes.set(finalId, record)
    return finalId
  }

  updateShape (id: string, patch: Partial<Omit<ChartShapeOptions, 'id' | 'paneId'>>): boolean {
    const chart = this._getChart()
    const existing = this._shapes.get(id)
    if (!chart || !existing) return false
    const updated: ChartShapeRecord = {
      ...existing,
      ...(patch.points ? { points: patch.points.map(p => ({ ...p })) } : {}),
      ...(patch.styles !== undefined ? { styles: patch.styles } : {}),
      ...(patch.extendData !== undefined ? { extendData: patch.extendData } : {}),
      ...(patch.lock !== undefined ? { lock: patch.lock } : {}),
      ...(patch.visible !== undefined ? { visible: patch.visible } : {})
    }
    this._shapes.set(id, updated)
    if (typeof chart.overrideOverlay === 'function') {
      chart.overrideOverlay({
        id,
        groupId: SHAPES_GROUP_ID,
        points: updated.points,
        styles: updated.styles,
        extendData: updated.extendData,
        lock: updated.lock,
        visible: updated.visible
      })
    } else {
      chart.removeOverlay({ id, groupId: SHAPES_GROUP_ID })
      chart.createOverlay({
        name: updated.name,
        id,
        groupId: SHAPES_GROUP_ID,
        lock: updated.lock,
        visible: updated.visible,
        points: updated.points,
        styles: updated.styles,
        extendData: updated.extendData
      }, updated.paneId)
    }
    return true
  }

  getShapes (): ChartShapeRecord[] {
    return [...this._shapes.values()].map(s => ({ ...s, points: s.points.map(p => ({ ...p })) }))
  }

  removeShape (id: string): void {
    const chart = this._getChart()
    this._shapes.delete(id)
    if (!chart || !id) return
    chart.removeOverlay({ id, groupId: SHAPES_GROUP_ID })
  }

  clearShapes (): void {
    const chart = this._getChart()
    this._shapes.clear()
    if (!chart) return
    chart.removeOverlay({ groupId: SHAPES_GROUP_ID })
  }

  clear (): void {
    this.clearMarks()
    this.clearShapes()
  }
}
