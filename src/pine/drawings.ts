import { arg, toColorString, toNum, toStr, type ResolvedArgs } from './stdlib'
import type {
  PineBoxObject,
  PineHandle,
  PineLabelObject,
  PineLineObject,
  PineTableCell,
  PineTableObject,
  PineValue
} from './types'

function extractHandleId (v: PineValue | undefined, expected: PineHandle['__pineType']): number | null {
  if (v && typeof v === 'object' && '__pineType' in v && v.__pineType === expected) {
    return v.id
  }
  return null
}

export class PineDrawingStore {
  private readonly maxPerType: number
  private lines = new Map<number, PineLineObject>()
  private boxes = new Map<number, PineBoxObject>()
  private labels = new Map<number, PineLabelObject>()
  private tables = new Map<number, PineTableObject>()
  private nextLineId = 1
  private nextBoxId = 1
  private nextLabelId = 1
  private nextTableId = 1

  constructor (maxPerType = 500) {
    this.maxPerType = Math.max(1, maxPerType)
  }

  private evictIfNeeded<T> (map: Map<number, T>): void {
    while (map.size > this.maxPerType) {
      const oldestKey = map.keys().next().value
      if (oldestKey !== undefined) map.delete(oldestKey)
      else break
    }
  }

  // -------------------------------------------------------------------------
  // line.*
  // -------------------------------------------------------------------------

  handleLine (fn: string, args: ResolvedArgs): PineValue {
    if (fn === 'new') {
      const x1 = toNum(arg(args, 0, 'x1')) ?? 0
      const y1 = toNum(arg(args, 1, 'y1')) ?? 0
      const x2 = toNum(arg(args, 2, 'x2')) ?? 0
      const y2 = toNum(arg(args, 3, 'y2')) ?? 0
      const xloc = toStr(arg(args, 4, 'xloc', 'bar_index')) === 'bar_time' ? 'bar_time' : 'bar_index'
      const extend = (toStr(arg(args, 5, 'extend', 'none')) || 'none') as PineLineObject['extend']
      const color = toColorString(arg(args, 6, 'color')) ?? '#2196f3'
      const style = (toStr(arg(args, 7, 'style', 'solid')) || 'solid') as PineLineObject['style']
      const width = Math.max(1, Math.round(toNum(arg(args, 8, 'width', 1)) ?? 1))
      const id = this.nextLineId++
      this.lines.set(id, { id, x1, y1, x2, y2, xloc, extend, color, style, width })
      this.evictIfNeeded(this.lines)
      return { __pineType: 'line', id }
    }

    const id = extractHandleId(arg(args, 0, 'id'), 'line')
    if (id === null) return null
    const obj = this.lines.get(id)
    if (!obj) return null

    switch (fn) {
      case 'set_xy1': {
        const x = toNum(arg(args, 1, 'x')); const y = toNum(arg(args, 2, 'y'))
        if (x !== null) obj.x1 = x; if (y !== null) obj.y1 = y
        return null
      }
      case 'set_xy2': {
        const x = toNum(arg(args, 1, 'x')); const y = toNum(arg(args, 2, 'y'))
        if (x !== null) obj.x2 = x; if (y !== null) obj.y2 = y
        return null
      }
      case 'set_x1': { const x = toNum(arg(args, 1, 'x')); if (x !== null) obj.x1 = x; return null }
      case 'set_y1': { const y = toNum(arg(args, 1, 'y')); if (y !== null) obj.y1 = y; return null }
      case 'set_x2': { const x = toNum(arg(args, 1, 'x')); if (x !== null) obj.x2 = x; return null }
      case 'set_y2': { const y = toNum(arg(args, 1, 'y')); if (y !== null) obj.y2 = y; return null }
      case 'set_color': { const c = toColorString(arg(args, 1, 'color')); if (c) obj.color = c; return null }
      case 'set_width': { const w = toNum(arg(args, 1, 'width')); if (w !== null) obj.width = Math.max(1, Math.round(w)); return null }
      case 'set_style': { obj.style = toStr(arg(args, 1, 'style', 'solid')) as PineLineObject['style']; return null }
      case 'set_extend': { obj.extend = toStr(arg(args, 1, 'extend', 'none')) as PineLineObject['extend']; return null }
      case 'get_x1': return obj.x1
      case 'get_y1': return obj.y1
      case 'get_x2': return obj.x2
      case 'get_y2': return obj.y2
      case 'get_price': {
        const x = toNum(arg(args, 1, 'x'))
        if (x === null || obj.x2 === obj.x1) return obj.y1
        return obj.y1 + ((obj.y2 - obj.y1) * (x - obj.x1)) / (obj.x2 - obj.x1)
      }
      case 'delete': { this.lines.delete(id); return null }
      case 'copy': {
        const copyId = this.nextLineId++
        this.lines.set(copyId, { ...obj, id: copyId })
        this.evictIfNeeded(this.lines)
        return { __pineType: 'line', id: copyId }
      }
      default: return null
    }
  }

  // -------------------------------------------------------------------------
  // box.*
  // -------------------------------------------------------------------------

  handleBox (fn: string, args: ResolvedArgs): PineValue {
    if (fn === 'new') {
      const left = toNum(arg(args, 0, 'left')) ?? 0
      const top = toNum(arg(args, 1, 'top')) ?? 0
      const right = toNum(arg(args, 2, 'right')) ?? 0
      const bottom = toNum(arg(args, 3, 'bottom')) ?? 0
      const borderColor = toColorString(arg(args, 4, 'border_color')) ?? '#2196f3'
      const borderWidth = Math.max(0, Math.round(toNum(arg(args, 5, 'border_width', 1)) ?? 1))
      const borderStyle = (toStr(arg(args, 6, 'border_style', 'solid')) || 'solid') as PineBoxObject['borderStyle']
      const extend = (toStr(arg(args, 7, 'extend', 'none')) || 'none') as PineBoxObject['extend']
      const xloc = toStr(arg(args, 8, 'xloc', 'bar_index')) === 'bar_time' ? 'bar_time' : 'bar_index'
      const bgcolor = toColorString(arg(args, 9, 'bgcolor')) ?? 'rgba(33, 150, 243, 0.2)'
      const text = toStr(arg(args, -1, 'text', ''))
      const textColor = toColorString(arg(args, -1, 'text_color')) ?? '#ffffff'
      const textSize = toStr(arg(args, -1, 'text_size', 'normal'))
      const textHalign = (toStr(arg(args, -1, 'text_halign', 'center')) || 'center') as PineBoxObject['textHalign']
      const textValign = (toStr(arg(args, -1, 'text_valign', 'center')) || 'center') as PineBoxObject['textValign']

      const id = this.nextBoxId++
      this.boxes.set(id, {
        id, left, top, right, bottom, xloc, extend,
        borderColor, borderWidth, borderStyle, bgcolor,
        text, textColor, textSize, textHalign, textValign
      })
      this.evictIfNeeded(this.boxes)
      return { __pineType: 'box', id }
    }

    const id = extractHandleId(arg(args, 0, 'id'), 'box')
    if (id === null) return null
    const obj = this.boxes.get(id)
    if (!obj) return null

    switch (fn) {
      case 'set_left': { const v = toNum(arg(args, 1, 'left')); if (v !== null) obj.left = v; return null }
      case 'set_top': { const v = toNum(arg(args, 1, 'top')); if (v !== null) obj.top = v; return null }
      case 'set_right': { const v = toNum(arg(args, 1, 'right')); if (v !== null) obj.right = v; return null }
      case 'set_bottom': { const v = toNum(arg(args, 1, 'bottom')); if (v !== null) obj.bottom = v; return null }
      case 'set_lefttop': {
        const l = toNum(arg(args, 1, 'left')); const t = toNum(arg(args, 2, 'top'))
        if (l !== null) obj.left = l; if (t !== null) obj.top = t
        return null
      }
      case 'set_rightbottom': {
        const r = toNum(arg(args, 1, 'right')); const b = toNum(arg(args, 2, 'bottom'))
        if (r !== null) obj.right = r; if (b !== null) obj.bottom = b
        return null
      }
      case 'set_bgcolor': { const c = toColorString(arg(args, 1, 'color')); if (c) obj.bgcolor = c; return null }
      case 'set_border_color': { const c = toColorString(arg(args, 1, 'color')); if (c) obj.borderColor = c; return null }
      case 'set_border_width': { const w = toNum(arg(args, 1, 'width')); if (w !== null) obj.borderWidth = Math.max(0, Math.round(w)); return null }
      case 'set_text': { obj.text = toStr(arg(args, 1, 'text', '')); return null }
      case 'set_text_color': { const c = toColorString(arg(args, 1, 'color')); if (c) obj.textColor = c; return null }
      case 'get_left': return obj.left
      case 'get_top': return obj.top
      case 'get_right': return obj.right
      case 'get_bottom': return obj.bottom
      case 'delete': { this.boxes.delete(id); return null }
      case 'copy': {
        const copyId = this.nextBoxId++
        this.boxes.set(copyId, { ...obj, id: copyId })
        this.evictIfNeeded(this.boxes)
        return { __pineType: 'box', id: copyId }
      }
      default: return null
    }
  }

  // -------------------------------------------------------------------------
  // label.*
  // -------------------------------------------------------------------------

  handleLabel (fn: string, args: ResolvedArgs): PineValue {
    if (fn === 'new') {
      const x = toNum(arg(args, 0, 'x')) ?? 0
      const y = toNum(arg(args, 1, 'y')) ?? 0
      const text = toStr(arg(args, 2, 'text', ''))
      const xloc = toStr(arg(args, 3, 'xloc', 'bar_index')) === 'bar_time' ? 'bar_time' : 'bar_index'
      const yloc = (toStr(arg(args, 4, 'yloc', 'price')) || 'price') as PineLabelObject['yloc']
      const color = toColorString(arg(args, 5, 'color')) ?? '#2196f3'
      const style = toStr(arg(args, 6, 'style', 'label_down'))
      const textcolor = toColorString(arg(args, 7, 'textcolor')) ?? '#ffffff'
      const size = toStr(arg(args, 8, 'size', 'normal'))
      const textalign = (toStr(arg(args, 9, 'textalign', 'center')) || 'center') as PineLabelObject['textalign']

      const id = this.nextLabelId++
      this.labels.set(id, { id, x, y, text, xloc, yloc, color, style, textcolor, size, textalign })
      this.evictIfNeeded(this.labels)
      return { __pineType: 'label', id }
    }

    const id = extractHandleId(arg(args, 0, 'id'), 'label')
    if (id === null) return null
    const obj = this.labels.get(id)
    if (!obj) return null

    switch (fn) {
      case 'set_xy': {
        const x = toNum(arg(args, 1, 'x')); const y = toNum(arg(args, 2, 'y'))
        if (x !== null) obj.x = x; if (y !== null) obj.y = y
        return null
      }
      case 'set_x': { const v = toNum(arg(args, 1, 'x')); if (v !== null) obj.x = v; return null }
      case 'set_y': { const v = toNum(arg(args, 1, 'y')); if (v !== null) obj.y = v; return null }
      case 'set_text': { obj.text = toStr(arg(args, 1, 'text', '')); return null }
      case 'set_color': { const c = toColorString(arg(args, 1, 'color')); if (c) obj.color = c; return null }
      case 'set_textcolor': { const c = toColorString(arg(args, 1, 'textcolor')); if (c) obj.textcolor = c; return null }
      case 'set_style': { obj.style = toStr(arg(args, 1, 'style', 'label_down')); return null }
      case 'get_x': return obj.x
      case 'get_y': return obj.y
      case 'get_text': return obj.text
      case 'delete': { this.labels.delete(id); return null }
      case 'copy': {
        const copyId = this.nextLabelId++
        this.labels.set(copyId, { ...obj, id: copyId })
        this.evictIfNeeded(this.labels)
        return { __pineType: 'label', id: copyId }
      }
      default: return null
    }
  }

  // -------------------------------------------------------------------------
  // table.*
  // -------------------------------------------------------------------------

  handleTable (fn: string, args: ResolvedArgs): PineValue {
    if (fn === 'new') {
      const position = toStr(arg(args, 0, 'position', 'top_right'))
      const columns = Math.max(1, Math.min(50, Math.floor(toNum(arg(args, 1, 'columns', 1)) ?? 1)))
      const rows = Math.max(1, Math.min(100, Math.floor(toNum(arg(args, 2, 'rows', 1)) ?? 1)))
      const bgcolor = toColorString(arg(args, 3, 'bgcolor'))
      const frameColor = toColorString(arg(args, 4, 'frame_color'))
      const frameWidth = Math.max(0, Math.round(toNum(arg(args, 5, 'frame_width', 0)) ?? 0))
      const borderColor = toColorString(arg(args, 6, 'border_color'))
      const borderWidth = Math.max(0, Math.round(toNum(arg(args, 7, 'border_width', 0)) ?? 0))

      const cells: Array<Array<PineTableCell | null>> = Array.from(
        { length: rows },
        () => new Array<PineTableCell | null>(columns).fill(null)
      )
      const id = this.nextTableId++
      this.tables.set(id, { id, position, columns, rows, bgcolor, frameColor, frameWidth, borderColor, borderWidth, cells })
      return { __pineType: 'table', id }
    }

    const id = extractHandleId(arg(args, 0, 'table_id'), 'table')
    if (id === null) return null
    const obj = this.tables.get(id)
    if (!obj) return null

    const getCell = (col: number, row: number): PineTableCell | null => {
      if (row < 0 || row >= obj.rows || col < 0 || col >= obj.columns) return null
      if (!obj.cells[row][col]) obj.cells[row][col] = { text: '' }
      return obj.cells[row][col]
    }

    switch (fn) {
      case 'cell': {
        const col = Math.floor(toNum(arg(args, 1, 'column')) ?? -1)
        const row = Math.floor(toNum(arg(args, 2, 'row')) ?? -1)
        const cell = getCell(col, row)
        if (!cell) return null
        cell.text = toStr(arg(args, 3, 'text', ''))
        const tc = toColorString(arg(args, 6, 'text_color'))
        if (tc) cell.textColor = tc
        const ha = arg(args, 7, 'text_halign')
        if (typeof ha === 'string') cell.textHalign = ha as PineTableCell['textHalign']
        const va = arg(args, 8, 'text_valign')
        if (typeof va === 'string') cell.textValign = va as PineTableCell['textValign']
        const sz = arg(args, 9, 'text_size')
        if (typeof sz === 'string') cell.textSize = sz
        const bg = toColorString(arg(args, 10, 'bgcolor'))
        if (bg) cell.bgcolor = bg
        return null
      }
      case 'cell_set_text': {
        const col = Math.floor(toNum(arg(args, 1, 'column')) ?? -1)
        const row = Math.floor(toNum(arg(args, 2, 'row')) ?? -1)
        const cell = getCell(col, row)
        if (cell) cell.text = toStr(arg(args, 3, 'text', ''))
        return null
      }
      case 'cell_set_bgcolor': {
        const col = Math.floor(toNum(arg(args, 1, 'column')) ?? -1)
        const row = Math.floor(toNum(arg(args, 2, 'row')) ?? -1)
        const cell = getCell(col, row)
        const bg = toColorString(arg(args, 3, 'bgcolor'))
        if (cell && bg) cell.bgcolor = bg
        return null
      }
      case 'cell_set_text_color': {
        const col = Math.floor(toNum(arg(args, 1, 'column')) ?? -1)
        const row = Math.floor(toNum(arg(args, 2, 'row')) ?? -1)
        const cell = getCell(col, row)
        const tc = toColorString(arg(args, 3, 'text_color'))
        if (cell && tc) cell.textColor = tc
        return null
      }
      case 'clear': {
        const sc = Math.max(0, Math.floor(toNum(arg(args, 1, 'start_column', 0)) ?? 0))
        const sr = Math.max(0, Math.floor(toNum(arg(args, 2, 'start_row', 0)) ?? 0))
        const ec = Math.min(obj.columns - 1, Math.floor(toNum(arg(args, 3, 'end_column', obj.columns - 1)) ?? obj.columns - 1))
        const er = Math.min(obj.rows - 1, Math.floor(toNum(arg(args, 4, 'end_row', obj.rows - 1)) ?? obj.rows - 1))
        for (let r = sr; r <= er; r++) {
          for (let c = sc; c <= ec; c++) {
            obj.cells[r][c] = null
          }
        }
        return null
      }
      case 'delete': { this.tables.delete(id); return null }
      default: return null
    }
  }

  snapshot (): {
    lines: PineLineObject[]
    boxes: PineBoxObject[]
    labels: PineLabelObject[]
    tables: PineTableObject[]
  } {
    return {
      lines: Array.from(this.lines.values()),
      boxes: Array.from(this.boxes.values()),
      labels: Array.from(this.labels.values()),
      tables: Array.from(this.tables.values())
    }
  }
}
