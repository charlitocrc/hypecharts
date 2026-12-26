import {
  IndicatorSeries,
  registerIndicator,
  type Indicator,
  type IndicatorFigure,
  type IndicatorTemplate,
  type KLineData
} from 'klinecharts'
import { compilePineScript, executePineScript } from './runtime'
import {
  PineError,
  type CompiledPineScript,
  type PineBoxObject,
  type PineExecutionResult,
  type PineLabelObject,
  type PineLineObject,
  type PinePlotOutput,
  type PinePlotShapeOutput,
  type PineTableObject,
  type PineTemplateOptions
} from './types'

type PineRow = Record<string, number | string | undefined>

let autoNameSeq = 1

function sanitizeIndicatorName (raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32)
  return `PINE_${cleaned || 'SCRIPT'}_${autoNameSeq++}`
}

function sizeToRadius (size: string): number {
  switch (size) {
    case 'tiny': return 3
    case 'small': return 4.5
    case 'normal': return 6
    case 'large': return 8
    case 'huge': return 10
    default: return 5
  }
}

function buildFiguresForPlots (plots: PinePlotOutput[]): Array<IndicatorFigure<PineRow>> {
  return plots.map((plot) => {
    const type: IndicatorFigure<PineRow>['type'] =
      plot.style === 'histogram' || plot.style === 'columns'
        ? 'bar'
        : plot.style === 'circles'
          ? 'circle'
          : 'line'

    return {
      key: plot.key,
      title: `${plot.title}: `,
      type,
      baseValue: type === 'bar' ? plot.histbase : undefined,
      styles: ({ current }) => {
        const barColor = (current.indicatorData as PineRow | undefined)?.[`__c_${plot.key}`]
        const color = typeof barColor === 'string' ? barColor : plot.defaultColor
        if (type === 'bar') {
          return { style: 'fill', color }
        }
        return { color, size: plot.linewidth }
      }
    }
  })
}

function drawShapeMarker (
  ctx: CanvasRenderingContext2D,
  shape: PinePlotShapeOutput,
  x: number,
  y: number,
  color: string,
  textColor: string
): void {
  const r = sizeToRadius(shape.size)
  ctx.save()
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5

  if (shape.kind === 'char' && shape.char) {
    ctx.font = `bold ${Math.round(r * 2.4)}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(shape.char, x, y)
  } else {
    switch (shape.style) {
      case 'triangleup':
      case 'arrowup':
      case 'labelup':
        ctx.beginPath()
        ctx.moveTo(x, y - r)
        ctx.lineTo(x + r, y + r)
        ctx.lineTo(x - r, y + r)
        ctx.closePath()
        ctx.fill()
        break
      case 'triangledown':
      case 'arrowdown':
      case 'labeldown':
        ctx.beginPath()
        ctx.moveTo(x, y + r)
        ctx.lineTo(x + r, y - r)
        ctx.lineTo(x - r, y - r)
        ctx.closePath()
        ctx.fill()
        break
      case 'circle':
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
        break
      case 'diamond':
        ctx.beginPath()
        ctx.moveTo(x, y - r)
        ctx.lineTo(x + r, y)
        ctx.lineTo(x, y + r)
        ctx.lineTo(x - r, y)
        ctx.closePath()
        ctx.fill()
        break
      case 'square':
      case 'flag':
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
        break
      case 'cross':
        ctx.beginPath()
        ctx.moveTo(x - r, y)
        ctx.lineTo(x + r, y)
        ctx.moveTo(x, y - r)
        ctx.lineTo(x, y + r)
        ctx.stroke()
        break
      case 'xcross':
      default:
        ctx.beginPath()
        ctx.moveTo(x - r, y - r)
        ctx.lineTo(x + r, y + r)
        ctx.moveTo(x + r, y - r)
        ctx.lineTo(x - r, y + r)
        ctx.stroke()
        break
    }
  }

  if (shape.text) {
    ctx.fillStyle = textColor
    ctx.font = `10px sans-serif`
    ctx.textAlign = 'center'
    const isBelow = shape.location === 'belowbar' || shape.location === 'bottom'
    ctx.textBaseline = isBelow ? 'top' : 'bottom'
    ctx.fillText(shape.text, x, isBelow ? y + r + 3 : y - r - 3)
  }

  ctx.restore()
}

function drawPineBox (
  ctx: CanvasRenderingContext2D,
  box: PineBoxObject,
  xToPixel: (x: number, xloc: 'bar_index' | 'bar_time') => number,
  yToPixel: (y: number) => number,
  bounding: { left: number; top: number; width: number; height: number }
): void {
  let x1 = xToPixel(box.left, box.xloc)
  let x2 = xToPixel(box.right, box.xloc)
  const y1 = yToPixel(box.top)
  const y2 = yToPixel(box.bottom)
  if (!Number.isFinite(x1) || !Number.isFinite(x2) || !Number.isFinite(y1) || !Number.isFinite(y2)) return
  if (box.extend === 'left' || box.extend === 'both') x1 = Math.min(x1, bounding.left)
  if (box.extend === 'right' || box.extend === 'both') x2 = Math.max(x2, bounding.left + bounding.width)
  const rx = Math.min(x1, x2)
  const ry = Math.min(y1, y2)
  const rw = Math.abs(x2 - x1)
  const rh = Math.abs(y2 - y1)

  ctx.save()
  ctx.fillStyle = box.bgcolor
  ctx.fillRect(rx, ry, rw, rh)
  if (box.borderWidth > 0) {
    ctx.strokeStyle = box.borderColor
    ctx.lineWidth = box.borderWidth
    if (box.borderStyle === 'dashed') ctx.setLineDash([4, 4])
    else if (box.borderStyle === 'dotted') ctx.setLineDash([2, 2])
    ctx.strokeRect(rx, ry, rw, rh)
  }
  if (box.text) {
    ctx.fillStyle = box.textColor
    ctx.font = '11px sans-serif'
    ctx.textAlign = box.textHalign
    ctx.textBaseline = box.textValign === 'top' ? 'top' : box.textValign === 'bottom' ? 'bottom' : 'middle'
    const tx = box.textHalign === 'left' ? rx + 4 : box.textHalign === 'right' ? rx + rw - 4 : rx + rw / 2
    const ty = box.textValign === 'top' ? ry + 4 : box.textValign === 'bottom' ? ry + rh - 4 : ry + rh / 2
    ctx.fillText(box.text, tx, ty)
  }
  ctx.restore()
}

function drawPineLine (
  ctx: CanvasRenderingContext2D,
  line: PineLineObject,
  xToPixel: (x: number, xloc: 'bar_index' | 'bar_time') => number,
  yToPixel: (y: number) => number,
  bounding: { left: number; top: number; width: number; height: number }
): void {
  let x1 = xToPixel(line.x1, line.xloc)
  let y1 = yToPixel(line.y1)
  let x2 = xToPixel(line.x2, line.xloc)
  let y2 = yToPixel(line.y2)
  if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return

  const dx = x2 - x1
  const dy = y2 - y1
  if (Math.abs(dx) > 1e-6) {
    const slope = dy / dx
    if (line.extend === 'left' || line.extend === 'both') {
      const targetX = bounding.left
      y1 = y1 + slope * (targetX - x1)
      x1 = targetX
    }
    if (line.extend === 'right' || line.extend === 'both') {
      const targetX = bounding.left + bounding.width
      y2 = y2 + slope * (targetX - x2)
      x2 = targetX
    }
  }

  ctx.save()
  ctx.strokeStyle = line.color
  ctx.lineWidth = line.width
  if (line.style === 'dashed') ctx.setLineDash([4, 4])
  else if (line.style === 'dotted') ctx.setLineDash([2, 2])
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  ctx.restore()
}

function drawPineLabel (
  ctx: CanvasRenderingContext2D,
  lbl: PineLabelObject,
  xToPixel: (x: number, xloc: 'bar_index' | 'bar_time') => number,
  yToPixel: (y: number) => number,
  bars?: KLineData[]
): void {
  const x = xToPixel(lbl.x, lbl.xloc)
  let y: number
  const barIdx = lbl.xloc === 'bar_index' ? Math.round(lbl.x) : -1
  if (lbl.yloc === 'abovebar' && bars && barIdx >= 0 && barIdx < bars.length) {
    y = yToPixel(bars[barIdx].high) - 14
  } else if (lbl.yloc === 'belowbar' && bars && barIdx >= 0 && barIdx < bars.length) {
    y = yToPixel(bars[barIdx].low) + 14
  } else {
    y = yToPixel(lbl.y)
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) return

  ctx.save()
  ctx.font = '11px sans-serif'
  const text = lbl.text || ''
  const metrics = ctx.measureText ? ctx.measureText(text) : { width: text.length * 6.5 }
  const padX = 6
  const padY = 3
  const w = Math.max(14, (metrics?.width ?? text.length * 6.5) + padX * 2)
  const h = 18

  if (lbl.style !== 'none') {
    ctx.fillStyle = lbl.color
    ctx.fillRect(x - w / 2, y - h / 2, w, h)
  }
  if (text) {
    ctx.fillStyle = lbl.textcolor
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, x, y + padY * 0)
  }
  ctx.restore()
}

function drawPineTable (
  ctx: CanvasRenderingContext2D,
  tbl: PineTableObject,
  bounding: { left: number; top: number; width: number; height: number }
): void {
  const cellW = 72
  const cellH = 22
  const totalW = tbl.columns * cellW
  const totalH = tbl.rows * cellH
  const margin = 10

  let originX = bounding.left + bounding.width - totalW - margin
  let originY = bounding.top + margin

  if (tbl.position.includes('left')) originX = bounding.left + margin
  else if (tbl.position.includes('center')) originX = bounding.left + (bounding.width - totalW) / 2

  if (tbl.position.startsWith('bottom')) originY = bounding.top + bounding.height - totalH - margin
  else if (tbl.position.startsWith('middle')) originY = bounding.top + (bounding.height - totalH) / 2

  ctx.save()
  if (tbl.bgcolor) {
    ctx.fillStyle = tbl.bgcolor
    ctx.fillRect(originX, originY, totalW, totalH)
  }

  for (let r = 0; r < tbl.rows; r++) {
    for (let c = 0; c < tbl.columns; c++) {
      const cell = tbl.cells[r]?.[c]
      if (!cell) continue
      const cx = originX + c * cellW
      const cy = originY + r * cellH
      if (cell.bgcolor) {
        ctx.fillStyle = cell.bgcolor
        ctx.fillRect(cx, cy, cellW, cellH)
      }
      if (tbl.borderWidth > 0 && tbl.borderColor) {
        ctx.strokeStyle = tbl.borderColor
        ctx.lineWidth = tbl.borderWidth
        ctx.strokeRect(cx, cy, cellW, cellH)
      }
      if (cell.text) {
        ctx.fillStyle = cell.textColor ?? '#ffffff'
        ctx.font = '11px sans-serif'
        ctx.textAlign = cell.textHalign ?? 'center'
        ctx.textBaseline = 'middle'
        const tx = cell.textHalign === 'left' ? cx + 4 : cell.textHalign === 'right' ? cx + cellW - 4 : cx + cellW / 2
        ctx.fillText(cell.text, tx, cy + cellH / 2)
      }
    }
  }

  if (tbl.frameWidth > 0 && tbl.frameColor) {
    ctx.strokeStyle = tbl.frameColor
    ctx.lineWidth = tbl.frameWidth
    ctx.strokeRect(originX, originY, totalW, totalH)
  }
  ctx.restore()
}

/**
 * Compiles a Pine Script v5/v6 indicator into a KLineChart `IndicatorTemplate`
 * compatible with `registerIndicator()` and `HypeChart.addIndicator()`.
 */
export function createPineIndicatorTemplate (
  sourceOrCompiled: CompiledPineScript | string,
  options: PineTemplateOptions = {}
): { compiled: CompiledPineScript; template: IndicatorTemplate<PineRow> } {
  const compiled = typeof sourceOrCompiled === 'string'
    ? compilePineScript(sourceOrCompiled)
    : sourceOrCompiled

  const name = options.name ?? sanitizeIndicatorName(compiled.meta.shorttitle || compiled.meta.title)
  const defaultParams = compiled.inputs.map(inp => inp.defval)

  const template: IndicatorTemplate<PineRow> = {
    name,
    shortName: compiled.meta.shorttitle || compiled.meta.title,
    ...(compiled.meta.overlay ? { series: IndicatorSeries.Price, shouldOhlc: true } : {}),
    calcParams: defaultParams,
    precision: compiled.meta.precision ?? (compiled.meta.overlay ? 4 : 2),
    figures: [],
    calc: (dataList: KLineData[], indicator: Indicator<PineRow>) => {
      if (dataList.length === 0) return []
      try {
        const result = executePineScript(compiled, dataList, {
          ...options.runOptions,
          inputs: (indicator.calcParams as Array<number | boolean | string>) ?? defaultParams
        })
        indicator.figures = buildFiguresForPlots(result.plots)
        ;(indicator as any).extendData = {
          ...((indicator as any).extendData ?? {}),
          pineResult: result,
          pineBars: dataList
        }
        options.onExecute?.(result, dataList)

        const rows: PineRow[] = new Array(dataList.length)
        for (let i = 0; i < dataList.length; i++) {
          const row: PineRow = {}
          for (let p = 0; p < result.plots.length; p++) {
            const plot = result.plots[p]
            const srcIdx = i - plot.offset
            if (srcIdx >= 0 && srcIdx < plot.values.length) {
              const v = plot.values[srcIdx]
              if (v !== undefined) row[plot.key] = v
              const c = plot.colors[srcIdx]
              if (c !== undefined) row[`__c_${plot.key}`] = c
            }
          }
          rows[i] = row
        }
        return rows
      } catch (err) {
        if (err instanceof PineError) {
          options.onError?.(err)
        } else {
          options.onError?.(new PineError(String(err), 'runtime', 1, 1, 'RUNTIME_ERROR'))
        }
        return dataList.map(() => ({}))
      }
    },
    draw: ({ ctx, indicator, visibleRange, bounding, barSpace, xAxis, yAxis }) => {
      const ext = (indicator as any).extendData as {
        pineResult?: PineExecutionResult
        pineBars?: KLineData[]
      } | undefined
      const result = ext?.pineResult
      const bars = ext?.pineBars
      if (!result) return false

      const from = Math.max(0, visibleRange.from)
      const to = Math.min(result.barCount, visibleRange.to + 1)
      const step = barSpace?.bar ?? 6

      // 1. Background colors (bgcolor)
      for (const bg of result.bgcolors) {
        ctx.save()
        for (let i = from; i < to; i++) {
          const srcIdx = i - bg.offset
          if (srcIdx < 0 || srcIdx >= bg.colors.length) continue
          const col = bg.colors[srcIdx]
          if (!col) continue
          const x = xAxis.convertToPixel(i)
          ctx.fillStyle = col
          ctx.fillRect(x - step / 2, bounding.top, step, bounding.height)
        }
        ctx.restore()
      }

      // 2. Fills between hlines or plots
      for (const fill of result.fills) {
        if (fill.targetType === 'hline') {
          const h1 = result.hlines[fill.id1]
          const h2 = result.hlines[fill.id2]
          if (!h1 || !h2) continue
          const y1 = yAxis.convertToPixel(h1.price)
          const y2 = yAxis.convertToPixel(h2.price)
          ctx.save()
          ctx.fillStyle = fill.defaultColor
          ctx.fillRect(bounding.left, Math.min(y1, y2), bounding.width, Math.abs(y2 - y1))
          ctx.restore()
        } else {
          const p1 = result.plots[fill.id1]
          const p2 = result.plots[fill.id2]
          if (!p1 || !p2) continue
          ctx.save()
          for (let i = Math.max(1, from); i < to; i++) {
            const idxPrev1 = i - 1 - p1.offset
            const idxCur1 = i - p1.offset
            const idxPrev2 = i - 1 - p2.offset
            const idxCur2 = i - p2.offset
            const v1Prev = p1.values[idxPrev1]
            const v1Cur = p1.values[idxCur1]
            const v2Prev = p2.values[idxPrev2]
            const v2Cur = p2.values[idxCur2]
            if (v1Prev === undefined || v1Cur === undefined || v2Prev === undefined || v2Cur === undefined) continue
            const col = fill.colors[i] ?? fill.defaultColor
            if (!col) continue
            const x0 = xAxis.convertToPixel(i - 1)
            const x1 = xAxis.convertToPixel(i)
            ctx.beginPath()
            ctx.moveTo(x0, yAxis.convertToPixel(v1Prev))
            ctx.lineTo(x1, yAxis.convertToPixel(v1Cur))
            ctx.lineTo(x1, yAxis.convertToPixel(v2Cur))
            ctx.lineTo(x0, yAxis.convertToPixel(v2Prev))
            ctx.closePath()
            ctx.fillStyle = col
            ctx.fill()
          }
          ctx.restore()
        }
      }

      // 3. Horizontal reference lines (hline)
      for (const hl of result.hlines) {
        const y = yAxis.convertToPixel(hl.price)
        if (!Number.isFinite(y) || y < bounding.top || y > bounding.top + bounding.height) continue
        ctx.save()
        ctx.strokeStyle = hl.color
        ctx.lineWidth = hl.linewidth
        if (hl.linestyle === 'dashed') ctx.setLineDash([4, 4])
        else if (hl.linestyle === 'dotted') ctx.setLineDash([2, 2])
        ctx.beginPath()
        ctx.moveTo(bounding.left, y)
        ctx.lineTo(bounding.left + bounding.width, y)
        ctx.stroke()
        ctx.restore()
      }

      // 4. Plot shapes & chars (plotshape / plotchar)
      for (const shape of result.shapes) {
        for (let i = from; i < to; i++) {
          const srcIdx = i - shape.offset
          if (srcIdx < 0 || srcIdx >= shape.values.length) continue
          const val = shape.values[srcIdx]
          if (val === undefined || val === false) continue
          const x = xAxis.convertToPixel(i)
          let y: number
          if (shape.location === 'absolute' && typeof val === 'number') {
            y = yAxis.convertToPixel(val)
          } else if (shape.location === 'top') {
            y = bounding.top + 14
          } else if (shape.location === 'bottom') {
            y = bounding.top + bounding.height - 14
          } else if (shape.location === 'belowbar' && bars && bars[i]) {
            y = yAxis.convertToPixel(bars[i].low) + 12
          } else if (bars && bars[i]) {
            y = yAxis.convertToPixel(bars[i].high) - 12
          } else {
            y = bounding.top + 14
          }
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue
          const col = shape.colors[srcIdx] ?? shape.defaultColor
          const txtCol = shape.textColors[srcIdx] ?? shape.defaultTextColor
          drawShapeMarker(ctx, shape, x, y, col, txtCol)
        }
      }

      // Helper to convert x (bar_index or bar_time) to pixel
      const xToPixel = (xVal: number, xloc: 'bar_index' | 'bar_time'): number => {
        if (xloc === 'bar_time' && bars && bars.length > 0) {
          let lo = 0, hi = bars.length - 1
          while (lo < hi) {
            const mid = (lo + hi) >> 1
            if (bars[mid].timestamp < xVal) lo = mid + 1
            else hi = mid
          }
          return xAxis.convertToPixel(lo)
        }
        return xAxis.convertToPixel(xVal)
      }

      // 5. Tier 2: Boxes (box.new)
      for (const box of result.boxes) {
        drawPineBox(ctx, box, xToPixel, yAxis.convertToPixel.bind(yAxis), bounding)
      }

      // 6. Tier 2: Lines (line.new)
      for (const line of result.lines) {
        drawPineLine(ctx, line, xToPixel, yAxis.convertToPixel.bind(yAxis), bounding)
      }

      // 7. Tier 2: Labels (label.new)
      for (const lbl of result.labels) {
        drawPineLabel(ctx, lbl, xToPixel, yAxis.convertToPixel.bind(yAxis), bars)
      }

      // 8. Tier 2: Strategy entry/exit markers
      if (result.strategy) {
        for (const m of result.strategy.markers) {
          if (m.barIndex < from || m.barIndex >= to) continue
          const x = xAxis.convertToPixel(m.barIndex)
          const b = bars?.[m.barIndex]
          const isLongEntry = m.action === 'entry_long'
          const isShortEntry = m.action === 'entry_short'
          const y = isLongEntry
            ? (b ? yAxis.convertToPixel(b.low) + 14 : yAxis.convertToPixel(m.price) + 14)
            : isShortEntry
              ? (b ? yAxis.convertToPixel(b.high) - 14 : yAxis.convertToPixel(m.price) - 14)
              : yAxis.convertToPixel(m.price)
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue
          const color = isLongEntry ? '#26a69a' : isShortEntry ? '#ef5350' : '#ff9800'
          const markerShape: PinePlotShapeOutput = {
            kind: 'shape',
            title: m.id,
            style: isLongEntry ? 'triangleup' : isShortEntry ? 'triangledown' : 'diamond',
            location: isLongEntry ? 'belowbar' : 'abovebar',
            text: m.comment || m.id,
            size: 'small',
            offset: 0,
            defaultColor: color,
            defaultTextColor: color,
            values: [],
            colors: [],
            textColors: []
          }
          drawShapeMarker(ctx, markerShape, x, y, color, color)
        }
      }

      // 9. Tier 2: Tables (table.new)
      for (const tbl of result.tables) {
        drawPineTable(ctx, tbl, bounding)
      }

      // Return false so KLineChart still renders the standard plot figures on top
      return false
    }
  }

  return { compiled, template }
}

/**
 * Compiles and registers a Pine Script v5/v6 indicator with KLineChart.
 * Returns the registered indicator name, compiled metadata, and template.
 */
export function registerPineIndicator (
  sourceOrCompiled: CompiledPineScript | string,
  options: PineTemplateOptions = {}
): { name: string; compiled: CompiledPineScript; template: IndicatorTemplate<PineRow> } {
  const { compiled, template } = createPineIndicatorTemplate(sourceOrCompiled, options)
  registerIndicator(template)
  return { name: template.name, compiled, template }
}
