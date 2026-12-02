import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { KLineData } from 'klinecharts'
import { sliceByTimestampRange } from './binarySearch'
import { setByPath, deepClone } from './objectUtils'
import { FlowLoopController, buildCarryForwardBars } from './realtimeController'

const VENDOR_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'vendor', 'klinecharts.js')

function loadVendorIndicators () {
  const source = readFileSync(VENDOR_PATH, 'utf-8')
  const body = source.slice(source.indexOf("'use strict';"), source.lastIndexOf('}));'))
  // eslint-disable-next-line no-new-func
  return new Function('exports', 'window', `
    ${body}
    return { getIndicatorClass: getIndicatorClass };
  `)({}, { requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} })
}

function makeBars (n: number): KLineData[] {
  const bars: KLineData[] = []
  let price = 100
  for (let i = 0; i < n; i++) {
    const open = price
    const close = open + Math.sin(i * 0.3) * 3 + ((i % 5) - 2) * 0.4
    bars.push({
      timestamp: 1_700_000_000_000 + i * 60_000,
      open,
      high: Math.max(open, close) + 1.2,
      low: Math.min(open, close) - 1.1,
      close,
      volume: 100 + (i * 17) % 50
    })
    price = close
  }
  return bars
}

describe('incremental calcTail parity with full calc', () => {
  const { getIndicatorClass } = loadVendorIndicators()

  for (const name of ['MA', 'EMA', 'BOLL', 'MACD', 'RSI', 'VOL']) {
    it(`${name}: calcTail matches full calc on in-place update and multi-bar append`, async () => {
      const Clazz = getIndicatorClass(name)
      const incremental = new Clazz()
      incremental.name = name
      const reference = new Clazz()
      reference.name = name

      const bars = makeBars(120)
      await incremental.calcIndicator(bars)

      // 1) In-place update of the last bar
      bars[bars.length - 1] = { ...bars[bars.length - 1], close: bars[bars.length - 1].close + 4.25, volume: 999 }
      await incremental.calcIndicator(bars, bars.length - 1)
      await reference.calcIndicator(bars)

      const lastInc = incremental.result[bars.length - 1]
      const lastRef = reference.result[bars.length - 1]
      expect(Object.keys(lastInc).sort()).toEqual(Object.keys(lastRef).sort())
      for (const key of Object.keys(lastRef)) {
        expect(lastInc[key]).toBeCloseTo(lastRef[key], 10)
      }

      // 2) Append 5 new bars at once (batch catch-up)
      const dirtyStart = bars.length
      for (let k = 0; k < 5; k++) {
        const prev = bars[bars.length - 1]
        bars.push({
          timestamp: prev.timestamp + 60_000,
          open: prev.close,
          high: prev.close + 2,
          low: prev.close - 1,
          close: prev.close + (k % 2 === 0 ? 1.5 : -0.75),
          volume: 200 + k * 10
        })
      }
      await incremental.calcIndicator(bars, dirtyStart)
      await reference.calcIndicator(bars)

      expect(incremental.result.length).toBe(reference.result.length)
      for (let i = dirtyStart; i < bars.length; i++) {
        const inc = incremental.result[i]
        const ref = reference.result[i]
        for (const key of Object.keys(ref)) {
          expect(inc[key]).toBeCloseTo(ref[key], 10)
        }
      }
    })
  }
})

describe('FlowLoopController demand-driven rAF', () => {
  it('schedules zero frames while inactive and runs only while active', () => {
    let active = false
    let nextId = 1
    let pending: Array<{ id: number, cb: () => void }> = []
    const cancelled = new Set<number>()
    let rafCalls = 0
    let frames = 0
    const activeTransitions: boolean[] = []

    const loop = new FlowLoopController({
      isActive: () => active,
      onActiveChange: a => { activeTransitions.push(a) },
      onFrame: () => { frames++ },
      raf: cb => { rafCalls++; const id = nextId++; pending.push({ id, cb }); return id },
      cancelRaf: id => { cancelled.add(id) }
    })

    loop.sync()
    expect(rafCalls).toBe(0)
    expect(loop.isRunning()).toBe(false)

    active = true
    loop.sync()
    expect(rafCalls).toBe(1)
    expect(loop.isRunning()).toBe(true)
    expect(activeTransitions).toEqual([true])

    // Flush 3 frames
    for (let i = 0; i < 3; i++) {
      const batch = pending
      pending = []
      for (const item of batch) if (!cancelled.has(item.id)) item.cb()
    }
    expect(frames).toBe(3)

    // Deactivate -> cancels queued frame immediately
    active = false
    loop.sync()
    expect(loop.isRunning()).toBe(false)
    expect(activeTransitions).toEqual([true, false])
    const prevFrames = frames
    const batch = pending
    pending = []
    for (const item of batch) if (!cancelled.has(item.id)) item.cb()
    expect(frames).toBe(prevFrames)

    loop.dispose()
  })

  it('buildCarryForwardBars caps at maxSteps', () => {
    const last: KLineData = { timestamp: 1_000_000, open: 50, high: 55, low: 49, close: 52, volume: 10 }
    const bars = buildCarryForwardBars(last, 1_000_000 + 150_000, 90)
    expect(bars.length).toBe(90)
    expect(bars[0].timestamp).toBe(1_001_000)
    expect(bars[89].timestamp).toBe(1_090_000)
    expect(bars[89].close).toBe(52)
  })
})

describe('sliceByTimestampRange', () => {
  it('matches Array.prototype.filter for half-open and inclusive ranges', () => {
    const bars = makeBars(200)
    const left = bars[30].timestamp
    const right = bars[140].timestamp
    expect(sliceByTimestampRange(bars, left, right)).toEqual(
      bars.filter(b => b.timestamp >= left && b.timestamp < right)
    )
    expect(sliceByTimestampRange(bars, left, right, true)).toEqual(
      bars.filter(b => b.timestamp >= left && b.timestamp <= right)
    )
    expect(sliceByTimestampRange(bars, right, Infinity)).toEqual(
      bars.filter(b => b.timestamp >= right)
    )
  })
})

describe('objectUtils (lodash replacement)', () => {
  it('setByPath sets nested dot/bracket keys and blocks prototype pollution', () => {
    const obj: Record<string, any> = {}
    setByPath(obj, 'candle.priceMark.last.show', false)
    setByPath(obj, 'bars[0].upColor', '#00ff00')
    setByPath(obj, '__proto__.polluted', true)
    expect(obj.candle.priceMark.last.show).toBe(false)
    expect(obj.bars[0].upColor).toBe('#00ff00')
    expect(({} as any).polluted).toBeUndefined()
  })

  it('deepClone clones nested structures and preserves function references', () => {
    const fn = () => 'ok'
    const src = { a: { b: [1, { c: 2 }] }, formatter: fn }
    const copy = deepClone(src)
    expect(copy).toEqual(src)
    expect(copy).not.toBe(src)
    expect(copy.a).not.toBe(src.a)
    expect(copy.a.b).not.toBe(src.a.b)
    expect(copy.formatter).toBe(fn)
  })
})
