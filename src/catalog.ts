import { registerIndicator, registerOverlay, type IndicatorTemplate, type OverlayTemplate } from 'klinecharts'
import type { IndicatorCategory, IndicatorMenuItem, IndicatorPlacement } from './widget/indicator-modal/data'

export interface CustomIndicatorEntry {
  /** Unique indicator identifier (must match `template.name` if `template` is provided) */
  name: string
  /** Display label in the indicator modal */
  title?: string
  /** Category bucket in the indicator modal (default: `'trend'`) */
  category?: IndicatorCategory
  /** Allowed placements (`'main'`, `'sub'`, or both; default: `['sub']`) */
  placements?: IndicatorPlacement[]
  /** Optional search keywords */
  keywords?: string[]
  /** Optional indicator template to register automatically with KLineChart core */
  template?: IndicatorTemplate
}

export interface CustomDrawingEntry {
  /** Unique overlay identifier (must match `template.name` if `template` is provided) */
  name: string
  /** Display label in the drawing bar */
  title?: string
  /** Drawing bar group to append to (default: `'singleLine'`) */
  group?: 'singleLine' | 'moreLine' | 'polygon' | 'fibonacci' | 'wave' | 'forecast' | 'annotation' | 'brush'
  /** Optional overlay template to register automatically with KLineChart core */
  template?: OverlayTemplate
}

export interface ChartCatalogFilter<TCustom> {
  /** Whitelist of built-in item names to keep (custom entries are always kept) */
  include?: string[]
  /** Blacklist of item names to hide */
  exclude?: string[]
  /** Additional custom items to register and display in the UI catalog */
  custom?: TCustom[]
}

export interface ChartCatalogConfig {
  indicators?: ChartCatalogFilter<CustomIndicatorEntry>
  drawings?: ChartCatalogFilter<CustomDrawingEntry>
}

export interface ResolvedIndicatorCatalog {
  items: IndicatorMenuItem[]
  customTitles: Map<string, string>
}

/**
 * Registers any inline `template` definitions declared in `catalog`.
 */
export function registerCatalogTemplates (catalog?: ChartCatalogConfig): void {
  if (!catalog) return
  for (const ind of catalog.indicators?.custom ?? []) {
    if (ind.template) {
      try { registerIndicator(ind.template) } catch {}
    }
  }
  for (const draw of catalog.drawings?.custom ?? []) {
    if (draw.template) {
      try { registerOverlay(draw.template) } catch {}
    }
  }
}

/**
 * Filters built-in indicator menu items and merges any custom entries.
 */
export function resolveIndicatorCatalog (
  baseItems: readonly IndicatorMenuItem[],
  filter?: ChartCatalogFilter<CustomIndicatorEntry>
): ResolvedIndicatorCatalog {
  const customTitles = new Map<string, string>()
  if (!filter) return { items: [...baseItems], customTitles }

  const includeSet = filter.include ? new Set(filter.include.map(s => s.toUpperCase())) : null
  const excludeSet = filter.exclude ? new Set(filter.exclude.map(s => s.toUpperCase())) : null

  const filtered = baseItems.filter(item => {
    const key = item.name.toUpperCase()
    if (includeSet && !includeSet.has(key)) return false
    if (excludeSet && excludeSet.has(key)) return false
    return true
  })

  const seen = new Set(filtered.map(i => i.name.toUpperCase()))
  const customItems: IndicatorMenuItem[] = []
  for (const entry of filter.custom ?? []) {
    const name = entry.name?.trim()
    if (!name) continue
    if (entry.title?.trim()) customTitles.set(name, entry.title.trim())
    const key = name.toUpperCase()
    if (seen.has(key)) continue
    seen.add(key)
    customItems.push({
      name,
      category: entry.category ?? 'trend',
      placements: entry.placements?.length ? [...entry.placements] : ['sub'],
      keywords: entry.keywords?.length ? entry.keywords.join(' ') : undefined
    })
  }

  return { items: [...filtered, ...customItems], customTitles }
}

/**
 * Filters a drawing group's tool list and appends matching custom entries.
 */
export function resolveDrawingGroupTools<T extends { key: string; text: any }> (
  groupKey: string,
  baseTools: T[],
  filter?: ChartCatalogFilter<CustomDrawingEntry>
): T[] {
  if (!filter) return baseTools

  const includeSet = filter.include ? new Set(filter.include) : null
  const excludeSet = filter.exclude ? new Set(filter.exclude) : null

  const filtered = baseTools.filter(tool => {
    if (includeSet && !includeSet.has(tool.key)) return false
    if (excludeSet && excludeSet.has(tool.key)) return false
    return true
  })

  const seen = new Set(filtered.map(t => t.key))
  const extra: T[] = []
  for (const entry of filter.custom ?? []) {
    const targetGroup = entry.group ?? 'singleLine'
    if (targetGroup !== groupKey) continue
    const name = entry.name?.trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    extra.push({ key: name, text: entry.title?.trim() || name } as T)
  }

  return [...filtered, ...extra]
}
