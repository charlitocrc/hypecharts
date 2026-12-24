import { ActionType, DomPosition, type KLineData } from 'klinecharts'
import type KLineChartPro from './KLineChartPro'
import type { ChartPro, ChartSelection, Period } from './types'
import { chartTimeAtIndex, chartIndexAtTime, containingChartIndex } from './multiChartTime'
import { constrainChartRange } from './chartViewport'
import { gridDimension, gridWeights, resizeGridPair, type ChartGridSizes } from './gridSizing'
export type { ChartGridSizes } from './gridSizing'

interface TimeScaleInternals {
  getBarSpace (): { bar: number }; getOffsetRightBarCount (): number
  setBarSpace (barSpace: number): void; setOffsetRightDistance (d: number, u: boolean): void
  setViewport (barSpace: number, offset: number): void
  coordinateToFloatIndex (x: number): number; dataIndexToCoordinate (i: number): number
}
interface ChartStoreInternals {
  getTimeScaleStore (): TimeScaleInternals
  getCrosshairStore (): { set (c: { x?: number; paneId?: string }): unknown }
}
const internalsOf = (chart: ChartPro): ChartStoreInternals | null =>
  (chart.getChart() as unknown as { getChartStore?: () => ChartStoreInternals } | null)?.getChartStore?.() ?? null

export interface ChartSyncGroupOptions { range?: boolean; crosshair?: boolean; symbol?: boolean; period?: boolean; drawings?: boolean }
export interface ChartSyncGroup {
  add (chart: ChartPro): void; remove (chart: ChartPro): void
  getOptions (): Required<ChartSyncGroupOptions>; setOptions (options: ChartSyncGroupOptions): void; destroy (): void
}
interface Geometry { data: KLineData[]; period: Period; width: number; bar: number; offset: number; shape: string; signature: string; first: number; last: number; count: number }
interface GroupMember {
  chart: ChartPro; active: boolean; applying: boolean; pendingSelection: boolean
  rangeQueued: boolean; viewportIntent: boolean; selection: ChartSelection | null; geometry?: Geometry; release: Array<() => void>
}

const symId = (s: ChartSelection) => `${s.symbol.exchange ?? ''}:${s.symbol.market ?? ''}:${s.symbol.ticker}`
const perId = (s: ChartSelection) => `${s.period.multiplier}:${s.period.timespan}`

export function createChartSyncGroup (options: ChartSyncGroupOptions = {}): ChartSyncGroup {
  const settings: Required<ChartSyncGroupOptions> = { range: true, crosshair: true, symbol: false, period: false, drawings: false }
  const assign = (next: ChartSyncGroupOptions) => { for (const k of ['range', 'crosshair', 'symbol', 'period', 'drawings'] as const) if (typeof next[k] === 'boolean') settings[k] = next[k]! }
  assign(options)
  const members: GroupMember[] = []
  let owner: GroupMember | null = null, range: { from: number; to: number } | null = null, destroyed = false

  const takeControl = (m: GroupMember) => {
    if (owner !== m) members.forEach(o => { if (o !== m) o.chart.getChart()?.cancelTimeViewportAnimation?.() })
    owner = m
  }
  const geometryOf = (m: GroupMember): Geometry | undefined => {
    if (!m.active || !m.selection?.dataReady || !m.selection.timeBased) return undefined
    const core = m.chart.getChart(), scale = internalsOf(m.chart)?.getTimeScaleStore(), data = core?.getDataList()
    const width = core?.getSize('candle_pane', DomPosition.Main)?.width ?? 0
    if (!scale || !data?.length || width <= 0) return undefined
    const bar = scale.getBarSpace().bar, offset = scale.getOffsetRightBarCount(), first = data[0].timestamp, last = data[data.length - 1].timestamp
    const shape = `${data.length}:${first}:${last}:${perId(m.selection)}`
    return { data, period: m.selection.period, width, bar, offset, shape, first, last, count: data.length, signature: `${shape}:${width}:${bar.toFixed(6)}:${offset.toFixed(6)}` }
  }
  const captureRange = (m: GroupMember, g: Geometry) => {
    const scale = internalsOf(m.chart)?.getTimeScaleStore()
    if (!scale) return null
    const from = chartTimeAtIndex(g.data, scale.coordinateToFloatIndex(0) - 0.5, g.period)
    const to = chartTimeAtIndex(g.data, g.count + g.offset - 0.5, g.period)
    return from !== undefined && to !== undefined && Number.isFinite(from) && to > from ? { from, to } : null
  }
  const applyRange = (t: GroupMember, repair = 0) => {
    if (!settings.range || !range || t.applying) return
    const g = geometryOf(t), scale = internalsOf(t.chart)?.getTimeScaleStore()
    if (!g || !scale) return
    const left = chartIndexAtTime(g.data, range.from, g.period), right = chartIndexAtTime(g.data, range.to, g.period)
    if (left === undefined || right === undefined || !(right > left)) return
    const bar = Math.max(1, Math.min(50, g.width / (right - left))), offset = right + 0.5 - g.count
    t.applying = true
    try {
      if (Math.abs(g.bar - bar) > 1e-6 || Math.abs(g.offset - offset) > 1e-6) scale.setViewport(bar, offset)
      t.geometry = geometryOf(t)
      if (t.geometry && t.geometry.width !== g.width && repair < 3) queueMicrotask(() => { if (t.active) applyRange(t, repair + 1) })
    } finally { t.applying = false }
  }
  const alignMembers = () => {
    if (range) range = constrainChartRange(range, members.map(geometryOf).filter((g): g is Geometry => !!g))
    members.forEach(m => applyRange(m))
  }
  const onRange = (m: GroupMember) => {
    if (!settings.range || m.applying || m.pendingSelection) return
    const next = geometryOf(m)
    if (!next || next.signature === m.geometry?.signature) return
    const prev = m.geometry, intent = m.viewportIntent
    m.viewportIntent = false; m.geometry = next
    if (range && prev && (prev.shape !== next.shape || prev.width !== next.width)) {
      const append = m === owner && next.first === prev.first && next.last > prev.last && next.count >= prev.count
      const userMoved = prev.shape === next.shape && (Math.abs(prev.bar - next.bar) > 1e-6 || Math.abs(prev.offset - next.offset) > 1e-6)
      if (!intent && !append && !userMoved) { alignMembers(); return }
    }
    const captured = captureRange(m, next)
    if (!captured) return
    takeControl(m); range = captured; alignMembers()
  }
  const clearCrosshair = (m: GroupMember) => {
    if (!m.active) return
    m.applying = true
    try { internalsOf(m.chart)?.getCrosshairStore().set({}) } finally { m.applying = false }
  }
  const onCrosshair = (src: GroupMember, v: { x?: number; dataIndex?: number; realDataIndex?: number }) => {
    if (!src.active || src.applying || !settings.crosshair) return
    const g = geometryOf(src), idx = v.realDataIndex ?? v.dataIndex
    const ts = g && v.x !== undefined && idx !== undefined && idx >= 0 && idx < g.data.length ? g.data[idx]?.timestamp : undefined
    for (const t of members) {
      if (t === src || t.applying) continue
      const ng = geometryOf(t), mapped = ng && ts !== undefined ? containingChartIndex(ng.data, ts, ng.period) : undefined
      const store = mapped !== undefined ? internalsOf(t.chart) : null
      const x = store ? store.getTimeScaleStore().dataIndexToCoordinate(mapped!) : undefined
      if (x === undefined || !Number.isFinite(x)) { clearCrosshair(t); continue }
      t.applying = true
      try { store!.getCrosshairStore().set({ x, paneId: 'candle_pane' }) } finally { t.applying = false }
    }
  }
  const syncDrawingsFrom = (src: GroupMember, drawings?: import('./persist').StoredDrawing[], targets = members.filter(m => m !== src)) => {
    if (!settings.drawings || !src.active || src.applying || !src.selection) return
    const payload = drawings ?? src.chart.getDrawings?.()
    if (!payload) return
    const srcSym = symId(src.selection)
    for (const t of targets) {
      if (!t.active || t.applying || !t.selection || symId(t.selection) !== srcSym || !t.chart.setDrawings) continue
      t.applying = true
      try { t.chart.setDrawings(JSON.parse(JSON.stringify(payload))) } finally { t.applying = false }
    }
  }
  const applyLinks = (src: GroupMember, targets = members.filter(m => m !== src)) => {
    const sel = src.selection
    if (!sel) return
    for (const t of targets) {
      if (!t.active) continue
      const symCh = settings.symbol && (!t.selection || symId(t.selection) !== symId(sel))
      const perCh = settings.period && (!t.selection || perId(t.selection) !== perId(sel))
      if (!symCh && !perCh) continue
      t.pendingSelection = true
      if (symCh) t.chart.setSymbol({ ...sel.symbol })
      if (perCh) t.chart.setPeriod({ ...sel.period })
    }
  }
  const onSelection = (m: GroupMember, sel: ChartSelection) => {
    if (!m.active) return
    const prev = m.selection
    m.selection = sel
    if (m.pendingSelection) { m.pendingSelection = false; if (sel.dataReady) alignMembers(); return }
    if (!prev || symId(prev) !== symId(sel) || perId(prev) !== perId(sel)) {
      if (prev || m === members[0]) { takeControl(m); applyLinks(m) }
      else if (members[0]?.selection) applyLinks(members[0], [m])
    }
    if (!sel.timeBased || sel.loading) clearCrosshair(m)
    if (sel.dataReady && sel.timeBased) range ? alignMembers() : onRange(m)
  }
  const remove = (chart: ChartPro) => {
    const i = members.findIndex(m => m.chart === chart)
    if (i < 0) return
    const [m] = members.splice(i, 1)
    m.active = false; m.release.forEach(r => r()); m.release = []
    if (owner === m) owner = members[0] ?? null
    if (!members.length) range = null
  }

  return {
    add (chart) {
      if (destroyed || members.some(m => m.chart === chart) || !chart.getChart()) return
      const m: GroupMember = { chart, active: true, applying: false, pendingSelection: false, rangeQueued: false, viewportIntent: false, selection: chart.getSelection(), release: [] }
      members.push(m)
      const core = chart.getChart()!
      const rangeL = () => { if (!m.active || m.applying || m.rangeQueued) return; m.rangeQueued = true; queueMicrotask(() => { m.rangeQueued = false; if (m.active) onRange(m) }) }
      const crossL = (d: any) => onCrosshair(m, d)
      const intentL = () => { if (m.active && !m.applying) m.viewportIntent = true }
      const acts: Array<[ActionType, (d: any) => void]> = [[ActionType.OnVisibleRangeChange, rangeL], [ActionType.OnCrosshairChange, crossL], [ActionType.OnZoom, intentL], [ActionType.OnScroll, intentL]]
      acts.forEach(([a, fn]) => { core.subscribeAction(a, fn); m.release.push(() => core.unsubscribeAction(a, fn)) })
      m.release.push(chart.subscribeSelectionChange(s => onSelection(m, s)), chart.subscribeDispose(() => remove(chart)))
      if (chart.subscribeDrawingsChange) m.release.push(chart.subscribeDrawingsChange(d => syncDrawingsFrom(m, d)))
      const anchor = members.find(o => o !== m && o.selection)
      if (anchor) applyLinks(anchor, [m])
      range ? alignMembers() : onRange(m)
    },
    remove,
    getOptions: () => ({ ...settings }),
    setOptions (next) {
      if (destroyed) return
      const wasRange = settings.range
      assign(next)
      if (!settings.crosshair) members.forEach(clearCrosshair)
      const anchor = owner ?? members[0]
      if (anchor) {
        applyLinks(anchor)
        if (settings.drawings) syncDrawingsFrom(anchor)
      }
      if (settings.range) {
        if (!wasRange && anchor) { const g = geometryOf(anchor); range = g ? captureRange(anchor, g) : null; anchor.geometry = g }
        if (!range && anchor) { anchor.geometry = undefined; onRange(anchor) } else alignMembers()
      }
    },
    destroy () { members.map(m => m.chart).forEach(remove); destroyed = true; range = null; owner = null }
  }
}

export interface ChartGridOptions<TChart extends ChartPro = KLineChartPro> {
  container: HTMLElement; createChart: (cell: HTMLElement, index: number, cellOptions: { timeAxisVisible: boolean }) => TChart
  columns?: number; gap?: number; sync?: boolean | ChartSyncGroupOptions; sharedTimeAxis?: boolean
  resizable?: boolean; sizes?: Partial<ChartGridSizes>; minCellSize?: number; onResize?: (sizes: ChartGridSizes) => void
}
export interface ChartGrid<TChart extends ChartPro = KLineChartPro> {
  charts: TChart[]; cells: HTMLElement[]; syncGroup: ChartSyncGroup | null
  setLayout (charts: number, columns?: number): void; getSizes (): ChartGridSizes; setSizes (sizes: Partial<ChartGridSizes>): void; destroy (): void
}

export function createChartGrid<TChart extends ChartPro = KLineChartPro> (options: ChartGridOptions<TChart>): ChartGrid<TChart> {
  const container = options.container, doc = container.ownerDocument
  let charts: TChart[] = [], cells: HTMLElement[] = [], syncGroup: ChartSyncGroup | null = null
  let count = 0, columns = gridDimension(options.columns), sizes: ChartGridSizes = { rows: [], columns: [] }
  let cancelDrag: (() => void) | undefined, observer: ResizeObserver | undefined, destroyed = false
  const seps: Array<{ el: HTMLElement; axis: 'rows' | 'columns'; index: number }> = []
  const gap = typeof options.gap === 'number' && Number.isFinite(options.gap) ? Math.max(0, options.gap) : 4
  const minSz = typeof options.minCellSize === 'number' && Number.isFinite(options.minCellSize) ? Math.max(0, options.minCellSize) : 100
  const orig = { display: container.style.display, gridTemplateColumns: container.style.gridTemplateColumns, gridTemplateRows: container.style.gridTemplateRows, gridAutoRows: container.style.gridAutoRows, gap: container.style.gap, height: container.style.height, position: container.style.position }

  const getSizes = (): ChartGridSizes => ({ rows: [...sizes.rows], columns: [...sizes.columns] })
  const notify = () => options.onResize?.(getSizes())
  const avail = (axis: 'rows' | 'columns') => Math.max(0, (axis === 'rows' ? container.clientHeight : container.clientWidth) - gap * (sizes[axis].length - 1))
  const posSeps = () => {
    for (const { el, axis, index } of seps) {
      const frac = sizes[axis].slice(0, index + 1).reduce((s, v) => s + v, 0), pos = avail(axis) * frac + gap * (index + 0.5)
      el.setAttribute('aria-valuenow', String(Math.round(frac * 100)))
      Object.assign(el.style, axis === 'rows'
        ? { top: `${pos}px`, left: '0', width: '100%', height: `${Math.max(6, gap)}px`, transform: 'translateY(-50%)' }
        : { left: `${pos}px`, top: '0', height: '100%', width: `${Math.max(6, gap)}px`, transform: 'translateX(-50%)' })
    }
  }
  const applySizes = () => {
    container.style.gridTemplateColumns = sizes.columns.map(w => `minmax(0, ${w}fr)`).join(' ')
    container.style.gridTemplateRows = sizes.rows.map(w => `minmax(0, ${w}fr)`).join(' ')
    posSeps()
  }
  const makeSep = (axis: 'rows' | 'columns', index: number) => {
    const el = doc.createElement('div')
    el.className = 'klinecharts-pro-grid-separator'; el.dataset.axis = axis; el.dataset.boundary = String(index); el.tabIndex = 0
    el.setAttribute('role', 'separator'); el.setAttribute('aria-orientation', axis === 'rows' ? 'horizontal' : 'vertical')
    el.setAttribute('aria-label', `Resize chart ${axis} ${index + 1} and ${index + 2}`)
    el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', '100')
    Object.assign(el.style, { position: 'absolute', zIndex: '5', touchAction: 'none', cursor: axis === 'rows' ? 'row-resize' : 'col-resize', background: 'var(--klinecharts-grid-divider, rgba(120,123,134,0.55))', opacity: '0.65' })
    el.addEventListener('focus', () => { el.style.opacity = '1' })
    el.addEventListener('blur', () => { el.style.opacity = '0.65' })
    el.addEventListener('keydown', e => {
      const neg = axis === 'rows' ? 'ArrowUp' : 'ArrowLeft', pos = axis === 'rows' ? 'ArrowDown' : 'ArrowRight'
      if (e.key !== neg && e.key !== pos) return
      e.preventDefault()
      sizes[axis] = resizeGridPair(sizes[axis], index, (e.key === neg ? -1 : 1) * (e.shiftKey ? 40 : 10), avail(axis), minSz)
      applySizes(); notify()
    })
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0) return
      cancelDrag?.(); e.preventDefault(); el.focus()
      const pid = e.pointerId, origin = axis === 'rows' ? e.clientY : e.clientX, before = [...sizes[axis]], total = avail(axis)
      try { el.setPointerCapture(pid) } catch {}
      const move = (n: PointerEvent) => { if (n.pointerId === pid) { sizes[axis] = resizeGridPair(before, index, (axis === 'rows' ? n.clientY : n.clientX) - origin, total, minSz); applySizes() } }
      const finish = (commit: boolean) => {
        doc.removeEventListener('pointermove', move); doc.removeEventListener('pointerup', up); doc.removeEventListener('pointercancel', cancel); el.removeEventListener('lostpointercapture', cancel)
        cancelDrag = undefined
        try { if (el.hasPointerCapture(pid)) el.releasePointerCapture(pid) } catch {}
        if (commit) notify(); else { sizes[axis] = before; applySizes() }
      }
      const up = (n: PointerEvent) => { if (n.pointerId === pid) { move(n); finish(true) } }
      const cancel = (n: PointerEvent) => { if (n.pointerId === pid) finish(false) }
      doc.addEventListener('pointermove', move); doc.addEventListener('pointerup', up); doc.addEventListener('pointercancel', cancel); el.addEventListener('lostpointercapture', cancel)
      cancelDrag = () => finish(false)
    })
    seps.push({ el, axis, index }); container.appendChild(el)
  }
  const clear = () => { cancelDrag?.(); observer?.disconnect(); syncGroup?.destroy(); syncGroup = null; charts.forEach(c => c.dispose()); charts = []; cells = []; seps.length = 0; container.innerHTML = '' }
  const build = () => {
    clear()
    container.classList.add('klinecharts-pro-chart-grid')
    Object.assign(container.style, { display: 'grid', gridAutoRows: '', gap: `${gap}px` })
    if (options.resizable && getComputedStyle(container).position === 'static') container.style.position = 'relative'
    const rows = Math.ceil(count / columns)
    sizes = { rows: gridWeights(sizes.rows.length === rows ? sizes.rows : options.sizes?.rows, rows), columns: gridWeights(sizes.columns.length === columns ? sizes.columns : options.sizes?.columns, columns) }
    applySizes()
    for (let i = 0; i < count; i++) {
      const cell = doc.createElement('div')
      Object.assign(cell.style, { minHeight: '0', minWidth: '0', height: '100%', width: '100%', boxSizing: 'border-box', gridRow: String(Math.floor(i / columns) + 1), gridColumn: String(i % columns + 1) })
      container.appendChild(cell); cells.push(cell)
      charts.push(options.createChart(cell, i, { timeAxisVisible: options.sharedTimeAxis !== true || Math.floor(i / columns) === rows - 1 }))
    }
    if (options.sync) { syncGroup = createChartSyncGroup(typeof options.sync === 'object' ? options.sync : {}); charts.forEach(c => syncGroup!.add(c)) }
    if (options.resizable) {
      for (let i = 0; i < rows - 1; i++) makeSep('rows', i)
      for (let i = 0; i < columns - 1; i++) makeSep('columns', i)
      posSeps(); observer = new ResizeObserver(posSeps); observer.observe(container)
    }
  }

  return {
    get charts () { return charts }, get cells () { return cells }, get syncGroup () { return syncGroup }, getSizes,
    setSizes (next) {
      if (destroyed || !count) return
      cancelDrag?.()
      sizes = { rows: next.rows === undefined ? sizes.rows : gridWeights(next.rows, sizes.rows.length), columns: next.columns === undefined ? sizes.columns : gridWeights(next.columns, columns) }
      applySizes(); notify()
    },
    setLayout (n, cols) { if (destroyed) return; count = gridDimension(n); columns = Math.min(count, gridDimension(cols, columns)); build() },
    destroy () {
      if (destroyed) return
      clear(); container.classList.remove('klinecharts-pro-chart-grid'); Object.assign(container.style, orig); destroyed = true
    }
  }
}
