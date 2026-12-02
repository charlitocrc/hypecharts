import type { KLineData } from 'klinecharts'

export const MAX_PROFILE_ROWS = 200
export const UTC_DAY = 86_400_000

export interface ProfileRow { low: number; high: number; volume: number; upVolume: number; downVolume: number; valueArea: boolean; poc: boolean }
export interface VolumeProfile { profile?: ProfileRow[]; maxVolume?: number; totalVolume?: number; pocPrice?: number; valueAreaHigh?: number; valueAreaLow?: number }

export const validProfileBar = (b: KLineData): boolean =>
  [b.timestamp, b.open, b.high, b.low, b.close, b.volume].every(Number.isFinite) &&
  b.high >= b.open && b.high >= b.close && b.high >= b.low && b.low <= b.open && b.low <= b.close && (b.volume as number) >= 0

export function buildVolumeProfile (bars: KLineData[], rowCount = 24, valueAreaPercent = 0.7): VolumeProfile {
  const data = bars.filter(validProfileBar)
  if (!data.length) return {}
  let low = Infinity, high = -Infinity
  for (const b of data) { low = Math.min(low, b.low); high = Math.max(high, b.high) }
  const flat = high === low
  const count = flat ? 1 : Math.max(1, Math.min(MAX_PROFILE_ROWS, Math.floor(Number.isFinite(rowCount) ? rowCount : 24)))
  const step = flat ? Math.max(Math.abs(high) * 0.001, 1e-8) : (high - low) / count
  const profile: ProfileRow[] = Array.from({ length: count }, (_, i) => ({
    low: flat ? low - step / 2 : low + step * i, high: flat ? high + step / 2 : low + step * (i + 1),
    volume: 0, upVolume: 0, downVolume: 0, valueArea: false, poc: false
  }))
  const clamp = (i: number) => Math.max(0, Math.min(count - 1, i))
  for (const b of data) {
    const vol = b.volume ?? 0, range = b.high - b.low
    if (range === 0) { const r = profile[clamp(Math.floor((b.close - low) / step))]; r.volume += vol; r.upVolume += vol; continue }
    const first = clamp(Math.floor((b.low - low) / step)), last = Math.max(first, clamp(Math.ceil((b.high - low) / step) - 1))
    let alloc = 0
    for (let i = first; i <= last; i++) {
      const r = profile[i], share = i === last ? Math.max(0, vol - alloc) : vol * Math.max(0, Math.min(b.high, r.high) - Math.max(b.low, r.low)) / range
      alloc += share; r.volume += share
      if (b.close >= b.open) r.upVolume += share; else r.downVolume += share
    }
  }
  let poc = 0
  for (let i = 1; i < count; i++) if (profile[i].volume > profile[poc].volume) poc = i
  const total = profile.reduce((s, r) => s + r.volume, 0)
  if (!(total > 0)) return { profile, maxVolume: 0, totalVolume: 0 }
  profile[poc].poc = true
  const target = total * (Number.isFinite(valueAreaPercent) ? Math.min(1, Math.max(0, valueAreaPercent)) : 0.7)
  let included = profile[poc].volume, areaLow = poc, areaHigh = poc
  while (included < target && (areaLow > 0 || areaHigh < count - 1)) {
    const below = areaLow > 0 ? profile[areaLow - 1].volume : -1, above = areaHigh < count - 1 ? profile[areaHigh + 1].volume : -1
    const up = above > below || (above === below && areaHigh - poc <= poc - areaLow)
    const next = up ? areaHigh + 1 : areaLow - 1
    if (included + profile[next].volume > target + total * 1e-12) break
    included += profile[next].volume
    if (up) areaHigh = next; else areaLow = next
  }
  for (let i = areaLow; i <= areaHigh; i++) profile[i].valueArea = true
  return { profile, maxVolume: profile[poc].volume, totalVolume: total, pocPrice: (profile[poc].low + profile[poc].high) / 2, valueAreaHigh: profile[areaHigh].high, valueAreaLow: profile[areaLow].low }
}
