import { OverlayTemplate, OverlayFigure, Overlay, Coordinate, utils } from 'klinecharts'
import { createLabel, valueAt, Box, FONT_FAMILY } from './label'

export const TEXT_TOOLS = new Set<string>(['text', 'note', 'callout'])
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
