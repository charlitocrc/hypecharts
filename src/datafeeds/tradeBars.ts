import type { KLineData } from 'klinecharts'
import type { Period } from '../types'

export const SECOND_PERIOD: Period = { multiplier: 1, timespan: 'second', text: '1s' }
export const isSecondPeriod = (p: Period): boolean => p.multiplier === 1 && p.timespan === 'second'
export const isSecondIntervalText = (s: string): boolean => /^\d+s$/.test(s)
export const secondBucket = (timeMs: number): number => Math.floor(timeMs / 1000) * 1000

export interface TradeTick { price: number; size: number; time: number }

export class TradeBarBuilder {
  private bar: KLineData | null = null

  push (tick: TradeTick): KLineData | null {
    if (!Number.isFinite(tick.price) || tick.price <= 0 || !Number.isFinite(tick.time)) return null
    const timestamp = secondBucket(tick.time), size = Number.isFinite(tick.size) && tick.size > 0 ? tick.size : 0
    const bar = this.bar
    if (!bar || timestamp > bar.timestamp) return (this.bar = { timestamp, open: tick.price, high: tick.price, low: tick.price, close: tick.price, volume: size })
    if (timestamp < bar.timestamp) return null
    bar.high = Math.max(bar.high, tick.price); bar.low = Math.min(bar.low, tick.price)
    bar.close = tick.price; bar.volume = (bar.volume ?? 0) + size
    return bar
  }

  current (): KLineData | null { return this.bar }
}

export function barsFromTrades (trades: TradeTick[]): KLineData[] {
  const builder = new TradeBarBuilder(), bars: KLineData[] = []
  let last: KLineData | null = null
  for (const tick of trades.slice().sort((a, b) => a.time - b.time)) {
    const bar = builder.push(tick)
    if (bar && bar !== last) bars.push(bar)
    last = bar ?? last
  }
  return bars
}
