import type { KLineData } from 'klinecharts'

export const validHistoryCandle = (b: KLineData): boolean =>
  [b.timestamp, b.open, b.high, b.low, b.close].every(Number.isFinite) &&
  b.high >= Math.max(b.open, b.close, b.low) && b.low <= Math.min(b.open, b.close) &&
  (b.volume === undefined || (Number.isFinite(b.volume) && b.volume >= 0))

export function normalizeHistory (bars: KLineData[], from = -Infinity, to = Infinity): KLineData[] {
  const byTime = new Map<number, KLineData>()
  for (const b of bars) if (validHistoryCandle(b) && b.timestamp >= from && b.timestamp <= to) byTime.set(b.timestamp, b)
  return [...byTime.values()].sort((a, b) => a.timestamp - b.timestamp)
}

export class HistoryPager {
  private generation = 0
  private pending: Promise<boolean> | null = null
  private waits = new Set<() => void>()

  reset () { this.generation++; this.pending = null; this.waits.forEach(fn => fn()); this.waits.clear() }

  request (fetchPage: () => Promise<KLineData[]>, commit: (page: KLineData[]) => boolean, onError: (cause: unknown) => void, retry = { attempts: 1, delayMs: 0 }): Promise<boolean> {
    if (this.pending) return this.pending
    const gen = this.generation, current = () => gen === this.generation
    const fetch = async (): Promise<KLineData[]> => {
      for (let i = 0; current(); i++) {
        try { return await fetchPage() } catch (e) {
          if (!current() || i + 1 >= retry.attempts) throw e
          await new Promise<void>(resolve => {
            const cancel = () => { clearTimeout(t); this.waits.delete(cancel); resolve() }
            const t = setTimeout(cancel, retry.delayMs * 2 ** i)
            this.waits.add(cancel)
          })
        }
      }
      return []
    }
    const job = Promise.resolve().then(fetch).then(page => {
      if (!current()) return false
      if (this.pending === job) this.pending = null
      return commit(page)
    }).catch(cause => {
      if (!current()) return false
      if (this.pending === job) this.pending = null
      onError(cause)
      return false
    })
    return (this.pending = job)
  }
}
