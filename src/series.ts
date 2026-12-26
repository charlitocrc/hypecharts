import { registerIndicator, type Chart, type KLineData, type Nullable } from 'klinecharts'

export type ChartSeriesType = 'line' | 'area' | 'histogram' | 'baseline'

export interface ChartSeriesPoint {
  timestamp: number
  value: number | null
}

export interface ChartSeriesOptions {
  /** Optional stable series identifier; auto-generated if omitted */
  id?: string
  /** Display label shown in the pane tooltip */
  name?: string
  /** Visual plot type (default: `'line'`) */
  type?: ChartSeriesType
  /** Target pane placement (default: `'sub'`) */
  pane?: 'main' | 'sub'
  /** Explicit pane ID to attach to (overrides `pane` when set) */
  paneId?: string
  /** Line/bar color */
  color?: string
  /** Positive bar/area color for `'histogram'` or `'baseline'` */
  upColor?: string
  /** Negative bar/area color for `'histogram'` or `'baseline'` */
  downColor?: string
  /** Baseline pivot value for `'baseline'` or `'histogram'` (default: `0`) */
  baseValue?: number
  /** Line stroke width in pixels (default: `2`) */
  lineWidth?: number
  /** Line stroke style (default: `'solid'`) */
  lineStyle?: 'solid' | 'dashed'
  /** Initial timestamped data points */
  data?: ChartSeriesPoint[]
  /** Decimal precision for series values */
  pricePrecision?: number
}

export interface ChartSeriesHandle {
  readonly id: string
  readonly paneId: string
  setData (points: ChartSeriesPoint[]): void
  update (point: ChartSeriesPoint): void
  setOptions (options: Partial<Omit<ChartSeriesOptions, 'id' | 'pane' | 'paneId'>>): void
  remove (): void
}

interface SeriesRecord {
  id: string
  indicatorName: string
  paneId: string
  options: Required<Pick<ChartSeriesOptions, 'name' | 'type' | 'color' | 'upColor' | 'downColor' | 'baseValue' | 'lineWidth' | 'lineStyle' | 'pricePrecision'>>
  points: Map<number, number | null>
}

export type SeriesChartAdapter = Pick<Chart, 'createIndicator' | 'overrideIndicator' | 'removeIndicator'>

const registeredSeriesNames = new Set<string>()
let seriesSeq = 0

const buildAreaFill = (hex: string, alpha = 0.22): string => {
  const clean = hex.trim().replace(/^#/, '')
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16)
    const g = parseInt(clean.slice(2, 4), 16)
    const b = parseInt(clean.slice(4, 6), 16)
    if (![r, g, b].some(Number.isNaN)) return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
  return hex
}

/**
 * Aligns auxiliary timestamped points to the chart's OHLCV bars.
 */
export function alignSeriesToBars (bars: KLineData[], points: Map<number, number | null>): Array<{ value?: number }> {
  return bars.map(bar => {
    const val = points.get(bar.timestamp)
    return typeof val === 'number' && Number.isFinite(val) ? { value: val } : {}
  })
}

/**
 * Manages host-owned auxiliary custom series (`line`, `area`, `histogram`, `baseline`)
 * aligned by bar timestamp without requiring callers to author raw KLineChart indicators.
 */
export class CustomSeriesController {
  private _getChart: () => Nullable<SeriesChartAdapter>
  private _records = new Map<string, SeriesRecord>()

  constructor (getChart: () => Nullable<SeriesChartAdapter>) {
    this._getChart = getChart
  }

  addSeries (options: ChartSeriesOptions): ChartSeriesHandle | null {
    const chart = this._getChart()
    if (!chart) return null

    const id = options.id?.trim() || `hc_series_${++seriesSeq}`
    if (this._records.has(id)) {
      this.removeSeries(id)
    }

    const indicatorName = `HC_SERIES_${id.replace(/[^a-zA-Z0-9_]/g, '_')}`
    const points = new Map<number, number | null>()
    for (const pt of options.data ?? []) {
      if (pt && Number.isFinite(pt.timestamp)) {
        points.set(pt.timestamp, pt.value)
      }
    }

    const record: SeriesRecord = {
      id,
      indicatorName,
      paneId: options.paneId ?? (options.pane === 'main' ? 'candle_pane' : `hc_series_pane_${id}`),
      options: {
        name: options.name ?? id,
        type: options.type ?? 'line',
        color: options.color ?? '#2962ff',
        upColor: options.upColor ?? '#26a69a',
        downColor: options.downColor ?? '#ef5350',
        baseValue: options.baseValue ?? 0,
        lineWidth: options.lineWidth ?? 2,
        lineStyle: options.lineStyle ?? 'solid',
        pricePrecision: options.pricePrecision ?? 2
      },
      points
    }

    this._records.set(id, record)

    if (!registeredSeriesNames.has(indicatorName)) {
      registeredSeriesNames.add(indicatorName)
      registerIndicator({
        name: indicatorName,
        shortName: record.options.name,
        precision: record.options.pricePrecision,
        figures: [
          {
            key: 'value',
            title: `${record.options.name}: `,
            type: record.options.type === 'histogram' ? 'bar' : 'line',
            baseValue: record.options.baseValue,
            styles: (data: any) => {
              const rec = this._records.get(id) ?? record
              const val = data?.current?.indicatorData?.value
              if (rec.options.type === 'histogram') {
                const isUp = typeof val === 'number' ? val >= rec.options.baseValue : true
                return {
                  style: 'fill',
                  color: isUp ? rec.options.upColor : rec.options.downColor
                }
              }
              const color = rec.options.type === 'baseline' && typeof val === 'number'
                ? (val >= rec.options.baseValue ? rec.options.upColor : rec.options.downColor)
                : rec.options.color
              return {
                color,
                size: rec.options.lineWidth,
                style: rec.options.lineStyle === 'dashed' ? 'dashed' : 'solid',
                dashedValue: rec.options.lineStyle === 'dashed' ? [4, 4] : []
              }
            }
          }
        ],
        calc: (dataList: KLineData[]) => {
          const rec = this._records.get(id)
          if (!rec) return dataList.map(() => ({}))
          return alignSeriesToBars(dataList, rec.points)
        },
        draw: record.options.type === 'area'
          ? ({ ctx, chart: coreChart, indicator, bounding, xAxis, yAxis }: any) => {
              const rec = this._records.get(id)
              if (!rec || rec.options.type !== 'area') return false
              const result = indicator.result as Array<{ value?: number }>
              const visibleRange = coreChart.getVisibleRange()
              const pts: Array<{ x: number; y: number }> = []
              for (let i = Math.max(0, visibleRange.from); i < Math.min(result.length, visibleRange.to); i++) {
                const v = result[i]?.value
                if (typeof v === 'number' && Number.isFinite(v)) {
                  pts.push({ x: xAxis.convertToPixel(i), y: yAxis.convertToPixel(v) })
                }
              }
              if (pts.length >= 2) {
                ctx.save()
                ctx.beginPath()
                ctx.moveTo(pts[0].x, bounding.top + bounding.height)
                for (const p of pts) ctx.lineTo(p.x, p.y)
                ctx.lineTo(pts[pts.length - 1].x, bounding.top + bounding.height)
                ctx.closePath()
                ctx.fillStyle = buildAreaFill(rec.options.color, 0.22)
                ctx.fill()
                ctx.restore()
              }
              return false
            }
          : undefined
      })
    }

    const isStack = record.paneId === 'candle_pane' || !!options.paneId
    const createdPaneId = chart.createIndicator(
      {
        name: indicatorName,
        shortName: record.options.name,
        precision: record.options.pricePrecision
      },
      isStack,
      { id: record.paneId }
    )
    if (typeof createdPaneId === 'string' && createdPaneId) {
      record.paneId = createdPaneId
    }

    const handle: ChartSeriesHandle = {
      id: record.id,
      get paneId () { return record.paneId },
      setData: nextPoints => {
        const rec = this._records.get(id)
        if (!rec) return
        rec.points.clear()
        for (const pt of nextPoints) {
          if (pt && Number.isFinite(pt.timestamp)) rec.points.set(pt.timestamp, pt.value)
        }
        this._refresh(rec)
      },
      update: point => {
        const rec = this._records.get(id)
        if (!rec || !point || !Number.isFinite(point.timestamp)) return
        rec.points.set(point.timestamp, point.value)
        this._refresh(rec)
      },
      setOptions: patch => {
        const rec = this._records.get(id)
        if (!rec) return
        Object.assign(rec.options, patch)
        this._refresh(rec)
      },
      remove: () => {
        this.removeSeries(id)
      }
    }

    return handle
  }

  private _refresh (rec: SeriesRecord): void {
    const chart = this._getChart()
    if (!chart) return
    chart.overrideIndicator(
      {
        name: rec.indicatorName,
        shortName: rec.options.name,
        precision: rec.options.pricePrecision,
        calcParams: [Date.now()]
      },
      rec.paneId
    )
  }

  removeSeries (id: string): boolean {
    const rec = this._records.get(id)
    if (!rec) return false
    this._records.delete(id)
    const chart = this._getChart()
    if (chart) {
      chart.removeIndicator(rec.paneId, rec.indicatorName)
    }
    return true
  }

  getSeries (): string[] {
    return [...this._records.keys()]
  }

  clear (): void {
    for (const id of [...this._records.keys()]) {
      this.removeSeries(id)
    }
  }
}
