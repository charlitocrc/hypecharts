import type { KLineData, Styles, DeepPartial, Nullable, Chart } from 'klinecharts'
import type { ThemeDefinition } from './theme'
import type { ChartType } from './chartType'
import type { PlotStyle, ChartStorageOption } from './persist'
import type { ChartEventListener, ChartEventName, ChartVisibleRangeEvent } from './events'
import type { BeforeOrderMoveHook, ChartOrder, ChartPosition } from './trading'
import type { ChartAlert } from './alerts'
import type { ChartMark, ChartShapeOptions, ChartShapeRecord } from './marks'
import type { ChartSessionsConfig } from './sessions'
import type { ChartCatalogConfig } from './catalog'
import type { ChartPlugin } from './plugins'
import type { ChartSeriesHandle, ChartSeriesOptions } from './series'

export interface SymbolInfo {
  ticker: string; name?: string; shortName?: string; exchange?: string; market?: string
  pricePrecision?: number; volumePrecision?: number; priceCurrency?: string; type?: string
  logo?: string; description?: string; session?: string; timezone?: string
  intervals?: Period[]; minPriceDelta?: number; dataStatus?: 'streaming' | 'delayed' | 'snapshot'
}
export interface Period { multiplier: number; timespan: string; text: string }
export type DatafeedSubscribeCallback = (data: KLineData) => void
export interface DatafeedExchange { key: string; name: string; logo?: string; markets?: string[] }
export interface DatafeedSymbolType { key: string; labelKey?: string }
export interface DatafeedConfiguration {
  exchanges: DatafeedExchange[]; symbolTypes?: DatafeedSymbolType[]; intervals?: Period[]
  supportsSearch?: boolean; searchDelayMs?: number
}
export interface SymbolSearchFilters { exchange?: string; type?: string; market?: string; subcategory?: string; limit?: number }
export interface SymbolSearchResult {
  ticker: string; symbol?: string; description?: string; exchange: string; market?: string; type?: string; subcategory?: string; volume24h?: number; logo?: string
}
export type SymbolResolveErrorCode = 'unknown_symbol' | 'unknown_exchange'
export interface SymbolResolveError { name: string; code: SymbolResolveErrorCode }

/**
 * Historical + live market data provider contract.
 * For quick setups you can also pass `exchange: 'binance'` or `data: KLineData[]`
 * directly to `HypeChartOptions`, or wrap a TradingView feed with `fromTradingViewDatafeed`.
 */
export interface Datafeed {
  subscribeConnection?: (listener: (event: import('./dataRecovery').ConnectionEvent) => void) => () => void
  getHistoryKLineData (symbol: SymbolInfo, period: Period, from: number, to: number): Promise<KLineData[]>
  subscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void
  unsubscribe (symbol: SymbolInfo, period: Period, callback: DatafeedSubscribeCallback): void
  config? (): Promise<DatafeedConfiguration>
  searchSymbols? (query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]>
  resolveSymbol? (name: string): Promise<SymbolInfo>
  getServerTime? (): Promise<number>
}

export interface ChartSelection { symbol: SymbolInfo; period: Period; loading: boolean; dataReady: boolean; timeBased: boolean }
export type ChartSelectionRequest = { symbol: SymbolInfo | string; period?: Period | string } | { symbol?: SymbolInfo | string; period: Period | string }
export interface ChartSelectionOptions { signal?: AbortSignal }
export type ChartSelectionErrorCode = 'invalid_request' | 'resolve_failed' | 'load_failed' | 'aborted' | 'superseded' | 'disposed'

export type ChartDiagnosticCode = 'container_not_found' | 'stylesheet_missing' | 'container_zero_height' |
  'unsupported_period' | 'configuration_failed' | 'symbol_resolve_failed' | 'history_failed' |
  'subscription_failed' | 'recovery_failed' | 'connection_lost' | 'symbol_search_failed'

export interface ChartDiagnostic {
  readonly code: ChartDiagnosticCode; readonly severity: 'warning' | 'error'; readonly message: string
  readonly operation: 'initialize' | 'config' | 'resolveSymbol' | 'getHistoryKLineData' | 'subscribe' |
    'unsubscribe' | 'subscribeConnection' | 'recovery' | 'connection' | 'searchSymbols' | 'setPeriod'
  readonly retryable: boolean; readonly timestamp: number; readonly cause?: unknown
  readonly symbol?: SymbolInfo; readonly period?: Period; readonly symbolName?: string
  readonly requestedPeriod?: Period; readonly scope?: 'main' | 'paging' | 'indicator' | 'compare' | 'profile'
}

export type BuiltinExchange =
  | 'binance' | 'hyperliquid' | 'bybit' | 'okx' | 'coinbase'
  | 'kraken' | 'kucoin' | 'dydx' | 'lighter'

export interface ChartFeatures {
  header?: boolean
  symbolSearch?: boolean
  compare?: boolean
  timeframes?: boolean
  indicators?: boolean
  replay?: boolean
  chartType?: boolean
  settings?: boolean
  fullscreen?: boolean
  screenshot?: boolean
  undoRedo?: boolean
  workspaces?: boolean
  objectTree?: boolean
  drawingBar?: boolean
  contextMenu?: boolean
}

export interface ChartHeaderButton {
  id: string
  text: string
  title?: string
  align?: 'left' | 'right'
  active?: boolean
  onClick: () => void
}

export interface ChartContextMenuItem {
  id: string
  label: string
  value?: string
  disabled?: boolean
  separatorBefore?: boolean
  onClick: () => void
}

export interface ChartContextMenuContext {
  price?: number
  formattedPrice: string
  timestamp?: number
  symbol: SymbolInfo
  period: Period
}

export interface ChartWatermarkConfig {
  text?: string
  subtext?: string
  color?: string
  fontSize?: number
  opacity?: number
}

export type ChartWatermarkOptions = boolean | string | ChartWatermarkConfig

export interface ChartLegendItem {
  title: string
  value: string
  color?: string
}

export interface ChartLegendContext {
  bar: KLineData
  symbol: SymbolInfo
  period: Period
  theme: string
  defaultItems: ChartLegendItem[]
}

export interface ChartCustomFormatters {
  formatDate?: (timestamp: number, type: 'xAxis' | 'crosshair' | 'tooltip') => string
  formatBigNumber?: (value: string | number) => string
  /** Formats prices in the main OHLCV tooltip and right-click context menu. */
  formatPrice?: (price: number) => string
  /** Customize or replace the main candle OHLCV legend items. */
  formatLegend?: (ctx: ChartLegendContext) => ChartLegendItem[] | null | undefined
}

export type ChartSlotRenderer<TContext = void> = (container: HTMLElement, context: TContext) => void | (() => void)

export interface ChartSlots {
  /** Custom DOM content rendered on the left side of the top header bar */
  headerLeft?: ChartSlotRenderer<ChartPro>
  /** Custom DOM content rendered on the right side of the top header bar */
  headerRight?: ChartSlotRenderer<ChartPro>
  /** Custom DOM content rendered in place of the default empty/error state */
  emptyState?: ChartSlotRenderer<{ selection: ChartSelection | null; error: boolean; retry: () => void }>
  /** Custom DOM content rendered in place of the default loading spinner */
  loadingState?: ChartSlotRenderer<ChartSelection | null>
}

export type ShortcutAction =
  | 'escape' | 'delete' | 'undo' | 'redo' | 'search' | 'copy' | 'paste'
  | 'fullscreen' | 'reset' | 'scrollLeft' | 'scrollRight' | 'zoomIn' | 'zoomOut' | 'periodInput'
  | 'drawHorizontalLine' | 'drawHorizontalRay' | 'drawTrendLine' | 'drawFib'
  | 'drawVerticalLine' | 'drawCrossLine' | 'drawRect'

export interface ChartCustomShortcut {
  id?: string
  /** Key combination such as `'Mod+K'`, `'Alt+Shift+B'`, `'Escape'`, or `'/'` */
  combo: string
  /** Optional guard predicate; shortcut only fires when this returns true */
  when?: () => boolean
  /** Invoked when matched; return `false` to skip `preventDefault()` */
  handler: (event: KeyboardEvent) => void | boolean
}

export type ChartShortcutsConfig =
  | boolean
  | {
      /** Set `false` to disable all keyboard shortcuts (default: `true`) */
      enabled?: boolean
      /** Attach keydown listener to `'document'` (default) or only the chart `'container'` */
      scope?: 'document' | 'container'
      /** Override or disable (`false`) individual built-in shortcut bindings */
      bindings?: Partial<Record<ShortcutAction, string | false>>
      /** Additional custom shortcuts */
      custom?: ChartCustomShortcut[]
    }

export interface ChartVisibleRangeInput {
  from?: number
  to?: number
  fromTimestamp?: number
  toTimestamp?: number
}

export interface QuickTradeOrderRequest {
  side: 'buy' | 'sell'
  price: number
  quantity: number
  symbol: SymbolInfo
}

export interface QuickTradeQuote {
  bid?: number
  ask?: number
}

export interface QuickTradeOptions {
  /** Initial order quantity shown between Sell and Buy (default: 1) */
  defaultQuantity?: number
  /** Optional explicit bid/ask quote; falls back to the latest candle close */
  bid?: number
  ask?: number
  /** Invoked when the user clicks Sell or Buy */
  onOrder: (order: QuickTradeOrderRequest) => void
}

export type PriceAxisPosition = 'left' | 'right'

/**
 * Configuration options for constructing a `HypeChart` / `KLineChartPro` instance.
 *
 * @example
 * ```ts
 * import { HypeChart } from 'hypecharts'
 * import 'hypecharts/styles.css'
 *
 * const chart = new HypeChart({
 *   container: 'chart',
 *   exchange: 'binance',
 *   symbol: 'BTCUSDT',
 *   period: '1h',
 *   theme: 'dark'
 * })
 * ```
 */
export interface ChartProOptions {
  container: string | HTMLElement; styles?: DeepPartial<Styles>; theme?: string | ThemeDefinition; locale?: string
  drawingBarVisible?: boolean; features?: ChartFeatures; headerButtons?: ChartHeaderButton[]
  storage?: ChartStorageOption; storageKeyPrefix?: string
  watermark?: ChartWatermarkOptions; formatters?: ChartCustomFormatters
  sessions?: ChartSessionsConfig; allowSecondCandles?: boolean; priceAxisPosition?: PriceAxisPosition
  quickTrade?: QuickTradeOptions; beforeOrderMove?: BeforeOrderMoveHook
  slots?: ChartSlots; catalog?: ChartCatalogConfig; shortcuts?: ChartShortcutsConfig; plugins?: ChartPlugin[]
  onContextMenu?: (ctx: ChartContextMenuContext) => ChartContextMenuItem[] | undefined | void
  symbol?: SymbolInfo | string; period?: Period | string; periods?: Period[]
  quickPeriods?: string[]; timezone?: string; mainIndicators?: string[]; subIndicators?: string[]
  datafeed?: Datafeed; data?: KLineData[]; exchange?: BuiltinExchange
  onSymbolResolveError?: (error: SymbolResolveError) => void
  onDiagnostic?: (diagnostic: ChartDiagnostic) => void
}

export interface AddIndicatorOptions {
  pane?: 'main' | 'sub'
  calcParams?: number[]
  source?: string
  offset?: number
  timeframe?: string
  plots?: Record<string, PlotStyle>
}

export interface ChartIndicatorInfo {
  id: string
  name: string
  pane: 'main' | 'sub'
  paneId: string
  calcParams: number[]
}

export interface ScreenshotOptions {
  includeOverlay?: boolean
  type?: 'png' | 'jpeg' | 'bmp'
  backgroundColor?: string
}

/**
 * Live chart controller returned by `new HypeChart(options)`.
 * Call `dispose()` when unmounting to clean up DOM, ResizeObservers, and feed subscriptions.
 */
export interface ChartPro {
  getWorkspace (): import('./workspace').ChartWorkspaceState
  applyWorkspace (state: import('./workspace').ChartWorkspaceState): Promise<void>
  dispose (): void
  getSelection (): ChartSelection | null
  on<K extends ChartEventName> (event: K, listener: ChartEventListener<K>): () => void
  subscribeSelectionChange (listener: (selection: ChartSelection) => void): () => void
  subscribeDispose (listener: () => void): () => void
  setSelection (request: ChartSelectionRequest, options?: ChartSelectionOptions): Promise<ChartSelection>
  setTheme (theme: string | ThemeDefinition): void; getTheme (): string
  subscribeThemeChange (listener: (theme: string) => void): () => void
  getDrawings (): import('./persist').StoredDrawing[]
  setDrawings (drawings: import('./persist').StoredDrawing[]): void
  subscribeDrawingsChange (listener: (drawings: import('./persist').StoredDrawing[]) => void): () => void
  setOrders (orders: ChartOrder[]): void
  getOrders (): ChartOrder[]
  setPositions (positions: ChartPosition[]): void
  getPositions (): ChartPosition[]
  clearTrading (): void
  setAlerts (alerts: ChartAlert[]): void
  getAlerts (): ChartAlert[]
  clearAlerts (): void
  setMarks (marks: ChartMark[]): void
  getMarks (): ChartMark[]
  clearMarks (): void
  createShape (name: string, options: ChartShapeOptions): string | null
  updateShape (id: string, patch: Partial<Omit<ChartShapeOptions, 'id' | 'paneId'>>): boolean
  getShapes (): ChartShapeRecord[]
  removeShape (id: string): void
  clearShapes (): void
  addSeries (options: ChartSeriesOptions): ChartSeriesHandle | null
  removeSeries (id: string): boolean
  getSeries (): string[]
  setData (bars: KLineData[]): void
  updateBar (bar: KLineData): void
  use (plugin: ChartPlugin): () => void
  removePlugin (id: string): boolean
  getPlugins (): string[]
  registerShortcut (shortcut: ChartCustomShortcut): () => void
  setFeatures (features: Partial<ChartFeatures>): void
  getFeatures (): ChartFeatures
  getVisibleRange (): ChartVisibleRangeEvent | null
  setVisibleRange (range: ChartVisibleRangeInput): void
  zoom (scale: number, coordinate?: { x: number; y: number }): void
  resetViewport (): void
  scrollToRealTime (): void
  priceToY (price: number, paneId?: string): number | null
  yToPrice (y: number, paneId?: string): number | null
  timestampToX (timestamp: number): number | null
  xToTimestamp (x: number): number | null
  addIndicator (name: string, options?: AddIndicatorOptions): string | null
  addPineScript (source: string, options?: import('./pine').PineTemplateOptions & AddIndicatorOptions): { id: string | null; name: string; compiled: import('./pine').CompiledPineScript }
  removeIndicator (idOrName: string): boolean
  getIndicators (): ChartIndicatorInfo[]
  setChartType (type: ChartType): void
  getChartType (): ChartType
  scrollToTimestamp (timestamp: number): Promise<void>
  captureScreenshot (options?: ScreenshotOptions): string | null
  addHeaderButton (button: ChartHeaderButton): () => void
  removeHeaderButton (id: string): void
  setWatermark (watermark?: ChartWatermarkOptions): void
  setSessions (sessions?: ChartSessionsConfig): void
  setPriceAxisPosition (position: PriceAxisPosition): void
  getPriceAxisPosition (): PriceAxisPosition
  setQuickTrade (options?: QuickTradeOptions | null): void
  updateQuickTradeQuote (quote: QuickTradeQuote): void
  startReplay (timestamp?: number): boolean
  stopReplay (): void
  getReplayState (): import('./replay').ReplayState
  setStyles (styles: DeepPartial<Styles>): void; getStyles (): Styles
  setLocale (locale: string): void; getLocale (): string
  setTimezone (timezone: string): void; getTimezone (): string
  setSymbol (symbol: SymbolInfo | string): void; getSymbol (): SymbolInfo; resolvedSymbol (): SymbolInfo
  setPeriod (period: Period | string): void; getPeriod (): Period
  getChart (): Nullable<Chart>
}
