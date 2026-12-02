import { OverlayTemplate, OverlayFigure, Coordinate, utils, Overlay } from 'klinecharts'
import { createLabel, valueAt, FONT_FAMILY } from './label'

export type PositionSide = 'longPosition' | 'shortPosition'
export const POSITION_TOOLS = new Set<string>(['longPosition', 'shortPosition'])
export interface PositionStats { targetChange: number; stopChange: number; targetPercent: number; stopPercent: number; ratio: number }
export interface PositionRisk { accountSize?: number; riskPercent?: number }

const PROFIT = { line: '#089981', fill: 'rgba(8, 153, 129, 0.2)' }
const LOSS = { line: '#f23645', fill: 'rgba(242, 54, 69, 0.2)' }
const ENTRY = '#787b86'

export function getPositionCoordinates (side: PositionSide, entry: Coordinate, paneH: number, barSpace: number): Coordinate[] {
  const right = entry.x + Math.max(120, barSpace * 30), dir = side === 'longPosition' ? -1 : 1
  return [entry, { x: right, y: entry.y + dir * paneH * 0.1 }, { x: right, y: entry.y - dir * paneH * 0.05 }]
}

export function getPositionStats (entry: number, target: number, stop: number): PositionStats {
  const tc = Math.abs(target - entry), sc = Math.abs(stop - entry)
  return { targetChange: tc, stopChange: sc, targetPercent: entry ? tc / entry * 100 : 0, stopPercent: entry ? sc / entry * 100 : 0, ratio: sc ? tc / sc : 0 }
}

export const riskOf = (o: Pick<Overlay, 'extendData'> | undefined): PositionRisk => {
  const r = o?.extendData?.risk, pick = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined
  return { accountSize: pick(r?.accountSize), riskPercent: pick(r?.riskPercent) }
}

export const positionSize = (acc: number, pct: number, stop: number): number =>
  acc > 0 && pct > 0 && stop > 0 ? (acc * pct / 100) / stop : 0

const zone = (l: number, r: number, y1: number, y2: number, color: string): OverlayFigure => ({
  type: 'rect', attrs: { x: Math.min(l, r), y: Math.min(y1, y2), width: Math.abs(r - l), height: Math.abs(y2 - y1) }, styles: { style: 'fill', color }
})

const createPosition = (side: PositionSide): OverlayTemplate => ({
  name: side, totalStep: 2, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
  createPointFigures: ({ overlay, coordinates, bounding, barSpace, precision, yAxis }) => {
    if (!coordinates.length) return []
    const [entry, target, stop] = coordinates.length >= 3 ? coordinates : getPositionCoordinates(side, coordinates[0], bounding.height, barSpace.bar)
    const ev = valueAt(overlay.points, 0, entry.y, yAxis), tv = valueAt(overlay.points, 1, target.y, yAxis), sv = valueAt(overlay.points, 2, stop.y, yAxis)
    const st = getPositionStats(ev, tv, sv), fmt = (v: number) => utils.formatPrecision(v, precision.price)
    const risk = riskOf(overlay), riskAmt = risk.accountSize && risk.riskPercent ? risk.accountSize * risk.riskPercent / 100 : 0
    const sz = riskAmt > 0 ? positionSize(risk.accountSize!, risk.riskPercent!, st.stopChange) : 0
    const szLbl = sz > 0 ? ` · Size ${utils.formatPrecision(sz, 4)} · Risk ${utils.formatPrecision(riskAmt, 2)}` : ''
    const l = entry.x, r = target.x, mid = (l + r) / 2, font = { size: 11, family: FONT_FAMILY, padding: 4, color: '#ffffff' }
    const pos = (y: number, away: number) => y <= away ? { y: y - 4, b: 'bottom' as const } : { y: y + 4, b: 'top' as const }
    const tl = pos(target.y, entry.y), sl = pos(stop.y, entry.y)
    return [
      zone(l, r, entry.y, target.y, PROFIT.fill), zone(l, r, entry.y, stop.y, LOSS.fill),
      { type: 'line', attrs: [{ coordinates: [{ x: l, y: target.y }, { x: r, y: target.y }] }], styles: { color: PROFIT.line } },
      { type: 'line', attrs: [{ coordinates: [{ x: l, y: stop.y }, { x: r, y: stop.y }] }], styles: { color: LOSS.line } },
      { type: 'line', attrs: { coordinates: [{ x: l, y: entry.y }, { x: r, y: entry.y }] }, styles: { color: ENTRY } },
      ...createLabel([`Target: ${fmt(tv)} (${st.targetPercent.toFixed(2)}%) ${fmt(st.targetChange)}`], { x: mid, y: tl.y }, 'center', tl.b, { ...font, background: PROFIT.line }).figures,
      ...createLabel([`Stop: ${fmt(sv)} (${st.stopPercent.toFixed(2)}%) ${fmt(st.stopChange)}`], { x: mid, y: sl.y }, 'center', sl.b, { ...font, background: LOSS.line }).figures,
      ...createLabel([`${side === 'longPosition' ? 'Long' : 'Short'} ${fmt(ev)} · R/R ${st.ratio.toFixed(2)}${szLbl}`], { x: mid, y: entry.y }, 'center', 'middle', { ...font, background: ENTRY }).figures
    ]
  },
  performEventPressedMove: ({ points, performPointIndex, performPoint }) => {
    if (performPointIndex === 0 || points.length < 3) return
    const other = points[performPointIndex === 1 ? 2 : 1]
    other.timestamp = performPoint.timestamp; other.dataIndex = performPoint.dataIndex
  }
})

export const longPosition = createPosition('longPosition')
export const shortPosition = createPosition('shortPosition')
