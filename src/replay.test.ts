import { describe, expect, it } from 'vitest'
import type { KLineData } from 'klinecharts'
import { ReplayController, replayIntervalMs } from './replay'

const makeBars = (n: number): KLineData[] =>
  Array.from({ length: n }, (_, i) => ({
    timestamp: 1_700_000_000_000 + i * 60_000,
    open: 100 + i,
    high: 102 + i,
    low: 99 + i,
    close: 101 + i,
    volume: 10
  }))

describe('ReplayController (REPLAY-001)', () => {
  it('starts at an index or timestamp and steps forward/backward accurately', () => {
    const bars = makeBars(10)
    const rc = new ReplayController()

    const initial = rc.start(bars, 4)
    expect(initial).toHaveLength(5)
    expect(rc.getState()).toMatchObject({ status: 'paused', cursor: 4, total: 10, timestamp: bars[4].timestamp })

    const next = rc.stepForward()
    expect(next).toEqual(bars[5])
    expect(rc.getState().cursor).toBe(5)

    const back = rc.stepBackward()
    expect(back).toHaveLength(5)
    expect(rc.getState().cursor).toBe(4)

    const byTs = rc.startAtTimestamp(bars, bars[7].timestamp)
    expect(byTs).toHaveLength(8)
    expect(rc.getState().cursor).toBe(7)
  })

  it('auto-pauses when reaching the final bar and buffers live ticks until stop()', () => {
    const bars = makeBars(4)
    const rc = new ReplayController()
    rc.start(bars, 2)
    rc.setStatus('playing')

    const liveTick: KLineData = {
      timestamp: bars[3].timestamp + 60_000,
      open: 104, high: 106, low: 103, close: 105, volume: 20
    }
    rc.appendLiveBar(liveTick)
    expect(rc.getState().total).toBe(5)

    expect(rc.stepForward()).toEqual(bars[3])
    expect(rc.getState().status).toBe('playing')
    expect(rc.stepForward()).toEqual(liveTick)
    expect(rc.getState().status).toBe('paused')
    expect(rc.stepForward()).toBeNull()

    const restored = rc.stop()
    expect(restored).toHaveLength(5)
    expect(restored[4]).toEqual(liveTick)
    expect(rc.getState().status).toBe('idle')
  })

  it('maps replay speeds to millisecond intervals', () => {
    expect(replayIntervalMs(1)).toBe(1000)
    expect(replayIntervalMs(2)).toBe(500)
    expect(replayIntervalMs(5)).toBe(200)
    expect(replayIntervalMs(10)).toBe(100)
  })
})
