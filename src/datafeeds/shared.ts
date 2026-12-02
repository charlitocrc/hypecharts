import type { KLineData } from 'klinecharts'
import type { Period, SymbolSearchResult } from '../types'

const UNITS: Record<string, string> = { second: 's', minute: 'm', hour: 'h', day: 'd', week: 'w', month: 'M' }

export const toInterval = (p: Period): string => `${p.multiplier}${UNITS[p.timespan] ?? 'm'}`

export const makePeriods = (specs: Array<[number, Period['timespan'], string]>): Period[] =>
  specs.map(([multiplier, timespan, text]) => ({ multiplier, timespan, text }))

export const klineFromObj = (d: Record<string, unknown>): KLineData => ({
  timestamp: Number(d.t), open: Number(d.o), high: Number(d.h), low: Number(d.l), close: Number(d.c), volume: Number(d.v)
})

export const parseOhlcv = (rows: unknown[]): KLineData[] => rows
  .map(r => Array.isArray(r)
    ? { timestamp: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[5]) }
    : klineFromObj(r as Record<string, unknown>))
  .filter(k => Number.isFinite(k.timestamp))
  .sort((a, b) => a.timestamp - b.timestamp)

export const rankSearch = (items: SymbolSearchResult[], search: string, keyOf: (r: SymbolSearchResult) => string, limit = 50): SymbolSearchResult[] =>
  items
    .map(r => {
      const k = keyOf(r).toLowerCase()
      const tier = search === '' ? 2 : (k === search || r.ticker.toLowerCase() === search ? 0 : (k.startsWith(search) || r.ticker.toLowerCase().startsWith(search) ? 1 : 2))
      return { r, tier, vol: r.volume24h ?? 0 }
    })
    .sort((a, b) => a.tier - b.tier || b.vol - a.vol || a.r.ticker.localeCompare(b.r.ticker))
    .slice(0, limit)
    .map(x => x.r)

export const fetchJson = async (url: string, label: string, init?: RequestInit): Promise<unknown> => {
  const res = await fetch(url, init)
  if (!res.ok) throw new Error(`${label} failed: ${res.status}`)
  return res.json()
}
