import type { OverlayTemplate } from 'klinecharts'

export interface TradingLineData {
  text: string
  color: string
  dashed?: boolean
  kind: 'order' | 'position' | 'liquidation'
}

const tradingLine: OverlayTemplate = {
  name: 'tradingLine',
  totalStep: 2,
  needDefaultPointFigure: false,
  needDefaultXAxisFigure: false,
  needDefaultYAxisFigure: true,
  createPointFigures: ({ coordinates, bounding, overlay }) => {
    if (!coordinates.length) return []
    const y = coordinates[0].y
    const data = (overlay.extendData ?? {}) as Partial<TradingLineData>
    const color = data.color ?? '#2962ff'
    const text = data.text ?? ''
    const dashed = data.dashed ?? data.kind !== 'position'

    const figures: any[] = [
      {
        type: 'line',
        attrs: {
          coordinates: [
            { x: 0, y },
            { x: bounding.width, y }
          ]
        },
        styles: {
          style: dashed ? 'dashed' : 'solid',
          color,
          size: data.kind === 'position' ? 1.5 : 1,
          dashedValue: dashed ? [5, 4] : []
        }
      }
    ]

    if (text) {
      figures.push({
        type: 'text',
        attrs: {
          x: Math.max(8, bounding.width - 10),
          y,
          text,
          align: 'right',
          baseline: 'middle'
        },
        styles: {
          color: '#ffffff',
          backgroundColor: color,
          borderRadius: 4,
          paddingLeft: 7,
          paddingRight: 7,
          paddingTop: 3,
          paddingBottom: 3,
          size: 11,
          weight: '600'
        }
      })
    }

    return figures
  }
}

export default tradingLine
