import type { KLineData } from 'klinecharts'

export interface FlowLoopCallbacks {
  isActive: () => boolean; onActiveChange: (active: boolean) => void; onFrame: () => void
  raf?: (cb: () => void) => number; cancelRaf?: (id: number) => void
}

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

  private setActive (next: boolean) {
    if (next !== this.active) { this.active = next; this.callbacks.onActiveChange(next) }
  }

  sync () {
    if (this.disposed) return
    const next = this.callbacks.isActive()
    this.setActive(next)
    if (next && this.frameId === null) this.frameId = this.raf(this.tick)
    else if (!next && this.frameId !== null) { this.cancelRaf(this.frameId); this.frameId = null }
  }

  private readonly tick = () => {
    this.frameId = null
    if (this.disposed) return
    const next = this.callbacks.isActive()
    this.setActive(next)
    if (!next) return
    this.callbacks.onFrame()
    if (!this.disposed && this.active && this.frameId === null) this.frameId = this.raf(this.tick)
  }

  isRunning () { return this.frameId !== null }
  dispose () { this.disposed = true; if (this.frameId !== null) { this.cancelRaf(this.frameId); this.frameId = null } this.active = false }
}

export function buildCarryForwardBars (last: KLineData | undefined, nowBucket: number, maxSteps = 90): KLineData[] {
  if (!last || nowBucket <= last.timestamp) return []
  const out: KLineData[] = [], close = last.close
  for (let ts = last.timestamp + 1000, i = 0; ts <= nowBucket && i < maxSteps; ts += 1000, i++) {
    out.push({ timestamp: ts, open: close, high: close, low: close, close, volume: 0 })
  }
  return out
}
