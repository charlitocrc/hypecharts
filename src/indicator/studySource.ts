import type { KLineData } from 'klinecharts'

export const STUDY_SOURCE_PREFIX = 'study:'

export interface ParsedStudySource {
  indicatorId: string
  plotKey: string
}

export interface StudySourceOption {
  value: string
  label: string
}

export function isStudySource (source?: string): boolean {
  return typeof source === 'string' && source.startsWith(STUDY_SOURCE_PREFIX)
}

export function formatStudySource (indicatorId: string, plotKey: string): string {
  return `${STUDY_SOURCE_PREFIX}${indicatorId}:${plotKey}`
}

export function parseStudySource (source?: string): ParsedStudySource | null {
  if (!isStudySource(source)) return null
  const body = source!.slice(STUDY_SOURCE_PREFIX.length)
  const sep = body.lastIndexOf(':')
  if (sep <= 0 || sep === body.length - 1) return null
  const indicatorId = body.slice(0, sep).trim()
  const plotKey = body.slice(sep + 1).trim()
  if (!indicatorId || !plotKey) return null
  return { indicatorId, plotKey }
}

/**
 * Converts a source indicator's output plot into synthetic OHLCV bars so any
 * downstream indicator (MA, EMA, BOLL, RSI, etc.) can compute on top of it.
 */
export function buildStudySourceBars (
  chartData: KLineData[],
  sourceResult: Array<Record<string, unknown>>,
  plotKey: string
): KLineData[] {
  const len = Math.min(chartData.length, sourceResult.length)
  if (len === 0) return chartData

  // Find first finite value to seed warmup bars cleanly (avoids NaN poisoning)
  let firstVal = 0
  let hasAny = false
  for (let i = 0; i < len; i++) {
    const v = sourceResult[i]?.[plotKey]
    if (typeof v === 'number' && Number.isFinite(v)) {
      firstVal = v
      hasAny = true
      break
    }
  }
  if (!hasAny) return chartData

  const out: KLineData[] = new Array(chartData.length)
  let lastVal = firstVal
  for (let i = 0; i < chartData.length; i++) {
    const raw = i < len ? sourceResult[i]?.[plotKey] : undefined
    const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : lastVal
    lastVal = v
    const src = chartData[i]
    out[i] = {
      timestamp: src.timestamp,
      open: v,
      high: v,
      low: v,
      close: v,
      volume: src.volume ?? 0
    }
  }
  return out
}

export function listAvailableStudySources (
  indicators: Array<{ id: string; figures: Array<{ key: string; title?: string }> }>,
  excludeIds?: string | Iterable<string>
): StudySourceOption[] {
  const excluded = new Set<string>(
    typeof excludeIds === 'string' ? [excludeIds] : excludeIds ? [...excludeIds] : []
  )
  const out: StudySourceOption[] = []
  for (const ind of indicators) {
    if (excluded.has(ind.id)) continue
    for (const fig of ind.figures) {
      if (!fig.key) continue
      const cleanTitle = (fig.title ?? fig.key).replace(/:\s*$/, '').trim() || fig.key
      out.push({
        value: formatStudySource(ind.id, fig.key),
        label: `${ind.id} (${cleanTitle})`
      })
    }
  }
  return out
}

/**
 * Topologically orders study-on-study nodes so upstream dependencies compute before
 * downstream dependents. Breaks indirect cycles deterministically.
 */
export function topologicalStudyOrder<T extends { id: string; dependsOn?: string }> (items: T[]): T[] {
  const byId = new Map(items.map(i => [i.id, i]))
  const state = new Map<string, 1 | 2>() // 1 = visiting, 2 = visited
  const ordered: T[] = []

  const visit = (item: T) => {
    const st = state.get(item.id)
    if (st === 2 || st === 1) return
    state.set(item.id, 1)
    if (item.dependsOn) {
      const parent = byId.get(item.dependsOn)
      if (parent) visit(parent)
    }
    state.set(item.id, 2)
    ordered.push(item)
  }

  for (const item of items) visit(item)
  return ordered
}

export function collectDownstreamIds (
  edges: Array<{ id: string; dependsOn?: string }>,
  rootId: string
): Set<string> {
  const children = new Map<string, string[]>()
  for (const e of edges) {
    if (!e.dependsOn) continue
    const list = children.get(e.dependsOn) ?? []
    list.push(e.id)
    children.set(e.dependsOn, list)
  }
  const blocked = new Set<string>([rootId])
  const stack = [rootId]
  while (stack.length) {
    const cur = stack.pop()!
    for (const child of children.get(cur) ?? []) {
      if (!blocked.has(child)) {
        blocked.add(child)
        stack.push(child)
      }
    }
  }
  return blocked
}
