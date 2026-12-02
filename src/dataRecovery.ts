import type { KLineData } from 'klinecharts'
import type { Datafeed, Period, SymbolInfo } from './types'
import { normalizeHistory } from './historyPaging'
import { periodDurationMs } from './symbolSelect'

export interface ConnectionEvent { status: 'connected' | 'disconnected' | 'reconnected'; symbol?: SymbolInfo; exchange?: string; cause?: unknown }

export class ConnectionEvents {
  private listeners = new Set<(event: ConnectionEvent) => void>()
  subscribe = (fn: (event: ConnectionEvent) => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  emit (event: ConnectionEvent) { for (const fn of [...this.listeners]) try { fn(event) } catch (e) { console.error('Connection listener failed', e) } }
  clear () { this.listeners.clear() }
}

export async function fetchRecovery (feed: Datafeed, symbol: SymbolInfo, period: Period, from: number, to: number, current: () => boolean): Promise<KLineData[]> {
  const dur = periodDurationMs(period)
  if (!(dur > 0) || to < from) return []
  if (Math.ceil((to - from + 1) / (dur * 499)) > 40) throw new Error('Recovery window exceeds 20,000 candles')
  const bars: KLineData[] = []
  for (let cursor = from; cursor <= to && current();) {
    const end = Math.min(to, cursor + dur * 499 - 1)
    const page = await feed.getHistoryKLineData(symbol, period, cursor, end)
    if (!current()) return []
    bars.push(...normalizeHistory(page, cursor, end)); cursor = end + 1
  }
  return normalizeHistory(bars)
}

export function mergeRecovered (current: KLineData[], recovered: KLineData[], live: Set<number>): KLineData[] {
  const byTime = new Map(current.map(b => [b.timestamp, b]))
  for (const b of recovered) if (!live.has(b.timestamp)) byTime.set(b.timestamp, b)
  return normalizeHistory([...byTime.values()])
}
