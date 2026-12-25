import { render } from 'solid-js/web'
import { utils, Nullable, DeepPartial, Styles, Chart, ActionType } from 'klinecharts'
import ChartProComponent, { type ChartProComponentApi } from './ChartProComponent'
import { SymbolInfo, Period, ChartPro, ChartProOptions, ChartSelection, ChartSelectionRequest, ChartSelectionOptions, AddIndicatorOptions, ChartIndicatorInfo, ScreenshotOptions, ChartHeaderButton, ChartWatermarkOptions, PriceAxisPosition, QuickTradeOptions, QuickTradeQuote } from './types'
import type { ChartSessionsConfig } from './sessions'
import type { ChartType } from './chartType'
import { TypedEventEmitter, type ChartEventListener, type ChartEventMap, type ChartEventName } from './events'
import { TradingOverlayController, type ChartOrder, type ChartPosition } from './trading'
import { MarksAndShapesController, type ChartMark, type ChartShapeOptions } from './marks'
import { ChartSelectionError } from './selection'
import { DiagnosticReporter } from './diagnostics'
import { applyThemeCssVars, resolveTheme, type ThemeDefinition } from './theme'
import { parseSymbolName } from './symbolSelect'
import { parsePeriodText } from './aggregate'
import { createExchangeDatafeed, createStaticDatafeed } from './datafeeds/static'
import { setStorageAdapter } from './persist'

const DEFAULT_PERIOD: Period = { multiplier: 15, timespan: 'minute', text: '15m' }
const normalizeSymbol = (symbol?: SymbolInfo | string): SymbolInfo =>
  !symbol ? { ticker: 'CHART' } : typeof symbol === 'string' ? parseSymbolName(symbol) : symbol
const normalizePeriod = (period?: Period | string): Period =>
  !period ? DEFAULT_PERIOD : typeof period === 'string' ? (parsePeriodText(period) ?? DEFAULT_PERIOD) : period

const DEFAULT_PERIODS: Period[] = [
  { multiplier: 1, timespan: 'minute', text: '1m' }, { multiplier: 5, timespan: 'minute', text: '5m' },
  { multiplier: 15, timespan: 'minute', text: '15m' }, { multiplier: 1, timespan: 'hour', text: '1H' },
  { multiplier: 2, timespan: 'hour', text: '2H' }, { multiplier: 4, timespan: 'hour', text: '4H' },
  { multiplier: 1, timespan: 'day', text: 'D' }, { multiplier: 1, timespan: 'week', text: 'W' },
  { multiplier: 1, timespan: 'month', text: 'M' }, { multiplier: 1, timespan: 'year', text: 'Y' }
]

export default class KLineChartPro implements ChartPro {
  private _diagnostics: DiagnosticReporter
  private _diagnosticObserver: ResizeObserver | null = null
  private _diagnosticFrame: number | null = null
  private _integrationWarnings = new Set<string>()
  private _container: Nullable<HTMLElement>
  private _chartApi: Nullable<ChartProComponentApi> = null
  private _dispose: Nullable<() => void> = null
  private _selection: ChartSelection | null = null
  private _selectionListeners = new Set<(selection: ChartSelection) => void>()
  private _themeListeners = new Set<(theme: string) => void>()
  private _drawingsListeners = new Set<(drawings: import('./persist').StoredDrawing[]) => void>()
  private _disposeListeners = new Set<() => void>()
  private _events = new TypedEventEmitter<ChartEventMap>()
  private _trading: TradingOverlayController
  private _marks: MarksAndShapesController
  private _crosshairHandler: ((data: any) => void) | null = null
  private _visibleRangeHandler: ((data: any) => void) | null = null
  private _disposing = false

  constructor (options: ChartProOptions) {
    this._diagnostics = new DiagnosticReporter(options.onDiagnostic)
    this._trading = new TradingOverlayController(() => this.getChart(), {
      onOrderMove: evt => { if (!this._disposing) this._events.emit('orderMove', evt) },
      onOrderCancel: evt => { if (!this._disposing) this._events.emit('orderCancel', evt) }
    })
    this._marks = new MarksAndShapesController(() => this.getChart())
    this._container = utils.isString(options.container) ? document.getElementById(options.container as string) : (options.container as HTMLElement)
    if (!this._container?.classList) {
      this._diagnostics.report({ code: 'container_not_found' })
      throw new Error(utils.isString(options.container)
        ? `Chart container '${options.container}' was not found. Create it before constructing the chart.`
        : 'Chart container must be an existing element or its ID')
    }
    if (options.storage !== undefined) {
      setStorageAdapter(options.storage)
    }
    const resolvedDatafeed = options.datafeed
      ?? (options.data ? createStaticDatafeed(options.data) : options.exchange ? createExchangeDatafeed(options.exchange) : null)
    if (!resolvedDatafeed) {
      throw new Error('HypeChart requires one of `datafeed`, `data`, or `exchange` in options.')
    }
    this._container.classList.add('klinecharts-pro')
    const initialTheme = options.theme ?? 'dark'
    applyThemeCssVars(this._container, resolveTheme(initialTheme))
    const mergedStyles: DeepPartial<Styles> = options.priceAxisPosition
      ? { ...(options.styles ?? {}), yAxis: { ...(options.styles?.yAxis ?? {}), position: options.priceAxisPosition as any } }
      : (options.styles ?? {})
    this._dispose = render(() => (
      <ChartProComponent
        ref={(c: ChartProComponentApi) => { this._chartApi = c }}
        styles={mergedStyles} theme={initialTheme} locale={options.locale ?? 'en-US'}
        drawingBarVisible={options.features?.drawingBar === false ? false : (options.drawingBarVisible ?? true)}
        features={options.features} headerButtons={options.headerButtons}
        watermark={options.watermark} formatters={options.formatters} onContextMenu={options.onContextMenu}
        sessions={options.sessions} allowSecondCandles={options.allowSecondCandles} quickTrade={options.quickTrade}
        symbol={normalizeSymbol(options.symbol)} period={normalizePeriod(options.period)}
        periods={options.periods ?? DEFAULT_PERIODS} quickPeriods={options.quickPeriods ?? ['15m', '1h', '4h']}
        timezone={options.timezone ?? 'Etc/UTC'} mainIndicators={options.mainIndicators ?? ['MA']}
        subIndicators={options.subIndicators ?? ['VOL']} onSymbolResolveError={options.onSymbolResolveError}
        reportDiagnostic={(d, cur) => this._diagnostics.report(d, cur)} datafeed={resolvedDatafeed}
        onThemeChange={name => {
          for (const l of [...this._themeListeners]) {
            if (this._disposing) break
            try { l(name) } catch (e) { console.error('Chart theme listener failed', e) }
          }
        }}
        onDrawingsChange={drawings => {
          for (const l of [...this._drawingsListeners]) {
            if (this._disposing) break
            try { l(drawings) } catch (e) { console.error('Chart drawings listener failed', e) }
          }
        }}
        onReplayChange={state => {
          if (!this._disposing) this._events.emit('replay', state)
        }}
        onSelectionChange={selection => {
          this._selection = selection
          for (const l of [...this._selectionListeners]) {
            if (this._disposing) break
            try { l(selection) } catch (e) { console.error('Chart selection listener failed', e) }
          }
        }} />
    ), this._container)
    this._diagnosticObserver = new ResizeObserver(() => this._checkIntegration())
    this._diagnosticObserver.observe(this._container)
    this._checkIntegration()
  }

  private _checkIntegration (): void {
    if (this._disposing || this._diagnosticFrame !== null) return
    this._diagnosticFrame = requestAnimationFrame(() => {
      this._diagnosticFrame = null
      if (this._disposing || !this._container) return
      const warn = (code: 'stylesheet_missing' | 'container_zero_height') => {
        if (!this._integrationWarnings.has(code)) { this._integrationWarnings.add(code); this._diagnostics.report({ code }) }
      }
      if (getComputedStyle(this._container).getPropertyValue('--hypecharts-css-ready').trim() !== '1') warn('stylesheet_missing')
      if (this._container.getBoundingClientRect().height <= 0) warn('container_zero_height')
    })
  }

  getWorkspace (): import('./workspace').ChartWorkspaceState {
    if (!this._chartApi || this._disposing) throw new Error('Chart is disposed')
    return this._chartApi.getWorkspace()
  }
  applyWorkspace (state: import('./workspace').ChartWorkspaceState): Promise<void> {
    return !this._chartApi || this._disposing ? Promise.reject(new Error('Chart is disposed')) : this._chartApi.applyWorkspace(state)
  }
  getSelection (): ChartSelection | null { return this._selection }
  on<K extends ChartEventName> (event: K, listener: ChartEventListener<K>): () => void {
    if (this._disposing || this._dispose === null) return () => {}
    if (event === 'selection') return this.subscribeSelectionChange(listener as ChartEventListener<'selection'>)
    if (event === 'theme') return this.subscribeThemeChange(listener as ChartEventListener<'theme'>)
    if (event === 'drawings') return this.subscribeDrawingsChange(listener as ChartEventListener<'drawings'>)
    if (event === 'dispose') return this.subscribeDispose(listener as () => void)
    const unsub = this._events.on(event, listener)
    if (event === 'crosshair') this._ensureCrosshairBridge()
    else if (event === 'visibleRange') this._ensureVisibleRangeBridge()
    return () => {
      unsub()
      if (event === 'crosshair' && this._events.listenerCount('crosshair') === 0) this._teardownCrosshairBridge()
      else if (event === 'visibleRange' && this._events.listenerCount('visibleRange') === 0) this._teardownVisibleRangeBridge()
    }
  }
  private _ensureCrosshairBridge (): void {
    if (this._crosshairHandler) return
    const chart = this.getChart()
    if (!chart) return
    this._crosshairHandler = (data: any) => {
      if (this._disposing) return
      const bar = data?.kLineData
      this._events.emit('crosshair', {
        timestamp: bar?.timestamp,
        price: typeof data?.value === 'number' ? data.value : bar?.close,
        dataIndex: typeof data?.dataIndex === 'number' ? data.dataIndex : undefined,
        bar
      })
    }
    chart.subscribeAction(ActionType.OnCrosshairChange, this._crosshairHandler)
  }
  private _teardownCrosshairBridge (): void {
    if (!this._crosshairHandler) return
    const chart = this.getChart()
    if (chart) chart.unsubscribeAction(ActionType.OnCrosshairChange, this._crosshairHandler)
    this._crosshairHandler = null
  }
  private _ensureVisibleRangeBridge (): void {
    if (this._visibleRangeHandler) return
    const chart = this.getChart()
    if (!chart) return
    this._visibleRangeHandler = (range: any) => {
      if (this._disposing || !range) return
      const list = chart.getDataList()
      const from = typeof range.from === 'number' ? range.from : 0
      const to = typeof range.to === 'number' ? range.to : 0
      this._events.emit('visibleRange', {
        from,
        to,
        fromTimestamp: list[Math.max(0, Math.min(list.length - 1, Math.floor(from)))]?.timestamp,
        toTimestamp: list[Math.max(0, Math.min(list.length - 1, Math.floor(to)))]?.timestamp
      })
    }
    chart.subscribeAction(ActionType.OnVisibleRangeChange, this._visibleRangeHandler)
  }
  private _teardownVisibleRangeBridge (): void {
    if (!this._visibleRangeHandler) return
    const chart = this.getChart()
    if (chart) chart.unsubscribeAction(ActionType.OnVisibleRangeChange, this._visibleRangeHandler)
    this._visibleRangeHandler = null
  }
  subscribeSelectionChange (listener: (selection: ChartSelection) => void): () => void {
    if (this._disposing || this._dispose === null) return () => {}
    this._selectionListeners.add(listener)
    return () => { this._selectionListeners.delete(listener) }
  }
  subscribeThemeChange (listener: (theme: string) => void): () => void {
    if (this._disposing || this._dispose === null) return () => {}
    this._themeListeners.add(listener)
    return () => { this._themeListeners.delete(listener) }
  }
  getDrawings (): import('./persist').StoredDrawing[] { return this._chartApi?.getDrawings?.() ?? [] }
  setDrawings (drawings: import('./persist').StoredDrawing[]): void { this._chartApi?.setDrawings?.(drawings) }
  setOrders (orders: ChartOrder[]): void { if (!this._disposing) this._trading.setOrders(orders) }
  getOrders (): ChartOrder[] { return this._disposing ? [] : this._trading.getOrders() }
  setPositions (positions: ChartPosition[]): void { if (!this._disposing) this._trading.setPositions(positions) }
  getPositions (): ChartPosition[] { return this._disposing ? [] : this._trading.getPositions() }
  clearTrading (): void { if (!this._disposing) this._trading.clear() }
  setMarks (marks: ChartMark[]): void { if (!this._disposing) this._marks.setMarks(marks) }
  getMarks (): ChartMark[] { return this._disposing ? [] : this._marks.getMarks() }
  clearMarks (): void { if (!this._disposing) this._marks.clearMarks() }
  createShape (name: string, options: ChartShapeOptions): string | null {
    return this._disposing ? null : this._marks.createShape(name, options)
  }
  removeShape (id: string): void { if (!this._disposing) this._marks.removeShape(id) }
  subscribeDrawingsChange (listener: (drawings: import('./persist').StoredDrawing[]) => void): () => void {
    if (this._disposing || this._dispose === null) return () => {}
    this._drawingsListeners.add(listener)
    return () => { this._drawingsListeners.delete(listener) }
  }
  addIndicator (name: string, options?: AddIndicatorOptions): string | null {
    return this._disposing ? null : (this._chartApi?.addIndicator?.(name, options) ?? null)
  }
  removeIndicator (idOrName: string): boolean {
    return this._disposing ? false : (this._chartApi?.removeIndicator?.(idOrName) ?? false)
  }
  getIndicators (): ChartIndicatorInfo[] {
    return this._disposing ? [] : (this._chartApi?.getIndicators?.() ?? [])
  }
  setChartType (type: ChartType): void {
    if (!this._disposing) this._chartApi?.setChartType?.(type)
  }
  getChartType (): ChartType {
    return this._chartApi?.getChartType?.() ?? ('candle_solid' as ChartType)
  }
  scrollToTimestamp (timestamp: number): Promise<void> {
    return this._disposing || !this._chartApi ? Promise.resolve() : this._chartApi.scrollToTimestamp(timestamp)
  }
  captureScreenshot (options?: ScreenshotOptions): string | null {
    return this._disposing ? null : (this._chartApi?.captureScreenshot?.(options) ?? null)
  }
  addHeaderButton (button: ChartHeaderButton): () => void {
    return this._disposing || !this._chartApi ? () => {} : this._chartApi.addHeaderButton(button)
  }
  removeHeaderButton (id: string): void {
    if (!this._disposing) this._chartApi?.removeHeaderButton?.(id)
  }
  setWatermark (watermark?: ChartWatermarkOptions): void {
    if (!this._disposing) this._chartApi?.setWatermark?.(watermark)
  }
  setSessions (sessions?: ChartSessionsConfig): void {
    if (!this._disposing) this._chartApi?.setSessions?.(sessions)
  }
  setPriceAxisPosition (position: PriceAxisPosition): void {
    if (!this._disposing) this._chartApi?.setPriceAxisPosition?.(position)
  }
  getPriceAxisPosition (): PriceAxisPosition {
    return this._chartApi?.getPriceAxisPosition?.() ?? 'right'
  }
  setQuickTrade (options?: QuickTradeOptions | null): void {
    if (!this._disposing) this._chartApi?.setQuickTrade?.(options)
  }
  updateQuickTradeQuote (quote: QuickTradeQuote): void {
    if (!this._disposing) this._chartApi?.updateQuickTradeQuote?.(quote)
  }
  startReplay (timestamp?: number): boolean { return this._chartApi?.startReplay?.(timestamp) ?? false }
  stopReplay (): void { this._chartApi?.stopReplay?.() }
  getReplayState (): import('./replay').ReplayState {
    return this._chartApi?.getReplayState?.() ?? { status: 'idle', cursor: 0, total: 0, speed: 2 }
  }
  subscribeDispose (listener: () => void): () => void {
    if (this._disposing || this._dispose === null) return () => {}
    this._disposeListeners.add(listener)
    return () => { this._disposeListeners.delete(listener) }
  }
  setSelection (request: ChartSelectionRequest, options?: ChartSelectionOptions): Promise<ChartSelection> {
    if (!this._chartApi || this._disposing) return Promise.reject(new ChartSelectionError('disposed'))
    const normalized: ChartSelectionRequest = 'period' in request && typeof request.period === 'string'
      ? { ...request, period: normalizePeriod(request.period) }
      : request
    return this._chartApi.setSelection(normalized, options)
  }
  dispose (): void {
    if (this._dispose === null || this._disposing) return
    this._disposing = true
    this._diagnostics.stop(); this._diagnosticObserver?.disconnect()
    if (this._diagnosticFrame !== null) cancelAnimationFrame(this._diagnosticFrame)
    this._trading.clear()
    this._marks.clear()
    this._teardownCrosshairBridge()
    this._teardownVisibleRangeBridge()
    this._events.clear()
    const listeners = [...this._disposeListeners]
    this._disposeListeners.clear(); this._selectionListeners.clear(); this._themeListeners.clear(); this._drawingsListeners.clear(); this._selection = null
    try {
      for (const l of listeners) { try { l() } catch (e) { console.error('Chart disposal listener failed', e) } }
      this._dispose()
    } finally {
      this._dispose = null; this._chartApi = null
      this._container?.classList.remove('klinecharts-pro'); this._container?.removeAttribute('data-theme'); this._container = null
    }
  }
  setTheme (theme: string | ThemeDefinition): void {
    applyThemeCssVars(this._container, resolveTheme(theme))
    this._chartApi!.setTheme(theme)
  }
  getTheme (): string { return this._chartApi!.getTheme() }
  setStyles (styles: DeepPartial<Styles>): void { this._chartApi!.setStyles(styles) }
  getStyles (): Styles { return this._chartApi!.getStyles() }
  setLocale (locale: string): void { this._chartApi!.setLocale(locale) }
  getLocale (): string { return this._chartApi!.getLocale() }
  setTimezone (timezone: string): void { this._chartApi!.setTimezone(timezone) }
  getTimezone (): string { return this._chartApi!.getTimezone() }
  setSymbol (symbol: SymbolInfo | string): void { this._chartApi!.setSymbol(symbol) }
  getSymbol (): SymbolInfo { return this._chartApi!.getSymbol() }
  resolvedSymbol (): SymbolInfo { return this._chartApi!.resolvedSymbol() }
  setPeriod (period: Period | string): void { this._chartApi!.setPeriod(normalizePeriod(period)) }
  getPeriod (): Period { return this._chartApi!.getPeriod() }
  getChart (): Nullable<Chart> { return this._chartApi?.getChart() ?? null }
}
