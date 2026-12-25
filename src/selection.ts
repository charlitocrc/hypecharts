import type { ChartSelection, ChartSelectionErrorCode, ChartSelectionRequest } from './types'
import { parsePeriodText } from './aggregate'

export function isSelectionRequest (value: unknown): value is ChartSelectionRequest {
  if (!value || typeof value !== 'object') return false
  const { symbol, period } = value as ChartSelectionRequest
  if (symbol === undefined && period === undefined) return false
  if (symbol !== undefined && !(typeof symbol === 'string' ? symbol.trim().length > 0 : symbol && typeof symbol.ticker === 'string' && symbol.ticker.trim().length > 0)) return false
  if (period !== undefined) {
    if (typeof period === 'string') { if (!parsePeriodText(period)) return false }
    else if (!period || !Number.isInteger(period.multiplier) || period.multiplier <= 0 ||
      !['second', 'minute', 'hour', 'day', 'week', 'month', 'year'].includes(period.timespan) ||
      typeof period.text !== 'string' || !period.text.trim()) return false
  }
  return true
}

const messages: Record<ChartSelectionErrorCode, string> = {
  invalid_request: 'A selection requires a valid symbol or period',
  resolve_failed: 'The selection symbol could not be resolved',
  load_failed: 'The selection market data could not be loaded',
  aborted: 'The selection wait was aborted',
  superseded: 'The selection was superseded by another selection intent',
  disposed: 'The chart was disposed'
}

export class ChartSelectionError extends Error {
  readonly code: ChartSelectionErrorCode
  readonly cause?: unknown
  constructor (code: ChartSelectionErrorCode, cause?: unknown) {
    super(messages[code]); this.name = 'ChartSelectionError'; this.code = code; this.cause = cause
  }
}

interface SelectionOperation {
  promise: Promise<ChartSelection>; resolve: (s: ChartSelection) => void; reject: (e: ChartSelectionError) => void
  release: () => void; activated: boolean; requestId?: number
}

export class SelectionRequests {
  private pending: SelectionOperation | null = null
  constructor (private onResolving: (resolving: boolean) => void) {}

  begin (signal?: AbortSignal): SelectionOperation {
    let resolve!: SelectionOperation['resolve'], reject!: SelectionOperation['reject']
    const promise = new Promise<ChartSelection>((y, n) => { resolve = y; reject = n })
    const op: SelectionOperation = { promise, resolve, reject, release: () => {}, activated: false }
    if (signal?.aborted) { reject(new ChartSelectionError('aborted', signal.reason)); return op }
    this.cancel('superseded')
    this.pending = op
    if (signal) {
      const abort = () => this.fail(op, new ChartSelectionError('aborted', signal.reason))
      signal.addEventListener('abort', abort, { once: true })
      op.release = () => signal.removeEventListener('abort', abort)
    }
    this.onResolving(true)
    return op
  }

  current (op: SelectionOperation) { return this.pending === op }
  activate (op: SelectionOperation) { if (this.current(op)) { op.activated = true; this.onResolving(false) } }
  bind (requestId: number) { if (this.pending?.activated) this.pending.requestId = requestId }
  complete (requestId: number, selection: ChartSelection, error?: ChartSelectionError) {
    const op = this.pending
    if (op?.activated && op.requestId === requestId && !selection.loading) this.finish(op, selection, error)
  }
  fail (op: SelectionOperation, error: ChartSelectionError) { if (this.current(op)) this.finish(op, undefined, error) }
  cancel (code: 'superseded' | 'disposed') { if (this.pending) this.fail(this.pending, new ChartSelectionError(code)) }

  private finish (op: SelectionOperation, selection?: ChartSelection, error?: ChartSelectionError) {
    this.pending = null; op.release(); this.onResolving(false)
    if (error) op.reject(error); else op.resolve(selection!)
  }
}
