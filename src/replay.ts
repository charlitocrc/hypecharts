import type { KLineData } from 'klinecharts'

export type ReplayStatus = 'idle' | 'picking' | 'paused' | 'playing'
export type ReplaySpeed = 1 | 2 | 5 | 10

export const REPLAY_SPEEDS: ReplaySpeed[] = [1, 2, 5, 10]
export const replayIntervalMs = (speed: ReplaySpeed): number => Math.round(1000 / speed)

export interface ReplayState {
  status: ReplayStatus
  cursor: number
  total: number
  speed: ReplaySpeed
  timestamp?: number
}

export class ReplayController {
  private _bars: KLineData[] = []
  private _status: ReplayStatus = 'idle'
  private _cursor = 0
  private _speed: ReplaySpeed = 2

  getState (): ReplayState {
    return {
      status: this._status,
      cursor: this._cursor,
      total: this._bars.length,
      speed: this._speed,
      timestamp: this._bars[this._cursor]?.timestamp
    }
  }

  isActive (): boolean {
    return this._status === 'paused' || this._status === 'playing'
  }

  enterPicking (): ReplayState {
    if (this._status === 'playing') this._status = 'paused'
    this._status = 'picking'
    return this.getState()
  }

  start (bars: KLineData[], startIndex: number): KLineData[] | null {
    if (bars.length < 2) return null
    this._bars = bars.slice()
    this._cursor = Math.max(0, Math.min(this._bars.length - 1, Math.floor(startIndex)))
    this._status = 'paused'
    return this._bars.slice(0, this._cursor + 1)
  }

  startAtTimestamp (bars: KLineData[], timestamp: number): KLineData[] | null {
    if (bars.length < 2) return null
    let idx = bars.findIndex(b => b.timestamp >= timestamp)
    if (idx < 0) idx = bars.length - 1
    return this.start(bars, Math.max(1, idx))
  }

  setStatus (status: 'paused' | 'playing'): ReplayState {
    if (this.isActive()) this._status = status
    return this.getState()
  }

  setSpeed (speed: ReplaySpeed): ReplayState {
    this._speed = speed
    return this.getState()
  }

  stepForward (): KLineData | null {
    if (!this.isActive()) return null
    if (this._cursor >= this._bars.length - 1) {
      this._status = 'paused'
      return null
    }
    this._cursor += 1
    if (this._cursor >= this._bars.length - 1) this._status = 'paused'
    return this._bars[this._cursor]
  }

  stepBackward (): KLineData[] | null {
    if (!this.isActive() || this._cursor <= 0) return null
    this._cursor -= 1
    return this._bars.slice(0, this._cursor + 1)
  }

  jumpTo (index: number): KLineData[] | null {
    if (!this.isActive() || !this._bars.length) return null
    this._cursor = Math.max(0, Math.min(this._bars.length - 1, Math.floor(index)))
    if (this._cursor >= this._bars.length - 1) this._status = 'paused'
    return this._bars.slice(0, this._cursor + 1)
  }

  appendLiveBar (bar: KLineData): void {
    if (!this._bars.length) return
    const last = this._bars[this._bars.length - 1]
    if (bar.timestamp === last.timestamp) this._bars[this._bars.length - 1] = bar
    else if (bar.timestamp > last.timestamp) this._bars.push(bar)
  }

  stop (): KLineData[] {
    const restored = this._bars.slice()
    this._bars = []
    this._cursor = 0
    this._status = 'idle'
    return restored
  }
}
