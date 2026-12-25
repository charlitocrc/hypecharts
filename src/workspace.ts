import type { SymbolInfo, Period } from './types'
import { CandleType } from 'klinecharts'
import { SYNTHETIC_CHART_TYPES } from './chartType'
import { toStoredDrawing, toStoredIndicatorLayout, type StoredDrawing, type StoredIndicatorLayout, type StoredSettings } from './persist'
import type { TimeViewport } from './timeViewport'

export interface ChartWorkspaceState {
  version: 1; symbol: SymbolInfo; period: Period; indicators: StoredIndicatorLayout; drawings: StoredDrawing[]
  settings: StoredSettings; appearance?: any; viewport?: TimeViewport; historyStart?: number; theme: string; locale: string
}
export interface NamedWorkspace {
  version: 1; id: string; name: string; updatedAt: number; charts: ChartWorkspaceState[]
  grid: { columns: number, sizes?: { rows: number[], columns: number[] }, links?: { symbol: boolean, period: boolean, range?: boolean, crosshair?: boolean } }
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))

export function toChartWorkspace (value: unknown): ChartWorkspaceState | null {
  const x = value as ChartWorkspaceState
  if (!x || x.version !== 1 || typeof x.symbol?.ticker !== 'string' || !x.symbol.ticker.length || x.symbol.ticker.length > 100 ||
    !Number.isInteger(x.period?.multiplier) || x.period.multiplier < 1 || x.period.multiplier > 999 ||
    !['second', 'minute', 'hour', 'day', 'week', 'month', 'year'].includes(x.period.timespan) ||
    typeof x.period.text !== 'string' || !x.period.text.length || x.period.text.length > 16 ||
    !Array.isArray(x.drawings) || x.drawings.length > 2000 || typeof x.settings !== 'object' || !x.settings ||
    typeof x.theme !== 'string' || !x.theme.trim() || x.theme.length > 64 || typeof x.locale !== 'string') return null
  if (x.settings.customIntervals !== undefined && (!Array.isArray(x.settings.customIntervals) || x.settings.customIntervals.some(t => typeof t !== 'string' || t.length > 16))) return null
  if (x.settings.chartType !== undefined && ![...Object.values(CandleType), ...SYNTHETIC_CHART_TYPES].includes(x.settings.chartType as any)) return null
  if (x.settings.timezone !== undefined) {
    if (typeof x.settings.timezone !== 'string') return null
    try { new Intl.DateTimeFormat('en-US', { timeZone: x.settings.timezone }) } catch { return null }
  }
  if (['pricePrecision', 'volumePrecision'].some(k => { const v = x.symbol[k as 'pricePrecision' | 'volumePrecision']; return v !== undefined && (!Number.isInteger(v) || v < 0 || v > 12) })) return null
  if (x.appearance !== undefined && (!x.appearance || typeof x.appearance !== 'object' || Array.isArray(x.appearance))) return null
  const indicators = toStoredIndicatorLayout(x.indicators)
  if (!indicators) return null
  const drawings: StoredDrawing[] = []
  for (const item of x.drawings) {
    const d = toStoredDrawing({ ...item, groupId: 'drawing_tools' }, 'drawing_tools')
    if (!d) return null
    drawings.push(d)
  }
  const viewport = x.viewport && Number.isFinite(x.viewport.from) && Number.isFinite(x.viewport.to) && x.viewport.to > x.viewport.from
    ? { from: x.viewport.from, to: x.viewport.to } : undefined
  return clone({ version: 1, symbol: x.symbol, period: x.period, indicators, drawings, settings: x.settings, appearance: x.appearance, viewport, historyStart: Number.isFinite(x.historyStart) ? x.historyStart : undefined, theme: x.theme, locale: x.locale })
}

export function toNamedWorkspace (value: unknown): NamedWorkspace | null {
  const x = value as NamedWorkspace
  if (!x || x.version !== 1 || typeof x.id !== 'string' || !x.id.length || x.id.length > 100 ||
    typeof x.name !== 'string' || !x.name.trim() || x.name.length > 80 || !Number.isFinite(x.updatedAt) ||
    !Array.isArray(x.charts) || x.charts.length < 1 || x.charts.length > 8 ||
    !Number.isInteger(x.grid?.columns) || x.grid.columns < 1 || x.grid.columns > x.charts.length) return null
  const charts = x.charts.map(toChartWorkspace)
  if (charts.some(c => c === null)) return null
  const sizes = x.grid.sizes && (['rows', 'columns'] as const).every(ax => {
    const w = x.grid.sizes![ax]
    return Array.isArray(w) && w.length <= 8 && w.every(n => Number.isFinite(n) && n > 0)
  }) ? clone(x.grid.sizes) : undefined
  const l = x.grid.links
  return {
    version: 1, id: x.id, name: x.name.trim(), updatedAt: x.updatedAt, charts: charts as ChartWorkspaceState[],
    grid: { columns: x.grid.columns, sizes, links: l ? { symbol: l.symbol === true, period: l.period === true, range: l.range !== false, crosshair: l.crosshair !== false } : undefined }
  }
}

export function createWorkspaceStore (key = 'klinecharts-pro:workspaces:v1', storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  const backend = () => storage ?? window.localStorage
  const list = (): NamedWorkspace[] => {
    const raw = backend().getItem(key)
    if (raw === null) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) throw new Error('Invalid workspace library')
    const items = parsed.map(toNamedWorkspace)
    if (items.some(i => i === null)) throw new Error('Unsupported or invalid saved workspace')
    return items as NamedWorkspace[]
  }
  const write = (items: NamedWorkspace[]) => { backend().setItem(key, JSON.stringify(items)) }
  return {
    list,
    save (name: string, charts: ChartWorkspaceState[], grid: NamedWorkspace['grid'] = { columns: 1 }, id?: string): NamedWorkspace {
      const items = list()
      if (!id && items.length >= 50) throw new Error('Maximum of 50 workspaces')
      if (id && !items.some(i => i.id === id)) throw new Error('Workspace no longer exists')
      if (items.some(i => i.id !== id && i.name.toLowerCase() === name.trim().toLowerCase())) throw new Error('Workspace name already exists')
      const ws = toNamedWorkspace({ version: 1, id: id ?? `workspace_${Date.now()}_${Math.random().toString(36).slice(2)}`, name: name.trim(), updatedAt: Date.now(), charts, grid })
      if (!ws) throw new Error('Invalid workspace')
      write([...items.filter(i => i.id !== ws.id), ws])
      return clone(ws)
    },
    rename (id: string, name: string) {
      const item = list().find(i => i.id === id)
      if (!item) throw new Error('Workspace no longer exists')
      this.save(name, item.charts, item.grid, id)
    },
    remove (id: string) { write(list().filter(i => i.id !== id)) }
  }
}
