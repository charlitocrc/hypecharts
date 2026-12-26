import type { OverlayTemplate } from 'klinecharts'

export interface TradingLineData {
  text: string
  color: string
  dashed?: boolean
  lineStyle?: 'solid' | 'dashed' | 'dotted'
  lineWidth?: number
  badgeAlign?: 'left' | 'right'
  kind: 'order' | 'position' | 'liquidation' | 'alert' | 'tp' | 'sl'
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
    const resolvedStyle = data.lineStyle ?? ((data.dashed ?? data.kind !== 'position') ? 'dashed' : 'solid')
    const isDashed = resolvedStyle === 'dashed' || resolvedStyle === 'dotted'
    const dashedValue = resolvedStyle === 'dotted' ? [2, 3] : resolvedStyle === 'dashed' ? [5, 4] : []
    const lineWidth = typeof data.lineWidth === 'number' && data.lineWidth > 0
      ? data.lineWidth
      : (data.kind === 'position' ? 1.5 : 1)
    const alignLeft = data.badgeAlign === 'left'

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
          style: isDashed ? 'dashed' : 'solid',
          color,
          size: lineWidth,
          dashedValue
        }
      }
    ]

    if (text) {
      figures.push({
        type: 'text',
        attrs: {
          x: alignLeft ? 10 : Math.max(8, bounding.width - 10),
          y,
          text,
          align: alignLeft ? 'left' : 'right',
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
