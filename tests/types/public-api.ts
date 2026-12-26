// Compile this against both the source entry point and the installed package.
import {
  KLineChartPro, HypeChart, registerTheme, registerIndicator, registerOverlay,
  createChartSyncGroup, createChartGrid, createCompositeDatafeed, ChartSelectionError,
  wrapDatafeed, createScopedStorage, matchesCombo,
  type ChartPro, type ChartProOptions, type HypeChartInstance, type HypeChartOptions,
  type ChartSelection, type SymbolInfo, type ThemeDefinition, type ReplayState,
  type Chart, type Styles, type DeepPartial, type Nullable, type Datafeed,
  type CompositeDatafeed, type ChartGrid, type ChartGridOptions, type ChartWorkspaceState,
  type ChartSelectionRequest, type ChartSelectionOptions, type ChartSelectionErrorCode,
  type ChartDiagnostic, type ChartDiagnosticCode,
  type ChartPlugin, type ChartAlert, type ChartSeriesHandle, type ChartCatalogConfig,
  type ChartSlots, type ChartShortcutsConfig, type ChartShapeRecord
} from 'hypecharts'
import 'hypecharts/styles.css'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
type Assert<T extends true> = T
// A newly added class method must also be represented in the public interface.
type SamePublicKeys = Assert<Equal<keyof ChartPro, keyof KLineChartPro>>
type SignatureMismatches = {
  [K in keyof ChartPro]: Equal<ChartPro[K], KLineChartPro[K]> extends true ? never : K
}[keyof ChartPro]
type SamePublicSignatures = Assert<Equal<SignatureMismatches, never>>

const symbol: SymbolInfo = { ticker: 'BTC' }
const feed: Datafeed = {
  async getHistoryKLineData () { return [] },
  subscribe (_symbol, _period, callback) {
    callback({ timestamp: 1_700_000_000_000, open: 1, high: 2, low: 0, close: 1 })
  },
  unsubscribe () {}
}
const options: ChartProOptions = {
  container: 'chart', symbol, period: { multiplier: 1, timespan: 'minute', text: '1m' }, datafeed: feed,
  onDiagnostic (diagnostic) {
    const event: ChartDiagnostic = diagnostic
    const code: ChartDiagnosticCode = event.code
    const retryable: boolean = event.retryable
    const cause: unknown = event.cause
    // @ts-expect-error severity is a warning/error union
    const severity: 'success' = event.severity
    // @ts-expect-error diagnostic records are read-only
    event.code = 'history_failed'
  }
}
const instance = new KLineChartPro(options)
const chart: ChartPro = instance
const shorthandOptions: HypeChartOptions = { container: 'chart', symbol: 'HYPERLIQUID:BTC', period: '15m', theme: 'matrix', datafeed: feed }
const aliasChart: HypeChartInstance = new HypeChart(shorthandOptions)
aliasChart.setPeriod('1h')
const customTheme: ThemeDefinition = {
  label: 'Custom',
  base: 'dark',
  density: 'compact',
  typography: { fontFamily: 'Inter', monoFontFamily: 'JetBrains Mono', fontSize: 12 },
  radius: { sm: 2, md: 6, lg: 10 },
  colors: { primary: '#00ff66' }
}
registerTheme('custom-test', customTheme)
aliasChart.setTheme(customTheme)
const replay: ReplayState = aliasChart.getReplayState()
const demoPlugin: ChartPlugin = { id: 'type-check-plugin', setup: ctx => { ctx.on('click', () => {}) } }
const unsubPlugin: () => void = aliasChart.use(demoPlugin)
const pluginIds: string[] = aliasChart.getPlugins()
const removedPlugin: boolean = aliasChart.removePlugin('type-check-plugin')
const alertList: ChartAlert[] = [{ id: 'a1', price: 100, condition: 'above' }]
aliasChart.setAlerts(alertList)
const activeAlerts: ChartAlert[] = aliasChart.getAlerts()
aliasChart.clearAlerts()
const seriesHandle: ChartSeriesHandle | null = aliasChart.addSeries({ id: 's1', type: 'line', data: [{ timestamp: 1, value: 2 }] })
const seriesIds: string[] = aliasChart.getSeries()
const removedSeries: boolean = aliasChart.removeSeries('s1')
const shapes: ChartShapeRecord[] = aliasChart.getShapes()
aliasChart.updateShape('s1', { lock: true })
aliasChart.clearShapes()
aliasChart.setData([])
aliasChart.updateBar({ timestamp: 1, open: 1, high: 2, low: 1, close: 1.5 })
aliasChart.setFeatures({ drawingBar: false })
const unsubShortcut: () => void = aliasChart.registerShortcut({ combo: 'Alt+X', handler: () => {} })
const yPx: number | null = aliasChart.priceToY(100)
const priceVal: number | null = aliasChart.yToPrice(50)
const xPx: number | null = aliasChart.timestampToX(1000)
const tsVal: number | null = aliasChart.xToTimestamp(50)
const wrappedFeed: Datafeed = wrapDatafeed(feed, { transformHistory: bars => bars })
const scopedStore = createScopedStorage('memory', 'ns')
const catalogCfg: ChartCatalogConfig = { indicators: { include: ['MA'] } }
const slotsCfg: ChartSlots = { headerLeft: () => {} }
const shortcutsCfg: ChartShortcutsConfig = { scope: 'container', bindings: { fullscreen: false } }
void [registerIndicator, registerOverlay, replay, unsubPlugin, pluginIds, removedPlugin, activeAlerts, seriesHandle, seriesIds, removedSeries, shapes, unsubShortcut, yPx, priceVal, xPx, tsVal, wrappedFeed, scopedStore, catalogCfg, slotsCfg, shortcutsCfg, matchesCombo]
const styles: DeepPartial<Styles> = { grid: { show: false } }
chart.setStyles(styles)
const resolvedStyles: Styles = chart.getStyles()
const core: Nullable<Chart> = chart.getChart()
core?.resize()
const current: ChartSelection | null = chart.getSelection()
const stopSelection: () => void = chart.subscribeSelectionChange(selection => {
  const state: ChartSelection = selection
  const ready: boolean = state.dataReady
  // @ts-expect-error callback state must retain its symbol types
  const wrong: number = state.symbol.ticker
})
const stopDisposal: () => void = chart.subscribeDispose(() => {})
const workspace: ChartWorkspaceState = chart.getWorkspace()
const restored: Promise<void> = chart.applyWorkspace(workspace)
// Legacy setters still return immediately alongside the awaitable selection method.
const symbolResult: void = chart.setSymbol(symbol)
const periodResult: void = chart.setPeriod(options.period!)
const selectionRequest: ChartSelectionRequest = { symbol: 'TEST:ETH', period: options.period }
const selectionOptions: ChartSelectionOptions = { signal: new AbortController().signal }
const selected: Promise<ChartSelection> = chart.setSelection(selectionRequest, selectionOptions)
selected.catch((error: unknown) => {
  if (error instanceof ChartSelectionError) {
    const code: ChartSelectionErrorCode = error.code
    const cause: unknown = error.cause
  }
})
chart.setSelection({ period: options.period! })
// @ts-expect-error at least one selection field is required
chart.setSelection({})
// @ts-expect-error cancellation uses AbortSignal
chart.setSelection({ symbol }, { signal: 'cancel' })

const group = createChartSyncGroup()
group.add(chart)
group.remove(chart)
const container = document.createElement('div')
const concreteOptions: ChartGridOptions = { container, createChart: cell => new KLineChartPro({ ...options, container: cell }) }
const concreteGrid: ChartGrid = createChartGrid(concreteOptions)
const concreteChart: KLineChartPro = concreteGrid.charts[0]
const interfaceOptions: ChartGridOptions<ChartPro> = { container, createChart: () => chart }
const interfaceGrid: ChartGrid<ChartPro> = createChartGrid(interfaceOptions)
const interfaceChart: ChartPro = interfaceGrid.charts[0]
// An unannotated factory must also infer the interface type.
const inferredInterface: ChartGrid<ChartPro> = createChartGrid({ container, createChart: () => chart })
class CustomChart extends KLineChartPro { customMethod (): void {} }
const customGrid = createChartGrid({ container, createChart: cell => new CustomChart({ ...options, container: cell }) })
customGrid.charts[0].customMethod()
const composite: CompositeDatafeed = createCompositeDatafeed([])
composite.addRoute({ feed, exchanges: ['TEST'] })
composite.destroy()

stopSelection()
stopDisposal()
chart.dispose()
// @ts-expect-error ticker must be a string
const invalid: SymbolInfo = { ticker: 123 }
// @ts-expect-error unknown methods must not silently type-check
chart.noSuchMethod()
// @ts-expect-error selection listeners must accept ChartSelection
chart.subscribeSelectionChange((selection: number) => {})
// @ts-expect-error styles must preserve core field types
chart.setStyles({ grid: { show: 'yes' } })
