import type { OverlayTemplate } from 'klinecharts'

export interface ChartMarkRenderData {
  label: string
  color: string
  textColor: string
  shape: 'circle' | 'arrowUp' | 'arrowDown'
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
    } else {
      figures.push({
        type: 'circle',
        attrs: { x, y, r: 9 },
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
