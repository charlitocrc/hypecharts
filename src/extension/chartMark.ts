import type { OverlayTemplate } from 'klinecharts'

export interface ChartMarkRenderData {
  label: string
  color: string
  textColor: string
  shape: 'circle' | 'arrowUp' | 'arrowDown' | 'square' | 'flag'
  size?: number
}

const chartMark: OverlayTemplate = {
  name: 'chartMark',
  totalStep: 2,
  needDefaultPointFigure: false,
  needDefaultXAxisFigure: false,
  needDefaultYAxisFigure: false,
  createPointFigures: ({ coordinates, overlay }) => {
    if (!coordinates.length) return []
    const { x, y } = coordinates[0]
    const data = (overlay.extendData ?? {}) as Partial<ChartMarkRenderData>
    const color = data.color ?? '#2962ff'
    const textColor = data.textColor ?? '#ffffff'
    const label = data.label ?? ''
    const shape = data.shape ?? 'circle'
    const size = typeof data.size === 'number' && data.size > 0 ? data.size : 9

    const figures: any[] = []
    if (shape === 'arrowUp') {
      figures.push({
        type: 'polygon',
        attrs: {
          coordinates: [
            { x, y: y + 4 },
            { x: x - 6, y: y + 14 },
            { x: x + 6, y: y + 14 }
          ]
        },
        styles: { style: 'fill', color }
      })
      if (label) {
        figures.push({
          type: 'text',
          attrs: { x, y: y + 23, text: label, align: 'center', baseline: 'middle' },
          styles: { color, backgroundColor: 'transparent', size: 10, weight: '700' }
        })
      }
    } else if (shape === 'arrowDown') {
      figures.push({
        type: 'polygon',
        attrs: {
          coordinates: [
            { x, y: y - 4 },
            { x: x - 6, y: y - 14 },
            { x: x + 6, y: y - 14 }
          ]
        },
        styles: { style: 'fill', color }
      })
      if (label) {
        figures.push({
          type: 'text',
          attrs: { x, y: y - 23, text: label, align: 'center', baseline: 'middle' },
          styles: { color, backgroundColor: 'transparent', size: 10, weight: '700' }
        })
      }
    } else if (shape === 'square') {
      const half = size
      figures.push({
        type: 'rect',
        attrs: { x: x - half, y: y - half, width: half * 2, height: half * 2 },
        styles: { style: 'fill', color, borderRadius: 2 }
      })
      if (label) {
        figures.push({
          type: 'text',
          attrs: { x, y, text: label, align: 'center', baseline: 'middle' },
          styles: { color: textColor, backgroundColor: 'transparent', size: 10, weight: '700' }
        })
      }
    } else if (shape === 'flag') {
      figures.push(
        {
          type: 'line',
          attrs: { coordinates: [{ x, y }, { x, y: y - 18 }] },
          styles: { style: 'solid', color, size: 1.5 }
        },
        {
          type: 'polygon',
          attrs: {
            coordinates: [
              { x, y: y - 18 },
              { x: x + 12, y: y - 14 },
              { x, y: y - 10 }
            ]
          },
          styles: { style: 'fill', color }
        }
      )
      if (label) {
        figures.push({
          type: 'text',
          attrs: { x: x + 15, y: y - 14, text: label, align: 'left', baseline: 'middle' },
          styles: { color, backgroundColor: 'transparent', size: 10, weight: '700' }
        })
      }
    } else {
      figures.push({
        type: 'circle',
        attrs: { x, y, r: size },
        styles: { style: 'fill', color }
      })
      if (label) {
        figures.push({
          type: 'text',
          attrs: { x, y, text: label, align: 'center', baseline: 'middle' },
          styles: { color: textColor, backgroundColor: 'transparent', size: 10, weight: '700' }
        })
      }
    }

    return figures
  }
}

export default chartMark
