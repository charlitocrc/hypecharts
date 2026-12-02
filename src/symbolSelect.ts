import type { Period, SymbolInfo } from './types'

const TIMESPAN_MS: Record<string, number> = {
  second: 1000, minute: 60e3, hour: 3600e3, day: 86400e3, week: 7 * 86400e3, month: 30 * 86400e3, year: 365 * 86400e3
}
const samePeriod = (a: Period, b: Period) => a.multiplier === b.multiplier && a.timespan === b.timespan

export function parseSymbolName (name: string): { exchange?: string, ticker: string } {
  const t = name.trim(), sep = t.indexOf(':')
  return sep <= 0 || sep === t.length - 1 ? { ticker: t } : { exchange: t.slice(0, sep).trim().toUpperCase(), ticker: t.slice(sep + 1).trim() }
}

export const qualifiedSymbolName = (s: SymbolInfo): string => s.exchange ? `${s.exchange}:${s.ticker}` : s.ticker
export const periodDurationMs = (p: Period): number => (TIMESPAN_MS[p.timespan] ?? 0) * p.multiplier

export function snapPeriod (period: Period, candidates: Period[]): Period | null {
  if (!candidates.length) return null
  if (candidates.some(c => samePeriod(c, period))) return period
  const same = candidates.filter(c => c.timespan === period.timespan)
  if (same.length) return same.reduce((a, b) => Math.abs(b.multiplier - period.multiplier) <= Math.abs(a.multiplier - period.multiplier) ? b : a)
  const dur = periodDurationMs(period)
  return candidates.reduce((a, b) => Math.abs(periodDurationMs(b) - dur) < Math.abs(periodDurationMs(a) - dur) ? b : a)
}

export function effectivePeriods (hostPeriods: Period[], constraints: Array<Period[] | undefined>): Period[] {
  let list = hostPeriods
  for (const c of constraints) if (c?.length) list = list.filter(p => c.some(x => samePeriod(x, p)))
  return list.length ? list : hostPeriods
}
