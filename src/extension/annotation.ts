import { OverlayTemplate, OverlayFigure, Overlay, Coordinate, utils } from 'klinecharts'
import { createLabel, valueAt, Box, FONT_FAMILY } from './label'

export const TEXT_TOOLS = new Set<string>(['text', 'note', 'callout', 'priceNote', 'pin', 'table', 'comment', 'signpost'])
export type LabelAlign = 'left' | 'center' | 'right'
export type LabelBaseline = 'top' | 'middle' | 'bottom'
export const labelAlignOf = (o: Overlay): LabelAlign => o.extendData?.align === 'center' || o.extendData?.align === 'right' ? o.extendData.align : 'left'
export const labelBaselineOf = (o: Overlay): LabelBaseline => o.extendData?.baseline === 'middle' || o.extendData?.baseline === 'bottom' ? o.extendData.baseline : 'top'

const ACCENT = '#2962ff'
const BUBBLE = { size: 13, family: FONT_FAMILY, padding: 6, color: '#ffffff', background: ACCENT, radius: 4 }
const base = { needDefaultPointFigure: true, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false }

export const getText = (o: Pick<Overlay, 'extendData'>): string => typeof o.extendData?.text === 'string' ? o.extendData.text : ''
const textLines = (o: Overlay) => { const t = getText(o); return t.trim() ? t.split('\n') : ['Text'] }

export function bubblePointer (box: Box, tip: Coordinate, w = 12): Coordinate[] {
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2, dx = tip.x - cx, dy = tip.y - cy
  const len = Math.hypot(dx, dy) || 1, nx = -dy / len * w / 2, ny = dx / len * w / 2
  return [{ x: cx + nx, y: cy + ny }, tip, { x: cx - nx, y: cy - ny }]
}
const pointer = (box: Box, tip: Coordinate): OverlayFigure => ({
  type: 'polygon', attrs: { coordinates: bubblePointer(box, tip) }, styles: { style: 'fill', color: ACCENT }
})

export const text: OverlayTemplate = {
  ...base, name: 'text', totalStep: 2,
  createPointFigures: ({ overlay, coordinates: [pt] }) => !pt ? [] : createLabel(
    textLines(overlay), pt, labelAlignOf(overlay), labelBaselineOf(overlay),
    { size: 14, family: FONT_FAMILY, padding: 2, color: getText(overlay).trim() ? ACCENT : '#787b86', background: 'rgba(0, 0, 0, 0)' }, false
  ).figures
}

export const note: OverlayTemplate = {
  ...base, name: 'note', totalStep: 2,
  createPointFigures: ({ overlay, coordinates: [pt] }) => !pt ? [] : [
    { type: 'line', attrs: { coordinates: [pt, { x: pt.x, y: pt.y - 10 }] }, styles: { color: ACCENT, size: 2 } },
    { type: 'circle', attrs: { x: pt.x, y: pt.y - 16, r: 6 }, styles: { style: 'fill', color: ACCENT } },
    ...createLabel(textLines(overlay), { x: pt.x, y: pt.y - 26 }, 'center', 'bottom', BUBBLE, false).figures
  ]
}

export const callout: OverlayTemplate = {
  ...base, name: 'callout', totalStep: 3,
  createPointFigures: ({ overlay, coordinates: [tip, center] }) => {
    if (!center) return []
    const lbl = createLabel(textLines(overlay), center, 'center', 'middle', BUBBLE, false)
    return [pointer(lbl.box, tip), ...lbl.figures]
  }
}

export const priceLabel: OverlayTemplate = {
  ...base, name: 'priceLabel', totalStep: 2, needDefaultYAxisFigure: true,
  createPointFigures: ({ overlay, coordinates: [tip], precision, yAxis }) => {
    if (!tip) return []
    const lbl = createLabel([utils.formatPrecision(valueAt(overlay.points, 0, tip.y, yAxis), precision.price)], { x: tip.x + 8, y: tip.y - 12 }, 'left', 'bottom', BUBBLE, false)
    return [pointer(lbl.box, tip), ...lbl.figures]
  }
}

export const priceNote: OverlayTemplate = {
  ...base, name: 'priceNote', totalStep: 3, needDefaultYAxisFigure: true,
  createPointFigures: ({ overlay, coordinates: [tip, boxPos], precision, yAxis }) => {
    if (!tip) return []
    const price = utils.formatPrecision(valueAt(overlay.points, 0, tip.y, yAxis), precision.price)
    const noteText = getText(overlay).trim()
    const lines = noteText ? [price, ...noteText.split('\n')] : [price]
    const anchor = boxPos ?? { x: tip.x + 12, y: tip.y - 24 }
    const lbl = createLabel(lines, anchor, 'center', 'middle', BUBBLE, false)
    return [
      { type: 'line', attrs: { coordinates: [tip, anchor] }, styles: { color: ACCENT, size: 1.5 } },
      { type: 'circle', attrs: { x: tip.x, y: tip.y, r: 3.5 }, styles: { style: 'fill', color: ACCENT } },
      ...lbl.figures
    ]
  }
}

export const pin: OverlayTemplate = {
  ...base, name: 'pin', totalStep: 2,
  createPointFigures: ({ overlay, coordinates: [pt] }) => {
    if (!pt) return []
    const head: Coordinate = { x: pt.x, y: pt.y - 18 }
    const figs: OverlayFigure[] = [
      { type: 'polygon', attrs: { coordinates: [pt, { x: pt.x - 6, y: pt.y - 14 }, { x: pt.x + 6, y: pt.y - 14 }] }, styles: { style: 'fill', color: ACCENT } },
      { type: 'circle', attrs: { x: head.x, y: head.y, r: 7 }, styles: { style: 'fill', color: ACCENT } },
      { type: 'circle', ignoreEvent: true, attrs: { x: head.x, y: head.y, r: 2.5 }, styles: { style: 'fill', color: '#ffffff' } }
    ]
    const label = getText(overlay).trim()
    if (label) figs.push(...createLabel(label.split('\n'), { x: pt.x, y: pt.y - 28 }, 'center', 'bottom', BUBBLE, false).figures)
    return figs
  }
}

export function parseTableRows (raw: string): string[][] {
  const src = raw.trim() ? raw.trim().split('\n') : ['Level | Note', 'Support | Watch']
  const rows = src.map(line => line.split('|').map(cell => cell.trim()))
  const cols = Math.max(1, ...rows.map(r => r.length))
  return rows.map(r => Array.from({ length: cols }, (_, i) => r[i] ?? ''))
}

export const table: OverlayTemplate = {
  ...base, name: 'table', totalStep: 2,
  createPointFigures: ({ overlay, coordinates: [pt] }) => {
    if (!pt) return []
    const rows = parseTableRows(getText(overlay))
    const cols = rows[0].length
    const colWidths = Array.from({ length: cols }, (_, c) =>
      Math.max(54, ...rows.map(r => r[c].length * 7.5 + 16))
    )
    const rowH = 22
    const totalW = colWidths.reduce((s, w) => s + w, 0)
    const totalH = rows.length * rowH
    const figs: OverlayFigure[] = [
      { type: 'rect', attrs: { x: pt.x, y: pt.y, width: totalW, height: totalH }, styles: { style: 'stroke_fill', color: 'rgba(28, 30, 36, 0.92)', borderColor: '#4c525e', borderSize: 1 } },
      { type: 'rect', ignoreEvent: true, attrs: { x: pt.x, y: pt.y, width: totalW, height: rowH }, styles: { style: 'fill', color: 'rgba(41, 98, 255, 0.25)' } }
    ]
    const gridLines: Array<{ coordinates: Coordinate[] }> = []
    for (let r = 1; r < rows.length; r++) {
      gridLines.push({ coordinates: [{ x: pt.x, y: pt.y + r * rowH }, { x: pt.x + totalW, y: pt.y + r * rowH }] })
    }
    let cx = pt.x
    for (let c = 0; c < cols; c++) {
      if (c > 0) gridLines.push({ coordinates: [{ x: cx, y: pt.y }, { x: cx, y: pt.y + totalH }] })
      for (let r = 0; r < rows.length; r++) {
        figs.push({
          type: 'text',
          ignoreEvent: true,
          attrs: { x: cx + 8, y: pt.y + r * rowH + rowH / 2, text: rows[r][c], align: 'left', baseline: 'middle' },
          styles: { color: '#f2f4f8', size: 12, family: FONT_FAMILY }
        })
      }
      cx += colWidths[c]
    }
    if (gridLines.length) figs.push({ type: 'line', ignoreEvent: true, attrs: gridLines, styles: { color: '#4c525e', size: 1 } })
    return figs
  }
}

export const comment: OverlayTemplate = {
  ...base, name: 'comment', totalStep: 2,
  createPointFigures: ({ overlay, coordinates: [pt] }) => {
    if (!pt) return []
    const lbl = createLabel(textLines(overlay), { x: pt.x, y: pt.y - 12 }, 'center', 'bottom', { ...BUBBLE, radius: 10 }, false)
    return [pointer(lbl.box, pt), ...lbl.figures]
  }
}

export const signpost: OverlayTemplate = {
  ...base, name: 'signpost', totalStep: 2,
  createPointFigures: ({ overlay, coordinates: [pt] }) => {
    if (!pt) return []
    const raw = getText(overlay).trim()
    const figs: OverlayFigure[] = [
      { type: 'line', attrs: { coordinates: [pt, { x: pt.x, y: pt.y - 18 }] }, styles: { color: ACCENT, size: 2 } },
      ...createLabel([raw || '★'], { x: pt.x, y: pt.y - 18 }, 'center', 'bottom', { ...BUBBLE, radius: 10 }, false).figures
    ]
    return figs
  }
}

export const flagMark: OverlayTemplate = {
  ...base, name: 'flagMark', totalStep: 2,
  createPointFigures: ({ coordinates: [pt] }) => !pt ? [] : [
    { type: 'line', attrs: { coordinates: [pt, { x: pt.x, y: pt.y - 24 }] }, styles: { color: '#f23645', size: 2 } },
    {
      type: 'polygon',
      attrs: { coordinates: [{ x: pt.x, y: pt.y - 24 }, { x: pt.x + 16, y: pt.y - 18 }, { x: pt.x, y: pt.y - 12 }] },
      styles: { style: 'fill', color: '#f23645' }
    }
  ]
}
