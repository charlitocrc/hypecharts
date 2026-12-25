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
  shape?: 'circle' | 'arrowUp' | 'arrowDown'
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

export type MarksChartAdapter = Pick<Chart, 'createOverlay' | 'removeOverlay'>

/**
 * Manages host-owned candle marks (`setMarks`) and programmatic shapes (`createShape`).
 * Isolated from user drawing persistence, object management, and undo/redo.
 */
export class MarksAndShapesController {
  private _marks: ChartMark[] = []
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
        shape: mark.shape ?? 'circle'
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
    const created = chart.createOverlay({
      name: name.trim(),
      id,
      groupId: SHAPES_GROUP_ID,
      lock: options.lock ?? false,
      visible: options.visible ?? true,
      points: options.points,
      styles: options.styles,
      extendData: options.extendData
    }, options.paneId ?? 'candle_pane')
    return typeof created === 'string' ? created : id
  }

  removeShape (id: string): void {
    const chart = this._getChart()
    if (!chart || !id) return
    chart.removeOverlay({ id, groupId: SHAPES_GROUP_ID })
  }

  clearShapes (): void {
    const chart = this._getChart()
    if (!chart) return
    chart.removeOverlay({ groupId: SHAPES_GROUP_ID })
  }

  clear (): void {
    this.clearMarks()
    this.clearShapes()
  }
}
