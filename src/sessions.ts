import type { KLineData } from 'klinecharts'

export const SESSION_GROUP_ID = 'hypecharts_sessions'

export interface ChartSessionWindow {
  /** Regular session start in UTC minutes from midnight (0..1439), e.g. 810 for 13:30 UTC */
  startMinuteUtc: number
  /** Regular session end in UTC minutes from midnight (0..1439), e.g. 1200 for 20:00 UTC */
  endMinuteUtc: number
  /** Optional fill color for extended-hours (pre/post-market) shading */
  extendedColor?: string
}

export interface ChartSessionsConfig {
  /** Draw vertical dashed lines at UTC day/session boundaries */
  showBreaks?: boolean
  /** Line color for session break dividers */
  breakColor?: string
  /** Regular trading hours; bars outside are shaded as extended hours */
  regularHours?: ChartSessionWindow
}

export interface SessionSpan {
  startIndex: number
  endIndex: number
}

export interface ComputedSessionOverlay {
  breakIndices: number[]
  extendedSpans: SessionSpan[]
  breakColor: string
  extendedColor: string
}

const DAY_MS = 86_400_000

const utcMinuteOfDay = (ts: number): number => {
  const mod = ((ts % DAY_MS) + DAY_MS) % DAY_MS
  return Math.floor(mod / 60_000)
}

export function isExtendedHoursBar (timestamp: number, window: ChartSessionWindow): boolean {
  const m = utcMinuteOfDay(timestamp)
  if (window.startMinuteUtc <= window.endMinuteUtc) {
    return m < window.startMinuteUtc || m >= window.endMinuteUtc
  }
  // Overnight regular session wrapping past UTC midnight
  return m >= window.endMinuteUtc && m < window.startMinuteUtc
}

/**
 * Computes session break bar indices and contiguous extended-hours spans in a single O(n) pass.
 */
export function computeSessionOverlay (
  bars: KLineData[],
  config?: ChartSessionsConfig | null
): ComputedSessionOverlay | null {
  if (!config || (!config.showBreaks && !config.regularHours) || bars.length === 0) return null

  const breakIndices: number[] = []
  const extendedSpans: SessionSpan[] = []
  let prevDay = Math.floor(bars[0].timestamp / DAY_MS)
  let extStart = -1

  for (let i = 0; i < bars.length; i++) {
    const ts = bars[i].timestamp
    if (config.showBreaks && i > 0) {
      const day = Math.floor(ts / DAY_MS)
      if (day !== prevDay) {
        breakIndices.push(i)
        prevDay = day
      }
    }
    if (config.regularHours) {
      const isExt = isExtendedHoursBar(ts, config.regularHours)
      if (isExt && extStart === -1) extStart = i
      else if (!isExt && extStart !== -1) {
        extendedSpans.push({ startIndex: extStart, endIndex: i - 1 })
        extStart = -1
      }
    }
  }
  if (extStart !== -1) {
    extendedSpans.push({ startIndex: extStart, endIndex: bars.length - 1 })
  }

  return {
    breakIndices,
    extendedSpans,
    breakColor: config.breakColor ?? 'rgba(130, 140, 160, 0.35)',
    extendedColor: config.regularHours?.extendedColor ?? 'rgba(41, 98, 255, 0.06)'
  }
}
