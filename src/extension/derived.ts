import { Coordinate, KLineData, OverlayFigure, OverlayTemplate, Point, RectAttrs } from 'klinecharts'
import { buildVolumeProfile, type ProfileRow, type VolumeProfile } from '../volumeProfile'
export type { ProfileRow } from '../volumeProfile'

const BLUE = '#2962ff', GREEN = '#089981', ORANGE = '#ff9800'
const anchored = { needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true }
export const DATA_DRAWING_TOOLS = new Set(['anchoredVwap', 'fixedRangeVolumeProfile', 'anchoredVolumeProfile', 'regressionChannel', 'barsPattern'])

interface SeriesPoint { dataIndex: number; value: number }
interface ProjectedBar { dataIndex: number; open: number; high: number; low: number; close: number }
export interface DerivedDrawingData extends VolumeProfile {
  series?: SeriesPoint[]; upper?: SeriesPoint[]; lower?: SeriesPoint[]; sourceLabel?: string; bars?: ProjectedBar[]; endIndex?: number
}

function resolveIndex (data: KLineData[], pt: Partial<Point>): number {
  if (typeof pt.timestamp === 'number') {
    let lo = 0, hi = data.length - 1
    while (lo <= hi) {
      const m = (lo + hi) >> 1, v = data[m].timestamp
      if (v === pt.timestamp) return m
      if (v < pt.timestamp) lo = m + 1; else hi = m - 1
    }
  }
  return Math.max(0, Math.min(data.length - 1, Math.round(pt.dataIndex ?? 0)))
}

const selectedRange = (data: KLineData[], pts: Array<Partial<Point>>): [number, number] | null => {
  if (!data.length || pts.length < 2) return null
  const a = resolveIndex(data, pts[0]), b = resolveIndex(data, pts[1])
  return [Math.min(a, b), Math.max(a, b)]
}

export function anchoredVwapData (data: KLineData[], anchor: Partial<Point>): DerivedDrawingData {
  if (!data.length) return { series: [] }
  let cVol = 0, cVal = 0
  const series: SeriesPoint[] = []
  for (let i = resolveIndex(data, anchor); i < data.length; i++) {
    const b = data[i], v = Math.max(0, b.volume ?? 0)
    cVol += v; cVal += ((b.high + b.low + b.close) / 3) * v
    if (cVol > 0) series.push({ dataIndex: i, value: cVal / cVol })
  }
  return { series }
}

export function regressionChannelData (data: KLineData[], pts: Array<Partial<Point>>): DerivedDrawingData {
  const range = selectedRange(data, pts)
  if (!range) return {}
  const [start, end] = range, n = end - start + 1
  if (n < 2) return {}
  const sx = n * (n - 1) / 2, sx2 = n * (n - 1) * (2 * n - 1) / 6, den = n * sx2 - sx * sx
  let sy = 0, sxy = 0
  for (let i = 0; i < n; i++) { const c = data[start + i].close; sy += c; sxy += i * c }
  const slope = den ? (n * sxy - sx * sy) / den : 0, ic = (sy - slope * sx) / n
  let sq = 0
  for (let i = 0; i < n; i++) { const r = data[start + i].close - (ic + slope * i); sq += r * r }
  const dev = Math.sqrt(sq / n) * 2, last = ic + slope * (n - 1)
  return {
    series: [{ dataIndex: start, value: ic }, { dataIndex: end, value: last }],
    upper: [{ dataIndex: start, value: ic + dev }, { dataIndex: end, value: last + dev }],
    lower: [{ dataIndex: start, value: ic - dev }, { dataIndex: end, value: last - dev }]
  }
}

export const profileRowColor = (row: ProfileRow): string =>
  row.poc ? ORANGE : row.valueArea ? 'rgba(41, 98, 255, 0.52)' : 'rgba(120, 123, 134, 0.30)'

export function volumeProfileRange (data: KLineData[], start: number, end: number, rows = 24, va = 0.7): VolumeProfile {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return {}
  const from = Math.max(0, Math.floor(start)), to = Math.min(data.length - 1, Math.floor(end))
  return from > to ? {} : buildVolumeProfile(data.slice(from, to + 1), rows, va)
}

export function volumeProfileData (data: KLineData[], pts: Array<Partial<Point>>, rows = 24, va = 0.7, src?: KLineData[]): DerivedDrawingData {
  const range = selectedRange(data, pts)
  if (!range) return {}
  if (src) {
    const from = data[range[0]].timestamp, to = data[range[1] + 1]?.timestamp ?? Infinity
    return buildVolumeProfile(src.filter(b => b.timestamp >= from && b.timestamp < to), rows, va)
  }
  return volumeProfileRange(data, range[0], range[1], rows, va)
}

export function barsPatternData (data: KLineData[], pts: Array<Partial<Point>>): DerivedDrawingData {
  const range = pts.length >= 3 ? selectedRange(data, pts) : null
  if (!range) return {}
  const [start, end] = range
  const target = typeof pts[2].dataIndex === 'number' ? Math.round(pts[2].dataIndex) : resolveIndex(data, pts[2])
  const delta = (pts[2].value ?? data[target]?.close ?? data[start].close) - data[start].close
  const series: SeriesPoint[] = [], bars: ProjectedBar[] = []
  for (let i = start; i <= end; i++) {
    const dataIndex = target + i - start, b = data[i]
    series.push({ dataIndex, value: b.close + delta })
    bars.push({ dataIndex, open: b.open + delta, high: b.high + delta, low: b.low + delta, close: b.close + delta })
  }
  return { series, bars }
}

export function anchoredVolumeProfileData (data: KLineData[], anchor: Partial<Point>, rows = 24, va = 0.7): DerivedDrawingData {
  if (!data.length) return {}
  const start = resolveIndex(data, anchor)
  const end = data.length - 1
  return { ...volumeProfileRange(data, start, end, rows, va), endIndex: end }
}

export function buildDerivedDrawingData (name: string, data: KLineData[], pts: Array<Partial<Point>>): DerivedDrawingData | null {
  if (name === 'anchoredVwap') return pts.length ? anchoredVwapData(data, pts[0]) : {}
  if (name === 'fixedRangeVolumeProfile') return volumeProfileData(data, pts)
  if (name === 'anchoredVolumeProfile') return pts.length ? anchoredVolumeProfileData(data, pts[0]) : {}
  if (name === 'regressionChannel') return regressionChannelData(data, pts)
  if (name === 'barsPattern') return barsPatternData(data, pts)
  return null
}

const toCoords = (s: SeriesPoint[] | undefined, xA: any, yA: any): Coordinate[] =>
  s && xA && yA ? s.map(p => ({ x: xA.convertToPixel(p.dataIndex), y: yA.convertToPixel(p.value) })) : []

export const anchoredVwap: OverlayTemplate = {
  ...anchored, name: 'anchoredVwap', totalStep: 2,
  createPointFigures: ({ overlay, xAxis, yAxis }) => ({ type: 'line', attrs: { coordinates: toCoords(overlay.extendData?.series, xAxis, yAxis) }, styles: { color: ORANGE, size: 2 } })
}

export const regressionChannel: OverlayTemplate = {
  ...anchored, name: 'regressionChannel', totalStep: 3,
  createPointFigures: ({ overlay, xAxis, yAxis }) => {
    const mid = toCoords(overlay.extendData?.series, xAxis, yAxis), up = toCoords(overlay.extendData?.upper, xAxis, yAxis), lo = toCoords(overlay.extendData?.lower, xAxis, yAxis)
    return [
      ...(up.length === 2 && lo.length === 2 ? [{ type: 'polygon' as const, ignoreEvent: true, attrs: { coordinates: [up[0], up[1], lo[1], lo[0]] }, styles: { style: 'fill', color: 'rgba(41, 98, 255, 0.10)' } }] : []),
      { type: 'line', attrs: [{ coordinates: up }, { coordinates: lo }], styles: { color: BLUE } },
      { type: 'line', attrs: { coordinates: mid }, styles: { color: BLUE, style: 'dashed' } }
    ]
  }
}

export const fixedRangeVolumeProfile: OverlayTemplate = {
  ...anchored, name: 'fixedRangeVolumeProfile', totalStep: 3,
  createPointFigures: ({ overlay, coordinates: c, yAxis }) => {
    const rows = overlay.extendData?.profile as ProfileRow[] | undefined, maxV = Number(overlay.extendData?.maxVolume ?? 0)
    if (c.length < 2 || !yAxis || !rows || maxV <= 0) return []
    const left = Math.min(c[0].x, c[1].x), right = Math.max(c[0].x, c[1].x), width = Math.max(1, right - left)
    const figs: OverlayFigure[] = []
    let poc: ProfileRow | undefined, vaLo: ProfileRow | undefined, vaHi: ProfileRow | undefined
    for (const r of rows) {
      if (r.poc) poc = r
      if (r.valueArea) { vaLo = vaLo ?? r; vaHi = r }
      const y1 = yAxis.convertToPixel(r.high), y2 = yAxis.convertToPixel(r.low), rw = width * r.volume / maxV
      figs.push({ type: 'rect', ignoreEvent: true, attrs: { x: right - rw, y: Math.min(y1, y2), width: rw, height: Math.max(1, Math.abs(y2 - y1)) }, styles: { style: 'fill', color: profileRowColor(r) } })
    }
    if (poc) { const y = yAxis.convertToPixel((poc.low + poc.high) / 2); figs.push({ type: 'line', attrs: { coordinates: [{ x: left, y }, { x: right, y }] }, styles: { color: ORANGE } }) }
    if (vaLo && vaHi) {
      const yL = yAxis.convertToPixel(vaLo.low), yH = yAxis.convertToPixel(vaHi.high)
      figs.push({ type: 'line', attrs: [{ coordinates: [{ x: left, y: yL }, { x: right, y: yL }] }, { coordinates: [{ x: left, y: yH }, { x: right, y: yH }] }], styles: { color: BLUE, style: 'dashed' } })
    }
    const pTop = yAxis.convertToPixel(rows[rows.length - 1].high), pBot = yAxis.convertToPixel(rows[0].low), topY = Math.min(pTop, pBot)
    figs.push({ type: 'rect', attrs: { x: left, y: topY, width, height: Math.abs(pBot - pTop) }, styles: { style: 'stroke', color: 'rgba(120, 123, 134, 0.55)' } })
    if (overlay.extendData?.sourceLabel) figs.push({ type: 'text', ignoreEvent: true, attrs: { x: left + 4, y: topY + 12, text: overlay.extendData.sourceLabel }, styles: { color: '#929AA5', size: 10 } })
    return figs
  }
}

export const barsPattern: OverlayTemplate = {
  ...anchored, name: 'barsPattern', totalStep: 4,
  createPointFigures: ({ overlay, coordinates, xAxis, yAxis, barSpace }) => {
    const figs: OverlayFigure[] = [{ type: 'line', attrs: { coordinates: coordinates.slice(0, 2) }, styles: { color: 'rgba(120, 123, 134, 0.75)', style: 'dashed' } }]
    const bars = overlay.extendData?.bars as ProjectedBar[] | undefined
    if (!xAxis || !yAxis || !bars) return figs
    const hw = Math.max(1, Math.min(5, barSpace.bar * 0.32))
    const upW: Array<{ coordinates: Coordinate[] }> = [], dnW: Array<{ coordinates: Coordinate[] }> = []
    const upB: RectAttrs[] = [], dnB: RectAttrs[] = []
    for (const b of bars) {
      const x = xAxis.convertToPixel(b.dataIndex), o = yAxis.convertToPixel(b.open), cl = yAxis.convertToPixel(b.close)
      ;(b.close >= b.open ? upW : dnW).push({ coordinates: [{ x, y: yAxis.convertToPixel(b.high) }, { x, y: yAxis.convertToPixel(b.low) }] })
      ;(b.close >= b.open ? upB : dnB).push({ x: x - hw, y: Math.min(o, cl), width: hw * 2, height: Math.max(1, Math.abs(cl - o)) })
    }
    for (const [w, b, color] of [[upW, upB, GREEN], [dnW, dnB, '#f23645']] as const) {
      if (w.length) figs.push({ type: 'line', ignoreEvent: true, attrs: w, styles: { color } }, { type: 'rect', ignoreEvent: true, attrs: b, styles: { style: 'stroke_fill', color } })
    }
    return figs
  }
}

export const anchoredVolumeProfile: OverlayTemplate = {
  ...anchored, name: 'anchoredVolumeProfile', totalStep: 2,
  createPointFigures: ({ overlay, coordinates: c, xAxis, yAxis, bounding }) => {
    const rows = overlay.extendData?.profile as ProfileRow[] | undefined, maxV = Number(overlay.extendData?.maxVolume ?? 0)
    if (!c.length || !yAxis || !rows || maxV <= 0) return []
    const left = c[0].x
    const endIdx = typeof overlay.extendData?.endIndex === 'number' ? overlay.extendData.endIndex : undefined
    const rightRaw = endIdx !== undefined && xAxis ? xAxis.convertToPixel(endIdx) : bounding.width
    const right = Math.max(left + 40, Math.min(bounding.width, rightRaw))
    const maxBarW = Math.max(24, Math.min(180, (right - left) * 0.4))
    const figs: OverlayFigure[] = [
      { type: 'line', attrs: { coordinates: [{ x: left, y: 0 }, { x: left, y: bounding.height }] }, styles: { color: 'rgba(120, 123, 134, 0.55)', style: 'dashed' } }
    ]
    let poc: ProfileRow | undefined, vaLo: ProfileRow | undefined, vaHi: ProfileRow | undefined
    for (const r of rows) {
      if (r.poc) poc = r
      if (r.valueArea) { vaLo = vaLo ?? r; vaHi = r }
      const y1 = yAxis.convertToPixel(r.high), y2 = yAxis.convertToPixel(r.low), rw = maxBarW * r.volume / maxV
      figs.push({ type: 'rect', ignoreEvent: true, attrs: { x: left, y: Math.min(y1, y2), width: rw, height: Math.max(1, Math.abs(y2 - y1)) }, styles: { style: 'fill', color: profileRowColor(r) } })
    }
    if (poc) {
      const y = yAxis.convertToPixel((poc.low + poc.high) / 2)
      figs.push({ type: 'line', attrs: { coordinates: [{ x: left, y }, { x: right, y }] }, styles: { color: ORANGE } })
    }
    if (vaLo && vaHi) {
      const yL = yAxis.convertToPixel(vaLo.low), yH = yAxis.convertToPixel(vaHi.high)
      figs.push({ type: 'line', attrs: [{ coordinates: [{ x: left, y: yL }, { x: right, y: yL }] }, { coordinates: [{ x: left, y: yH }, { x: right, y: yH }] }], styles: { color: BLUE, style: 'dashed' } })
    }
    return figs
  }
}

export default [anchoredVwap, fixedRangeVolumeProfile, anchoredVolumeProfile, regressionChannel, barsPattern]
