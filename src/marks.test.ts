import { describe, expect, it } from 'vitest'
import { MARKS_GROUP_ID, SHAPES_GROUP_ID, MarksAndShapesController, type MarksChartAdapter } from './marks'

function createMockChart () {
  const overlays: any[] = []
  const adapter: MarksChartAdapter = {
    createOverlay (value: any) {
      overlays.push(value)
      return value.id ?? null
    },
    removeOverlay (filter: any) {
      for (let i = overlays.length - 1; i >= 0; i--) {
        const matchGroup = !filter?.groupId || overlays[i].groupId === filter.groupId
        const matchId = !filter?.id || overlays[i].id === filter.id
        if (matchGroup && matchId) overlays.splice(i, 1)
      }
    }
  }
  return { adapter, overlays }
}

describe('MarksAndShapesController', () => {
  it('creates and clears host-owned marks in MARKS_GROUP_ID and invokes onClick', () => {
    const mock = createMockChart()
    const ctrl = new MarksAndShapesController(() => mock.adapter)
    const clicked: string[] = []

    ctrl.setMarks([
      { id: 'buy1', timestamp: 1700000000000, price: 60000, label: 'B', shape: 'arrowUp', onClick: m => clicked.push(m.id) },
      { id: 'sell1', timestamp: 1700003600000, price: 62000, label: 'S', shape: 'arrowDown' }
    ])

    expect(mock.overlays).toHaveLength(2)
    expect(mock.overlays.every(o => o.groupId === MARKS_GROUP_ID)).toBe(true)
    mock.overlays[0].onClick()
    expect(clicked).toEqual(['buy1'])

    ctrl.clearMarks()
    expect(mock.overlays).toHaveLength(0)
  })

  it('creates and removes programmatic shapes in SHAPES_GROUP_ID', () => {
    const mock = createMockChart()
    const ctrl = new MarksAndShapesController(() => mock.adapter)

    const id = ctrl.createShape('horizontalStraightLine', {
      points: [{ value: 61500 }],
      styles: { line: { color: '#ff9800' } }
    })
    expect(id).toBe('hc_shape_1')
    expect(mock.overlays).toHaveLength(1)
    expect(mock.overlays[0].groupId).toBe(SHAPES_GROUP_ID)

    ctrl.removeShape(id!)
    expect(mock.overlays).toHaveLength(0)
  })
})
