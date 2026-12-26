import type { KLineData } from 'klinecharts'
import { compilePineScript, executePineScript } from './runtime'
import type { CompiledPineScript, PineExecutionResult, PineRunOptions, PineValue } from './types'

/**
 * Stateful live-tick Pine Script execution session.
 *
 * Implements Pine's exact realtime bar model:
 * - On each unconfirmed intrabar tick, `var` variables and `ta.*` state roll back to the
 *   last confirmed bar close so repeated ticks never double-count.
 * - `varip` (intrabar-persistent) variables persist across every tick of the forming bar.
 * - `barstate.isconfirmed`, `barstate.isrealtime`, `barstate.ishistory`, and `barstate.isnew`
 *   reflect the live tick status accurately.
 */
export class PineLiveSession {
  readonly compiled: CompiledPineScript
  private readonly options: PineRunOptions
  private bars: KLineData[] = []
  private varipStore = new Map<string, PineValue>()
  private lastResult: PineExecutionResult | null = null

  constructor (sourceOrCompiled: CompiledPineScript | string, options: PineRunOptions = {}) {
    this.compiled = typeof sourceOrCompiled === 'string'
      ? compilePineScript(sourceOrCompiled)
      : sourceOrCompiled
    this.options = options
  }

  /** Loads initial historical bars (all confirmed). */
  loadBars (bars: KLineData[]): PineExecutionResult {
    this.bars = bars.map(b => ({ ...b }))
    this.varipStore.clear()
    this.lastResult = executePineScript(this.compiled, this.bars, {
      ...this.options,
      _liveContext: {
        varipStore: this.varipStore,
        isConfirmed: true,
        isRealtime: false,
        isNew: true
      }
    })
    return this.lastResult
  }

  /**
   * Processes a live tick on either the current forming bar (same timestamp)
   * or a newly opened bar (newer timestamp).
   */
  updateTick (bar: KLineData, isConfirmed = false): PineExecutionResult {
    const last = this.bars[this.bars.length - 1]
    const isSameBar = last !== undefined && last.timestamp === bar.timestamp
    if (isSameBar) {
      this.bars[this.bars.length - 1] = { ...bar }
    } else {
      this.bars.push({ ...bar })
    }

    this.lastResult = executePineScript(this.compiled, this.bars, {
      ...this.options,
      _liveContext: {
        varipStore: this.varipStore,
        isConfirmed,
        isRealtime: true,
        isNew: !isSameBar
      }
    })
    return this.lastResult
  }

  getBars (): KLineData[] {
    return this.bars
  }

  getLastResult (): PineExecutionResult | null {
    return this.lastResult
  }
}
