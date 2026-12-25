import { describe, expect, it, vi } from 'vitest'
import { TypedEventEmitter, type ChartEventMap } from './events'

describe('TypedEventEmitter', () => {
  it('delivers typed payloads and supports unsubscribing', () => {
    const bus = new TypedEventEmitter<ChartEventMap>()
    const themes: string[] = []
    const unsub = bus.on('theme', t => themes.push(t))
    expect(bus.listenerCount('theme')).toBe(1)

    bus.emit('theme', 'matrix')
    bus.emit('theme', 'graphite')
    expect(themes).toEqual(['matrix', 'graphite'])

    unsub()
    expect(bus.listenerCount('theme')).toBe(0)
    bus.emit('theme', 'dark')
    expect(themes).toEqual(['matrix', 'graphite'])
  })

  it('isolates failing listeners so remaining listeners still run', () => {
    const bus = new TypedEventEmitter<ChartEventMap>()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const received: number[] = []

    bus.on('visibleRange', () => { throw new Error('boom') })
    bus.on('visibleRange', r => received.push(r.from, r.to))

    bus.emit('visibleRange', { from: 10, to: 50 })
    expect(received).toEqual([10, 50])
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })

  it('clears all listeners on clear()', () => {
    const bus = new TypedEventEmitter<ChartEventMap>()
    let called = 0
    bus.on('dispose', () => { called++ })
    bus.clear()
    bus.emit('dispose', undefined)
    expect(called).toBe(0)
  })
})
