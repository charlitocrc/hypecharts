import type { OverlayTemplate } from 'klinecharts'
import type { ComputedSessionOverlay, SessionSpan } from '../sessions'

function lowerBoundNum (arr: number[], target: number): number {
  let lo = 0, hi = arr.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (arr[mid] < target) lo = mid + 1
    else hi = mid
  }
  return lo
}

function lowerBoundSpan (arr: SessionSpan[], target: number): number {
  let lo = 0, hi = arr.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (arr[mid].endIndex < target) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * Single composite overlay rendering visible session break lines and extended-hours
 * shaded spans in O(log N + visible) time via binary search on visible index bounds.
 */
const sessionLayer: OverlayTemplate = {
  name: 'sessionLayer',
  totalStep: 2,
  needDefaultPointFigure: false,
  needDefaultXAxisFigure: false,
  needDefaultYAxisFigure: false,
  createPointFigures: ({ overlay, bounding, xAxis, barSpace }) => {
    const data = overlay.extendData as ComputedSessionOverlay | undefined
    if (!data || !xAxis) return []
    const figures: any[] = []
    const width = bounding.width
    const height = bounding.height
    const half = Math.max(1, barSpace?.halfBar ?? 4)
    const leftIdx = Math.floor(xAxis.convertFromPixel(0)) - 1
    const rightIdx = Math.ceil(xAxis.convertFromPixel(width)) + 1

    const spanStart = lowerBoundSpan(data.extendedSpans, leftIdx)
    for (let i = spanStart; i < data.extendedSpans.length; i++) {
      const span = data.extendedSpans[i]
      if (span.startIndex > rightIdx) break
      const x1 = xAxis.convertToPixel(span.startIndex)
      const x2 = xAxis.convertToPixel(span.endIndex)
      if (!Number.isFinite(x1) || !Number.isFinite(x2)) continue
      const left = Math.max(0, Math.min(x1, x2) - half)
      const right = Math.min(width, Math.max(x1, x2) + half)
      if (right <= left) continue
      figures.push({
        type: 'rect',
        ignoreEvent: true,
        attrs: { x: left, y: 0, width: right - left, height },
        styles: { style: 'fill', color: data.extendedColor }
      })
    }

    const breakStart = lowerBoundNum(data.breakIndices, leftIdx)
    for (let i = breakStart; i < data.breakIndices.length; i++) {
      const idx = data.breakIndices[i]
      if (idx > rightIdx) break
      const x = xAxis.convertToPixel(idx)
      if (!Number.isFinite(x) || x < 0 || x > width) continue
      figures.push({
        type: 'line',
        ignoreEvent: true,
        attrs: { coordinates: [{ x, y: 0 }, { x, y: height }] },
        styles: { style: 'dashed', color: data.breakColor, size: 1, dashedValue: [4, 4] }
      })
    }

    return figures
  }
}

export default sessionLayer
