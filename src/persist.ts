import { DATA_DRAWING_TOOLS } from './extension/derived'
import { PRICE_SOURCES } from './indicator/timeframe'
import { isStudySource } from './indicator/studySource'

const PREFIX = 'klinecharts-pro:'
export const SETTINGS_KEY = 'settings', VIEWPORT_KEY = 'viewport', DRAWING_PRESETS_KEY = 'drawing-presets'
export const DRAWING_DEFAULT_PRESETS_KEY = 'drawing-default-presets', TOOLBAR_FAVORITES_KEY = 'toolbar-favorites'
export const INDICATOR_FAVORITES_KEY = 'indicator-favorites', INDICATOR_TEMPLATES_KEY = 'indicator-templates'
export const SYMBOL_RECENTS_KEY = 'symbol-recents', SYMBOL_PERIODS_KEY = 'symbol-periods'

export interface StoredDrawingPreset { name: string; tool?: string; draft: Record<string, unknown> }
export interface StoredSymbolRecent { exchange: string; ticker: string; symbol?: string; description?: string; market?: string; type?: string }
export interface StoredIndicatorTemplate {
  id: string; name: string; typeId: string; calcParams?: number[]; plots?: Record<string, PlotStyle>
  source?: string; offset?: number; timeframe?: string
}
export interface StoredPoint { timestamp?: number; dataIndex?: number; value?: number }
export interface StoredDrawing {
  objectGroup?: string; name: string; points: StoredPoint[]; styles?: any
  lock?: boolean; visible?: boolean; mode?: string; extendData?: any; timeframes?: string[]
}
export interface StoredSettings {
  styles?: any; timezone?: string; drawingBarVisible?: boolean; cursorMode?: 'arrow' | 'crosshair'
  chartType?: string; preSecondChartType?: string; barCountdown?: boolean; performanceMode?: boolean; customIntervals?: string[]
}
export interface PlotStyle { color?: string; size?: number; style?: 'solid' | 'dashed'; visible?: boolean; upColor?: string; downColor?: string; opacity?: number; levels?: number[] }
export interface StoredCompareTarget { exchange?: string; market?: string; ticker: string; shortName?: string; name?: string; mode?: 'pinned' | 'independent' | 'raw' }
export interface StoredIndicator {
  name: string; calcParams?: number[]; visible?: boolean; plots?: Record<string, PlotStyle>; height?: number
  pane?: string; source?: string; offset?: number; timeframe?: string; compare?: StoredCompareTarget
}
export interface StoredIndicatorLayout { main: StoredIndicator[]; sub: StoredIndicator[] }
export interface StoredIndicatorPane { id: string; height?: number; indicators: StoredIndicator[] }
export interface IndicatorLayoutChange { main: boolean; item: StoredIndicator }

const strIn = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max
const hexOk = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

export interface ChartStorageAdapter {
  getItem (key: string): string | null
  setItem (key: string, value: string): void
  removeItem? (key: string): void
}

export type ChartStorageOption = 'localStorage' | 'memory' | false | ChartStorageAdapter

export function createMemoryStorage (): ChartStorageAdapter {
  const store = new Map<string, string>()
  return {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => { store.set(key, value) },
    removeItem: key => { store.delete(key) }
  }
}

const NOOP_STORAGE: ChartStorageAdapter = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {}
}

const DEFAULT_BROWSER_STORAGE: ChartStorageAdapter = {
  getItem: key => { try { return window.localStorage.getItem(key) } catch { return null } },
  setItem: (key, value) => { try { window.localStorage.setItem(key, value) } catch {} },
  removeItem: key => { try { window.localStorage.removeItem(key) } catch {} }
}

let activeStorage: ChartStorageAdapter = DEFAULT_BROWSER_STORAGE

export function resolveStorageAdapter (option: ChartStorageOption): ChartStorageAdapter {
  if (option === false) return NOOP_STORAGE
  if (option === 'memory') return createMemoryStorage()
  if (option === 'localStorage') return DEFAULT_BROWSER_STORAGE
  return option
}

/**
 * Wraps a storage backend with a key prefix so multiple chart instances on the
 * same page can persist independent drawings, indicators, and settings.
 */
export function createScopedStorage (option: ChartStorageOption, prefix = ''): ChartStorageAdapter {
  const base = resolveStorageAdapter(option)
  const clean = prefix.trim()
  if (!clean) return base
  const ns = clean.endsWith(':') ? clean : `${clean}:`
  return {
    getItem: key => base.getItem(ns + key),
    setItem: (key, value) => base.setItem(ns + key, value),
    removeItem: key => base.removeItem?.(ns + key)
  }
}

export function setStorageAdapter (option: ChartStorageOption): void {
  activeStorage = resolveStorageAdapter(option)
}

export function getStorageAdapter (): ChartStorageAdapter {
  return activeStorage
}

export function read<T> (key: string, adapter: ChartStorageAdapter = activeStorage): T | null {
  try { const raw = adapter.getItem(PREFIX + key); return raw === null ? null : JSON.parse(raw) as T } catch { return null }
}
export function write (key: string, value: unknown, adapter: ChartStorageAdapter = activeStorage): void {
  try { adapter.setItem(PREFIX + key, JSON.stringify(value)) } catch {}
}
export const symbolKey = (s?: { ticker?: string; exchange?: string; market?: string }): string =>
  [s?.exchange, s?.market, s?.ticker].filter(Boolean).join(':')
export function readMigrated<T> (key: string, legacyKey: string, adapter: ChartStorageAdapter = activeStorage): T | null {
  const cur = read<T>(key, adapter)
  if (cur !== null || legacyKey === key) return cur
  const leg = read<T>(legacyKey, adapter)
  if (leg === null) return null
  write(key, leg, adapter)
  try { adapter.removeItem?.(PREFIX + legacyKey) } catch {}
  return leg
}
export const drawingsKey = (ticker?: string): string => `drawings:${ticker ?? ''}`
export const indicatorsKey = (ticker?: string): string => `indicators:${ticker ?? ''}`
export const indicatorType = (id: string): string => id.split('~')[0]
export function nextIndicatorId (type: string, taken: Iterable<string>): string {
  const ids = new Set(taken)
  if (!ids.has(type)) return type
  let n = 2
  while (ids.has(`${type}~${n}`)) n++
  return `${type}~${n}`
}

const readStringMap = (key: string, maxK: number, maxV: number, trim = false): Record<string, string> => {
  const raw = read<Record<string, unknown>>(key)
  if (typeof raw !== 'object' || raw === null) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw)) {
    const sv = trim && typeof v === 'string' ? v.trim() : v
    if (strIn(k, maxK) && strIn(sv, maxV)) out[k] = sv
  }
  return out
}
const readUniqueList = (key: string, maxLen: number, cap: number): string[] => {
  const raw = read<unknown>(key)
  return Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => strIn(x, maxLen)))].slice(-cap) : []
}

export function readDrawingPresets (): StoredDrawingPreset[] {
  const raw = read<StoredDrawingPreset[]>(DRAWING_PRESETS_KEY)
  if (!Array.isArray(raw)) return []
  return raw.filter(p => typeof p?.name === 'string' && p.name.trim().length > 0 && typeof p?.draft === 'object' && p.draft !== null)
    .slice(0, 30).map(p => ({ name: p.name.slice(0, 40), tool: typeof p.tool === 'string' ? p.tool : undefined, draft: p.draft }))
}
export const writeDrawingPresets = (presets: StoredDrawingPreset[]): void => write(DRAWING_PRESETS_KEY, presets.slice(0, 30))
export const readDefaultDrawingPresets = (): Record<string, string> => readStringMap(DRAWING_DEFAULT_PRESETS_KEY, 40, 1000, true)
export const writeDefaultDrawingPresets = (presets: Record<string, string>): void => write(DRAWING_DEFAULT_PRESETS_KEY, presets)
export const readToolbarFavorites = (): string[] => readUniqueList(TOOLBAR_FAVORITES_KEY, 40, 30)
export const writeToolbarFavorites = (favs: string[]): void => write(TOOLBAR_FAVORITES_KEY, [...new Set(favs)].slice(-30))
export const readIndicatorFavorites = (): string[] => readUniqueList(INDICATOR_FAVORITES_KEY, 24, 40)
export const writeIndicatorFavorites = (favs: string[]): void => write(INDICATOR_FAVORITES_KEY, [...new Set(favs)].slice(-40))
export const readSymbolPeriods = (): Record<string, string> => readStringMap(SYMBOL_PERIODS_KEY, 120, 8)
export function writeSymbolPeriod (key: string, periodText: string): void {
  if (!key || !periodText) return
  const next = readSymbolPeriods(); next[key] = periodText
  const entries = Object.entries(next)
  write(SYMBOL_PERIODS_KEY, Object.fromEntries(entries.length > 60 ? entries.slice(-60) : entries))
}

export function readSymbolRecents (): StoredSymbolRecent[] {
  const raw = read<StoredSymbolRecent[]>(SYMBOL_RECENTS_KEY)
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>(), out: StoredSymbolRecent[] = []
  for (const x of raw) {
    if (!strIn(x?.exchange, 60) || !strIn(x?.ticker, 60)) continue
    const k = `${x.exchange.toUpperCase()}:${x.ticker}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push({
      exchange: x.exchange, ticker: x.ticker,
      ...(typeof x.symbol === 'string' ? { symbol: x.symbol.slice(0, 60) } : {}),
      ...(typeof x.description === 'string' ? { description: x.description.slice(0, 60) } : {}),
      ...(typeof x.market === 'string' && x.market.length <= 24 ? { market: x.market } : {}),
      ...(typeof x.type === 'string' && x.type.length <= 24 ? { type: x.type } : {})
    })
  }
  return out.slice(0, 10)
}
export const writeSymbolRecents = (recents: StoredSymbolRecent[]): void => write(SYMBOL_RECENTS_KEY, recents.slice(0, 10))

export function toPlotStyles (value: unknown): Record<string, PlotStyle> | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const out: Record<string, PlotStyle> = {}
  for (const [k, raw] of Object.entries(value)) {
    if (typeof raw !== 'object' || raw === null) continue
    const p: PlotStyle = {}
    if (hexOk(raw.color)) p.color = raw.color
    if (typeof raw.size === 'number' && raw.size >= 1 && raw.size <= 10) p.size = raw.size
    if (raw.style === 'solid' || raw.style === 'dashed') p.style = raw.style
    if (typeof raw.visible === 'boolean') p.visible = raw.visible
    if (hexOk(raw.upColor)) p.upColor = raw.upColor
    if (hexOk(raw.downColor)) p.downColor = raw.downColor
    if (typeof raw.opacity === 'number' && Number.isFinite(raw.opacity) && raw.opacity >= 0 && raw.opacity <= 100) p.opacity = raw.opacity
    if (Array.isArray(raw.levels) && raw.levels.length > 0 && raw.levels.length <= 12 && raw.levels.every((n: unknown) => typeof n === 'number' && Number.isFinite(n))) {
      p.levels = [...raw.levels]
    }
    if (Object.keys(p).length) out[k] = p
  }
  return Object.keys(out).length ? out : undefined
}

const calcFields = (c: Partial<StoredIndicator>) => {
  const out: Partial<StoredIndicator> = {}
  if (Array.isArray(c.calcParams) && c.calcParams.every(p => typeof p === 'number' && Number.isFinite(p))) out.calcParams = [...c.calcParams]
  const plots = toPlotStyles(c.plots)
  if (plots) out.plots = plots
  if (typeof c.source === 'string' && ((PRICE_SOURCES as readonly string[]).includes(c.source) || isStudySource(c.source)) && c.source !== 'close') out.source = c.source
  if (typeof c.offset === 'number' && Number.isFinite(c.offset) && Math.abs(c.offset) <= 1000 && c.offset !== 0) out.offset = Math.round(c.offset)
  if (strIn(c.timeframe, 8)) out.timeframe = c.timeframe
  return out
}

const templateId = (name: string) => `tpl_${Array.from(name).reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 5381).toString(36)}`

export function readIndicatorTemplates (): StoredIndicatorTemplate[] {
  const raw = read<StoredIndicatorTemplate[]>(INDICATOR_TEMPLATES_KEY)
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>(), out: StoredIndicatorTemplate[] = []
  for (const x of raw) {
    if (typeof x?.name !== 'string' || !x.name.trim() || !strIn(x?.typeId, 24)) continue
    const id = typeof x.id === 'string' && x.id.length ? x.id : templateId(x.name)
    if (seen.has(id)) continue
    seen.add(id)
    out.push({ id, name: x.name.trim().slice(0, 40), typeId: x.typeId, ...calcFields(x) })
  }
  return out.slice(0, 30)
}
export const writeIndicatorTemplates = (templates: StoredIndicatorTemplate[]): void => write(INDICATOR_TEMPLATES_KEY, templates.slice(0, 30))

const compareTargetOf = (v: unknown): StoredCompareTarget | undefined => {
  if (typeof v !== 'object' || v === null) return undefined
  const c = v as Partial<StoredCompareTarget>
  if (!strIn(c.ticker, 60)) return undefined
  return {
    ticker: c.ticker,
    ...(strIn(c.exchange, 24) ? { exchange: c.exchange } : {}),
    ...(strIn(c.market, 24) ? { market: c.market } : {}),
    ...(strIn(c.shortName, 24) ? { shortName: c.shortName } : {}),
    ...(strIn(c.name, 60) ? { name: c.name } : {}),
    ...(typeof c.mode === 'string' && ['pinned', 'independent', 'raw'].includes(c.mode) ? { mode: c.mode as StoredCompareTarget['mode'] } : {})
  }
}

export const toStoredIndicator = (value: unknown): StoredIndicator | null => {
  if (typeof value === 'string') return value ? { name: value } : null
  if (typeof value !== 'object' || value === null) return null
  const c = value as Partial<StoredIndicator>
  if (typeof c.name !== 'string' || !c.name) return null
  const cmp = compareTargetOf(c.compare)
  return {
    name: c.name, ...calcFields(c),
    ...(typeof c.visible === 'boolean' ? { visible: c.visible } : {}),
    ...(typeof c.height === 'number' && c.height >= 30 && c.height <= 4000 ? { height: Math.round(c.height) } : {}),
    ...(typeof c.pane === 'string' && /^[a-zA-Z0-9:_~-]{1,128}$/.test(c.pane) && !['candle_pane', 'xaxis_pane', 'x_axis_pane', '__new__'].includes(c.pane) ? { pane: c.pane } : {}),
    ...(cmp ? { compare: cmp } : {})
  }
}

export function toStoredIndicatorLayout (value: unknown): StoredIndicatorLayout | null {
  if (typeof value !== 'object' || value === null) return null
  const c = value as Partial<StoredIndicatorLayout>
  if (!Array.isArray(c.main) || !Array.isArray(c.sub)) return null
  const norm = (items: unknown[]) => {
    const seen = new Set<string>(), out: StoredIndicator[] = []
    for (const x of items) { const s = toStoredIndicator(x); if (s && !seen.has(s.name)) { seen.add(s.name); out.push(s) } }
    return out
  }
  const main = norm(c.main).map(({ pane: _, ...item }) => item), mainNames = new Set(main.map(i => i.name))
  return { main, sub: norm(c.sub).filter(i => !mainNames.has(i.name)) }
}

export function storedIndicatorPanes (items: StoredIndicator[]): StoredIndicatorPane[] {
  const panes = new Map<string, StoredIndicatorPane>(), reserved = new Set(items.map(i => i.pane).filter(Boolean))
  items.forEach((item, i) => {
    let id = item.pane
    if (!id) { id = `saved_pane_${i}`; while (reserved.has(id)) id += '_'; reserved.add(id) }
    const pane = panes.get(id) ?? panes.set(id, { id, indicators: [], ...(item.height !== undefined ? { height: item.height } : {}) }).get(id)!
    if (pane.height === undefined && item.height !== undefined) pane.height = item.height
    pane.indicators.push({ ...item, pane: id })
  })
  return [...panes.values()]
}

export function indicatorLayoutChanges (current: StoredIndicatorLayout, next: StoredIndicatorLayout) {
  const changes = { remove: [] as IndicatorLayoutChange[], add: [] as IndicatorLayoutChange[], update: [] as IndicatorLayoutChange[] }
  for (const placement of ['main', 'sub'] as const) {
    const main = placement === 'main'
    const before = new Map(current[placement].map(i => [i.name, i])), after = new Map(next[placement].map(i => [i.name, i]))
    before.forEach((item, id) => { if (!after.has(id)) changes.remove.push({ main, item }) })
    after.forEach((item, id) => {
      const prev = before.get(id)
      if (!prev) changes.add.push({ main, item })
      else if (!main && prev.pane !== item.pane) { changes.remove.push({ main, item: prev }); changes.add.push({ main, item }) }
      else if (JSON.stringify(prev) !== JSON.stringify(item)) changes.update.push({ main, item })
    })
  }
  return changes
}

export function toStoredDrawing (overlay: any, groupId: string): StoredDrawing | null {
  if (!overlay || overlay.groupId !== groupId || typeof overlay.name !== 'string' || !Array.isArray(overlay.points) || !overlay.points.length) return null
  const points: StoredPoint[] = []
  for (const pt of overlay.points) {
    if (!pt) return null
    const p: StoredPoint = {}
    if (typeof pt.timestamp === 'number' && Number.isFinite(pt.timestamp)) p.timestamp = pt.timestamp
    else if (typeof pt.dataIndex === 'number' && Number.isFinite(pt.dataIndex)) p.dataIndex = pt.dataIndex
    if (typeof pt.value === 'number' && Number.isFinite(pt.value)) p.value = pt.value
    if (p.timestamp === undefined && p.dataIndex === undefined && p.value === undefined) return null
    points.push(p)
  }
  const tfs = Array.isArray(overlay.timeframes) ? overlay.timeframes.filter((f: unknown): f is string => strIn(f, 16)).slice(0, 12) : []
  return {
    name: overlay.name, points,
    objectGroup: typeof overlay.objectGroup === 'string' && overlay.objectGroup.trim() ? overlay.objectGroup.trim().slice(0, 80) : undefined,
    styles: overlay.styles ?? undefined, lock: overlay.lock ?? false, visible: overlay.visible, mode: overlay.mode ?? undefined,
    extendData: DATA_DRAWING_TOOLS.has(overlay.name) ? undefined : overlay.extendData ?? undefined,
    timeframes: tfs.length ? tfs : undefined
  }
}
