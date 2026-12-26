import { describe, expect, it, vi } from 'vitest'
import { ALERTS_GROUP_ID, AlertsOverlayController, formatAlertBadge } from './alerts'

describe('AlertsOverlayController', () => {
  it('creates isolated alert overlays and emits move/delete events', () => {
    const created: any[] = []
    const removed: any[] = []
    const chart = {
      createOverlay: (o: any) => { created.push(o); return o.id },
      removeOverlay: (f: any) => { removed.push(f) }
    }
    const onAlertMove = vi.fn()
    const onAlertDelete = vi.fn()
    const ctrl = new AlertsOverlayController(() => chart as any, { onAlertMove, onAlertDelete })

    ctrl.setAlerts([
      { id: 'a1', price: 100, condition: 'above' },
      { id: 'a2', price: 90, label: 'Support Watch', editable: false, deletable: false }
    ])

    expect(removed).toEqual([{ groupId: ALERTS_GROUP_ID }])
    expect(created).toHaveLength(2)
    expect(created[0].groupId).toBe(ALERTS_GROUP_ID)
    expect(created[0].lock).toBe(false)
    expect(created[1].lock).toBe(true)
    expect(formatAlertBadge({ id: 'a1', price: 100, condition: 'above' })).toContain('100')

    created[0].onPressedMoveEnd({ overlay: { points: [{ value: 105 }] } })
    expect(onAlertMove).toHaveBeenCalledWith({ alert: expect.objectContaining({ id: 'a1', price: 105 }), price: 105 })

    expect(created[0].onRightClick()).toBe(true)
    expect(onAlertDelete).toHaveBeenCalledWith({ alert: expect.objectContaining({ id: 'a1' }) })
    expect(created[1].onRightClick()).toBe(false)

    ctrl.clear()
    expect(ctrl.getAlerts()).toEqual([])
  })
})
