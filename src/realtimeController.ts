import type { KLineData } from 'klinecharts'

export interface FlowLoopCallbacks {
  isActive: () => boolean
  onActiveChange: (active: boolean) => void
  onFrame: () => void
  raf?: (cb: () => void) => number
  cancelRaf?: (id: number) => void
}

/**
 * Demand-driven animation loop for 1s live-flow charts.
 * Unlike an always-on requestAnimationFrame loop, this schedules zero frames
 * when inactive (non-second periods, hidden tab, loading, or scrolled away).
 */
export class FlowLoopController {
  private frameId: number | null = null
  private active = false
  private disposed = false
  private readonly raf: (cb: () => void) => number
  private readonly cancelRaf: (id: number) => void

  constructor (private readonly callbacks: FlowLoopCallbacks) {
    this.raf = callbacks.raf ?? (cb => requestAnimationFrame(cb))
    this.cancelRaf = callbacks.cancelRaf ?? (id => cancelAnimationFrame(id))
  }

  /** Re-evaluate whether the flow loop should be running and start/stop accordingly. */
  sync (): void {
    if (this.disposed) return
    const nextActive = this.callbacks.isActive()
    if (nextActive !== this.active) {
      this.active = nextActive
      this.callbacks.onActiveChange(nextActive)
    }
    if (nextActive && this.frameId === null) {
      this.frameId = this.raf(this.tick)
    } else if (!nextActive && this.frameId !== null) {
      this.cancelRaf(this.frameId)
      this.frameId = null
    }
  }

  private readonly tick = (): void => {
    this.frameId = null
    if (this.disposed) return
    const stillActive = this.callbacks.isActive()
    if (stillActive !== this.active) {
      this.active = stillActive
      this.callbacks.onActiveChange(stillActive)
    }
    if (!stillActive) return
    this.callbacks.onFrame()
    if (!this.disposed && this.active && this.frameId === null) {
      this.frameId = this.raf(this.tick)
    }
  }

  isRunning (): boolean {
    return this.frameId !== null
  }

  dispose (): void {
    this.disposed = true
    if (this.frameId !== null) {
      this.cancelRaf(this.frameId)
      this.frameId = null
    }
    this.active = false
  }
}

/** Compute carry-forward 1s bars between `last.timestamp` and `nowBucket` (capped at `maxSteps`). */
export function buildCarryForwardBars (last: KLineData | undefined, nowBucket: number, maxSteps = 90): KLineData[] {
  if (!last || nowBucket <= last.timestamp) return []
  const out: KLineData[] = []
  let ts = last.timestamp
  const close = last.close
  let guard = 0
  while (ts < nowBucket && guard++ < maxSteps) {
    ts += 1000
    out.push({ timestamp: ts, open: close, high: close, low: close, close, volume: 0 })
  }
  return out
}
