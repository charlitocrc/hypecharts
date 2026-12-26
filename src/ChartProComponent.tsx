/**
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import { createSignal, createEffect, createMemo, onMount, Show, For, onCleanup, startTransition, untrack, Component, batch } from 'solid-js'
import {
  init, dispose, utils, Nullable, Chart, OverlayMode, OverlayCreate, Styles,
  TooltipIconPosition, ActionType, PaneOptions, Indicator, DomPosition, FormatDateType,
  KLineData, CandleStyle, CandleType, Overlay, Point, Coordinate, setMaxPixelRatio
} from 'klinecharts'

import { setByPath, deepClone } from './objectUtils'
import { sliceByTimestampRange } from './binarySearch'
import { FlowLoopController, buildCarryForwardBars } from './realtimeController'
import { SelectDataSourceItem, Loading, Empty, Button } from './component'
import {
  PeriodBar, DrawingBar, IndicatorModal, TimezoneModal, SettingModal,
  ScreenshotModal, IndicatorSettingModal, TextEditorModal, SymbolSearchModal, DRAWING_GROUP_ID
} from './widget'
import { POSITION_TOOLS, PositionSide, getPositionCoordinates } from './extension/position'
import { TEXT_TOOLS, getText } from './extension/annotation'
import { FREEHAND_TOOLS, shouldSample } from './extension/brush'
import { DATA_DRAWING_TOOLS, buildDerivedDrawingData, volumeProfileData } from './extension/derived'
import {
  ChartType, divergenceIndex, heikinAshi, heikinAshiBar, isBrickType, isLineLockedPeriod, isSynthetic,
  nativeCandleType, renkoBoxSize, resolveChartTypeForPeriod, transformBars
} from './chartType'
import type { CursorMode } from './widget/drawing-bar'
import { bindShortcuts, toggleFullScreen } from './shortcuts'
import { DrawingHistory } from './drawingHistory'
import { DrawingManager, DrawingEditor } from './widget/drawing-manager'
import { presetToOverlayParts, type DrawingItem } from './widget/drawing-manager/model'
import type { IndicatorSettingParams } from './widget/indicator-setting-modal'
import { plotDefaults } from './widget/indicator-setting-modal/model'
import { bindIndicatorDrag, canDragIndicatorToMain } from './indicatorDrag'
import {
  read, readMigrated, write, drawingsKey, indicatorsKey, indicatorLayoutChanges, storedIndicatorPanes, indicatorType, nextIndicatorId, symbolKey,
  toStoredDrawing, toStoredIndicator, toStoredIndicatorLayout,
  readIndicatorFavorites, writeIndicatorFavorites, readIndicatorTemplates, writeIndicatorTemplates,
  readToolbarFavorites, writeToolbarFavorites, readDrawingPresets, readDefaultDrawingPresets, writeDefaultDrawingPresets,
  readSymbolRecents, writeSymbolRecents, readSymbolPeriods, writeSymbolPeriod,
  SETTINGS_KEY, VIEWPORT_KEY, StoredDrawing, StoredIndicator, StoredIndicatorLayout, StoredSettings,
  StoredIndicatorTemplate, StoredSymbolRecent, PlotStyle, StoredCompareTarget
} from './persist'
import { parseSymbolName, qualifiedSymbolName, snapPeriod, effectivePeriods as intersectPeriods, periodDurationMs } from './symbolSelect'
import GoToDateModal from './widget/go-to-date-modal'
import IntervalBuilderModal from './widget/interval-builder-modal'
import { ProfileHistory, profileDetailPeriod, profileSource, type ProfileSource } from './profileData'
import { UTC_DAY } from './volumeProfile'
import { mapHtfBuckets } from './indicator/timeframe'
import { buildStudySourceBars, collectDownstreamIds, isStudySource, listAvailableStudySources, parseStudySource, topologicalStudyOrder } from './indicator/studySource'
import { HistoryPager, normalizeHistory, validHistoryCandle } from './historyPaging'
import { fetchRecovery, mergeRecovered } from './dataRecovery'
import { captureTimeViewport, restoreTimeViewport } from './timeViewport'
import { toChartWorkspace, type ChartWorkspaceState } from './workspace'
import WorkspaceModal from './widget/workspace-modal'
import { drawingClipboard, pasteDrawings, reorderDrawings } from './drawingObjects'
import { chartTimeAtIndex } from './multiChartTime'
import { compareTooltipValues } from './indicator/compare'
import { alignSeries, fillLeadingGaps, nextCompareColor, normalizeCompareValues, type CompareMode } from './compare'
import { translateTimezone } from './widget/timezone-modal/data'
import { bucketEnd, parsePeriodText } from './aggregate'
import type { AggregatingDatafeed } from './datafeeds/aggregate'
import i18n from './i18n'
import { SymbolInfo, Period, ChartProOptions, ChartPro, DatafeedConfiguration, DatafeedSubscribeCallback, SymbolResolveError, SymbolSearchResult, ChartSelection, ChartSelectionRequest, ChartSelectionOptions, AddIndicatorOptions, ChartIndicatorInfo, ScreenshotOptions } from './types'
import { applyThemeCssVars, resolveTheme, themeToCanvasStyles, type ThemeDefinition } from './theme'
import { ReplayController, REPLAY_SPEEDS, replayIntervalMs, type ReplaySpeed, type ReplayState } from './replay'
import { ChartSelectionError, SelectionRequests, isSelectionRequest } from './selection'
import { validDatafeedConfiguration, type DiagnosticInput } from './diagnostics'
import { computeSessionOverlay, SESSION_GROUP_ID, type ChartSessionsConfig } from './sessions'

export type ChartProComponentApi = Omit<
  ChartPro,
  | 'dispose' | 'getSelection' | 'on' | 'subscribeSelectionChange' | 'subscribeThemeChange' | 'subscribeDrawingsChange' | 'subscribeDispose'
  | 'setOrders' | 'getOrders' | 'setPositions' | 'getPositions' | 'clearTrading'
  | 'setAlerts' | 'getAlerts' | 'clearAlerts'
  | 'setMarks' | 'getMarks' | 'clearMarks' | 'createShape' | 'updateShape' | 'getShapes' | 'removeShape' | 'clearShapes'
  | 'addSeries' | 'removeSeries' | 'getSeries'
  | 'setData' | 'updateBar'
  | 'use' | 'removePlugin' | 'getPlugins' | 'registerShortcut'
  | 'getVisibleRange' | 'setVisibleRange' | 'zoom' | 'resetViewport' | 'scrollToRealTime'
  | 'priceToY' | 'yToPrice' | 'timestampToX' | 'xToTimestamp' | 'addPineScript'
> & {
  applyDirectData (bars: KLineData[]): void
  pushDirectBar (bar: KLineData): void
}

export interface ChartProComponentProps extends Required<Omit<ChartProOptions, 'container' | 'onSymbolResolveError' | 'onDiagnostic' | 'symbol' | 'period' | 'data' | 'exchange' | 'features' | 'headerButtons' | 'storage' | 'storageKeyPrefix' | 'watermark' | 'formatters' | 'sessions' | 'allowSecondCandles' | 'priceAxisPosition' | 'quickTrade' | 'beforeOrderMove' | 'slots' | 'catalog' | 'shortcuts' | 'plugins' | 'onContextMenu'>> {
  symbol: SymbolInfo
  period: Period
  features?: import('./types').ChartFeatures
  headerButtons?: import('./types').ChartHeaderButton[]
  watermark?: import('./types').ChartWatermarkOptions
  formatters?: import('./types').ChartCustomFormatters
  sessions?: ChartSessionsConfig
  allowSecondCandles?: boolean
  quickTrade?: import('./types').QuickTradeOptions
  slots?: import('./types').ChartSlots
  catalog?: import('./catalog').ChartCatalogConfig
  shortcuts?: import('./types').ChartShortcutsConfig
  getChartInstance?: () => ChartPro | null
  getCustomShortcuts?: () => import('./types').ChartCustomShortcut[]
  getContextMenuProviders?: () => Array<import('./plugins').ChartContextMenuProvider>
  onContextMenu?: (ctx: import('./types').ChartContextMenuContext) => import('./types').ChartContextMenuItem[] | undefined | void
  ref: (chart: ChartProComponentApi) => void
  reportDiagnostic: (input: DiagnosticInput, current?: () => boolean) => void
  onSymbolResolveError?: (error: SymbolResolveError) => void
  onSelectionChange?: (selection: ChartSelection) => void
  onThemeChange?: (theme: string) => void
  onDrawingsChange?: (drawings: StoredDrawing[]) => void
  onReplayChange?: (state: ReplayState) => void
  onBarUpdate?: (event: import('./events').ChartBarUpdateEvent) => void
  onHistoryLoaded?: (event: import('./events').ChartHistoryLoadedEvent) => void
  onIndicatorChange?: (event: import('./events').ChartIndicatorChangeEvent) => void
  onChartTypeChange?: (type: ChartType) => void
}

interface ChartSnapshot {
  drawings: DrawingItem[]
  indicators: StoredIndicatorLayout
  chartType: ChartType
  settings: { styles: Record<string, unknown> | null, timezone: string }
}
interface PrevSymbolPeriod { symbol: SymbolInfo, period: Period }
interface FeedSubscription extends PrevSymbolPeriod { callback: DatafeedSubscribeCallback }

const CANDLE_PANE = 'candle_pane'
const REALTIME_UPDATE_INTERVAL = 120
const COMPARE_HISTORY_RETRY_MS = 5000
const TIMESPAN_MS: Record<string, [number, number]> = {
  second: [1000, 1000], minute: [60e3, 60e3], hour: [3600e3, 3600e3],
  day: [3600e3, 86400e3], week: [3600e3, 7 * 86400e3], month: [3600e3, 31 * 86400e3], year: [3600e3, 366 * 86400e3]
}
const DATE_FMTS: Record<string, [string, string]> = {
  second: ['HH:mm:ss', 'YYYY-MM-DD HH:mm:ss'], minute: ['HH:mm', 'YYYY-MM-DD HH:mm'],
  hour: ['MM-DD HH:mm', 'YYYY-MM-DD HH:mm'], day: ['YYYY-MM-DD', 'YYYY-MM-DD'],
  week: ['YYYY-MM-DD', 'YYYY-MM-DD'], month: ['YYYY-MM', 'YYYY-MM-DD'], year: ['YYYY', 'YYYY-MM-DD']
}
const TOOLTIP_ICONS: Array<[string, string, number]> = [
  ['visible', '\ue903', 8], ['invisible', '\ue901', 8], ['setting', '\ue902', 6], ['close', '\ue900', 6]
]

const firstOf = <T,>(v: T | T[]): T | undefined => Array.isArray(v) ? v[0] : v
const keyClick = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (e.currentTarget as HTMLElement).click() } }
const samePeriod = (a: Period, b: Period) => a.multiplier === b.multiplier && a.timespan === b.timespan

function adjustFromTo (period: Period, toTimestamp: number, count: number): [number, number] {
  const [snap, step] = TIMESPAN_MS[period.timespan] ?? [0, 0]
  if (!snap) return [toTimestamp, toTimestamp]
  const to = toTimestamp - (toTimestamp % snap)
  return [to - count * period.multiplier * step, to]
}

function createIndicator (widget: Nullable<Chart>, indicatorName: string, isStack?: boolean, paneOptions?: PaneOptions, stored?: StoredIndicator): Nullable<string> {
  const type = indicatorType(indicatorName)
  if (type === 'VOL' && paneOptions?.id !== CANDLE_PANE) paneOptions = { gap: { bottom: 2 }, ...paneOptions }
  const mode = stored?.compare?.mode ?? 'pinned'
  return widget?.createIndicator({
    name: indicatorName,
    ...(type === 'VOL' ? { ownScale: paneOptions?.id === CANDLE_PANE } : {}),
    calcParams: stored?.calcParams,
    visible: stored?.visible,
    // @ts-expect-error
    styles: stored?.plots ? { plots: stored.plots } : undefined,
    ...(stored?.source !== undefined ? { source: stored.source } : {}),
    ...(stored?.offset !== undefined ? { offset: stored.offset } : {}),
    ...(stored?.timeframe !== undefined ? { timeframe: stored.timeframe } : {}),
    ...(stored?.compare !== undefined ? { extendData: { symbol: stored.compare, mode, values: [] }, ownScale: mode === 'independent' || undefined } : {}),
    createTooltipDataSource: params => {
      const { indicator, defaultStyles } = params
      const ic = defaultStyles.tooltip.icons
      const icons = [indicator.visible ? ic[1] : ic[0], ic[2], ic[3]]
      return indicatorType(indicator.name) === 'COMPARE' ? { values: compareTooltipValues(params), icons } : { icons }
    }
  }, isStack, paneOptions) ?? null
}

const ChartProComponent: Component<ChartProComponentProps> = props => {
  const [workspaceRestoring, setWorkspaceRestoring] = createSignal(false)
  const [workspaceModalVisible, setWorkspaceModalVisible] = createSignal(false)
  let pendingWorkspace: { state: ChartWorkspaceState, resolve: () => void, reject: (error: Error) => void } | null = null
  let unbindIndicatorDrag: (() => void) | undefined
  let widgetRef: HTMLDivElement | undefined
  let widget: Nullable<Chart> = null
  let chartActionsRef: HTMLDivElement | undefined
  let contextMenuRef: HTMLDivElement | undefined
  let priceUnitDom: HTMLElement
  let candlePricePrecision = props.symbol?.pricePrecision ?? 2
  let candleVolumePrecision = props.symbol?.volumePrecision ?? 0
  let candleDateTimeFormat: Intl.DateTimeFormat | undefined

  const buildDateTimeFormat = (tz?: string): Intl.DateTimeFormat => {
    const opts: Intl.DateTimeFormatOptions = { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', ...(tz ? { timeZone: tz } : {}) }
    try { return new Intl.DateTimeFormat('en', opts) } catch { return new Intl.DateTimeFormat('en') }
  }

  const candleTooltipLegends = (data: { current: KLineData }, candleStyles: CandleStyle) => {
    const k = data.current
    const labelColor = candleStyles?.tooltip?.text?.color ?? '#76808F'
    const titleColor = theme() === 'dark' ? '#DEDEDE' : '#1B1B1B'
    const bar = candleStyles?.bar
    const valueColor = k.close > k.open ? (bar?.upColor ?? '#10B981') : (k.close < k.open ? (bar?.downColor ?? '#ba4a4a') : (bar?.noChangeColor ?? '#888888'))
    const s = symbol()
    const price = (v: number) => {
      if (props.formatters?.formatPrice) {
        try { return props.formatters.formatPrice(v) } catch {}
      }
      return utils.formatPrecision(v, candlePricePrecision)
    }
    const fmt = candleDateTimeFormat ??= buildDateTimeFormat(timezone().key)
    const timeText = (() => {
      if (props.formatters?.formatDate) {
        try { return props.formatters.formatDate(k.timestamp, 'tooltip') } catch {}
      }
      return utils.formatDate(fmt, k.timestamp, (period().timespan === 'second' || period().timespan === 'tick') ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD HH:mm')
    })()
    const volRaw = utils.formatPrecision(k.volume ?? candleStyles?.tooltip?.defaultValue ?? 'n/a', candleVolumePrecision)
    const volText = (() => {
      if (props.formatters?.formatBigNumber) {
        try { return props.formatters.formatBigNumber(volRaw) } catch {}
      }
      return utils.formatBigNumber(volRaw)
    })()
    const defaultLegend = [
      { title: '', value: { text: s?.shortName ?? s?.name ?? s?.ticker ?? '', color: titleColor } },
      { title: { text: 'Time: ', color: labelColor }, value: { text: timeText, color: labelColor } },
      ...([['O: ', k.open], ['H: ', k.high], ['L: ', k.low], ['C: ', k.close]] as const).map(([t, v]) => ({ title: { text: t, color: labelColor }, value: { text: price(v), color: valueColor } })),
      { title: { text: 'V: ', color: labelColor }, value: { text: volText, color: valueColor } }
    ]
    if (props.formatters?.formatLegend) {
      try {
        const custom = props.formatters.formatLegend({
          bar: k,
          symbol: s,
          period: period(),
          theme: resolveTheme(theme()).name,
          defaultItems: defaultLegend.map(item => ({
            title: typeof item.title === 'string' ? item.title : item.title.text,
            value: item.value.text,
            color: item.value.color
          }))
        })
        if (Array.isArray(custom)) {
          return custom.map(item => ({
            title: item.title ? { text: item.title, color: labelColor } : '',
            value: { text: item.value, color: item.color ?? valueColor }
          }))
        }
      } catch (err) {
        console.error('formatLegend callback failed', err)
      }
    }
    return defaultLegend
  }

  const [featuresState, setFeaturesState] = createSignal<import('./types').ChartFeatures>({ ...(props.features ?? {}) })

  const historyPager = new HistoryPager()
  const [historyPagingError, setHistoryPagingError] = createSignal(false)
  const [recoveryError, setRecoveryError] = createSignal(false)
  let recovering: { request: number, live: Set<number> } | null = null
  let releaseConnection: (() => void) | undefined
  let reqId = 0
  let mainLoadError: ChartSelectionError | undefined
  let disposed = false

  const reportDiagnostic = (input: DiagnosticInput, current: () => boolean = () => true) =>
    props.reportDiagnostic(input, () => !disposed && current())

  const unsubscribeFeed = (sub: FeedSubscription, scope?: DiagnosticInput['scope'], current: () => boolean = () => true) => {
    try { props.datafeed.unsubscribe(sub.symbol, sub.period, sub.callback) } catch (cause) {
      reportDiagnostic({ code: 'subscription_failed', operation: 'unsubscribe', cause, symbol: sub.symbol, period: sub.period, scope, retryable: false }, current)
    }
  }

  const studyFailures = new Map<string, object>()
  const studyDiagnostic = (key: string, input: DiagnosticInput, current: () => boolean) => {
    if (!current() || studyFailures.has(key)) return
    if (studyFailures.size >= 128) studyFailures.delete(studyFailures.keys().next().value as string)
    const marker = {}
    studyFailures.set(key, marker)
    reportDiagnostic(input, () => studyFailures.get(key) === marker && current())
  }
  const connectionOutages = new Map<string, object>()
  let connectionSymbol = ''
  let unbindShortcuts: Nullable<() => void> = null

  const [theme, setTheme] = createSignal<string | ThemeDefinition>(props.theme)
  const [styles, setStyles] = createSignal(props.styles)
  const [locale, setLocale] = createSignal(props.locale)
  const [symbol, setSymbol] = createSignal(props.symbol)
  const [period, setPeriod] = createSignal(props.period)
  const [selectionResolving, setSelectionResolving] = createSignal(false)
  const selectionRequests = new SelectionRequests(setSelectionResolving)
  const [indicatorModalVisible, setIndicatorModalVisible] = createSignal(false)
  const [feedConfig, setFeedConfig] = createSignal<DatafeedConfiguration | null>(null)
  const [symbolSearchVisible, setSymbolSearchVisible] = createSignal(false)
  const [symbolSearchMode, setSymbolSearchMode] = createSignal<'symbol' | 'compare'>('symbol')
  const [symbolRecents, setSymbolRecents] = createSignal<StoredSymbolRecent[]>(readSymbolRecents())
  const resolveCache = new Map<string, SymbolInfo>()

  const [customPeriods, setCustomPeriods] = createSignal<Period[]>([])
  const effectivePeriods = createMemo(() => {
    const list = [...intersectPeriods([...props.periods], [symbol()?.intervals, feedConfig()?.intervals])]
    for (const p of customPeriods()) {
      if (list.some(c => samePeriod(c, p))) continue
      const idx = list.findIndex(c => periodDurationMs(c) > periodDurationMs(p))
      if (idx < 0) list.push(p); else list.splice(idx, 0, p)
    }
    return list
  })

  const addCustomInterval = (p: Period) => {
    if (!effectivePeriods().some(c => samePeriod(c, p))) {
      ;(props.datafeed as unknown as Partial<AggregatingDatafeed>).declareInterval?.(p)
      setCustomPeriods(cur => [...cur, p])
    }
    changePeriod(p)
  }

  const searchAvailable = () => typeof props.datafeed.searchSymbols === 'function' && feedConfig()?.supportsSearch !== false

  const deriveFallbackSymbol = (name: string, base: SymbolInfo): SymbolInfo => {
    const parsed = parseSymbolName(name)
    return { ...base, ticker: parsed.ticker, ...(parsed.exchange !== undefined ? { exchange: parsed.exchange } : {}) }
  }

  let symbolResolveGeneration = 0
  const applySymbol = (input: SymbolInfo | string) => {
    selectionRequests.cancel('superseded')
    const generation = ++symbolResolveGeneration
    if (typeof input !== 'string') { setSymbol(input); return }
    const cached = resolveCache.get(input)
    if (cached) { setSymbol(cached); return }
    const resolve = props.datafeed.resolveSymbol
    if (!resolve) { setSymbol(deriveFallbackSymbol(input, untrack(symbol))); return }
    Promise.resolve().then(() => resolve.call(props.datafeed, input)).then(info => {
      if (disposed || generation !== symbolResolveGeneration) return
      resolveCache.set(input, info)
      setSymbol(info)
    }).catch(error => {
      if (!disposed && generation === symbolResolveGeneration) notifyResolveError(input, error)
    })
  }

  const notifyResolveError = (name: string, error: unknown) => {
    const generation = symbolResolveGeneration
    reportDiagnostic({ code: 'symbol_resolve_failed', symbolName: name, cause: error }, () => generation === symbolResolveGeneration)
    try {
      props.onSymbolResolveError?.({ name, code: (error as { code?: string })?.code === 'unknown_exchange' ? 'unknown_exchange' : 'unknown_symbol' })
    } catch (e) { console.error('Chart symbol resolution listener failed', e) }
  }

  const setSelection = (request: ChartSelectionRequest, options?: ChartSelectionOptions): Promise<ChartSelection> => {
    if (disposed) return Promise.reject(new ChartSelectionError('disposed'))
    if (!isSelectionRequest(request)) return Promise.reject(new ChartSelectionError('invalid_request'))
    const operation = selectionRequests.begin(options?.signal)
    if (!selectionRequests.current(operation)) return operation.promise
    const generation = ++symbolResolveGeneration
    pendingWorkspace?.reject(new Error('Workspace load interrupted by selection change'))
    pendingWorkspace = null
    setWorkspaceRestoring(false)
    const current = () => !disposed && generation === symbolResolveGeneration && selectionRequests.current(operation)
    void (async () => {
      let nextSymbol = untrack(symbol)
      try {
        const input = request.symbol
        if (typeof input === 'string') {
          nextSymbol = resolveCache.get(input) ?? (props.datafeed.resolveSymbol ? await props.datafeed.resolveSymbol(input) : deriveFallbackSymbol(input, nextSymbol))
          if (!current()) return
          if (!nextSymbol || typeof nextSymbol.ticker !== 'string' || !nextSymbol.ticker.trim()) throw new Error('Datafeed returned invalid symbol metadata')
          resolveCache.set(input, nextSymbol)
        } else if (input !== undefined) nextSymbol = input
      } catch (cause) {
        if (!current()) return
        selectionRequests.fail(operation, new ChartSelectionError('resolve_failed', cause))
        if (typeof request.symbol === 'string') notifyResolveError(request.symbol, cause)
        return
      }
      if (!current()) return
      try {
        batch(() => {
          selectionRequests.activate(operation)
          if (request.symbol !== undefined) setSymbol(nextSymbol)
          if (request.period !== undefined) {
            const nextPeriod = typeof request.period === 'string' ? parsePeriodText(request.period) : request.period
            if (nextPeriod) commitPeriod(nextPeriod)
          }
          setRetryTick(t => t + 1)
        })
      } catch (cause) {
        if (current()) {
          selectionRequests.fail(operation, new ChartSelectionError('load_failed', cause))
          const requestId = reqId
          reportDiagnostic({ code: 'history_failed', symbol: nextSymbol, period: untrack(period), cause, scope: 'main' }, () => reqId === requestId)
        }
      }
    })()
    return operation.promise
  }

  if (typeof props.symbol === 'string') applySymbol(props.symbol)

  const openSymbolSearch = (mode: 'symbol' | 'compare' = 'symbol') => {
    if (!searchAvailable()) return
    setSymbolSearchMode(mode)
    setSymbolSearchVisible(true)
  }

  const pushSymbolRecent = (r: SymbolSearchResult) => {
    const recent: StoredSymbolRecent = {
      exchange: r.exchange, ticker: r.ticker,
      ...(r.symbol !== undefined ? { symbol: r.symbol } : {}),
      ...(r.description !== undefined ? { description: r.description } : {}),
      ...(r.market !== undefined ? { market: r.market } : {}),
      ...(r.type !== undefined ? { type: r.type } : {})
    }
    const next = [recent, ...symbolRecents().filter(i => !(i.exchange.toUpperCase() === recent.exchange.toUpperCase() && i.ticker === recent.ticker))].slice(0, 10)
    setSymbolRecents(next)
    writeSymbolRecents(next)
  }

  const commitPeriod = (next: Period) => {
    writeSymbolPeriod(symbolKey(untrack(symbol)), next.text)
    setPeriod(next)
  }
  const changePeriod = (next: Period) => { selectionRequests.cancel('superseded'); commitPeriod(next) }

  const [mainIndicators, setMainIndicators] = createSignal([...(props.mainIndicators!)])
  const [subIndicators, setSubIndicators] = createSignal<Record<string, string>>({})

  const eachIndicator = (fn: (name: string, paneId: string) => void, tracked = true) => {
    const main = tracked ? mainIndicators() : untrack(mainIndicators)
    const sub = tracked ? subIndicators() : untrack(subIndicators)
    main.forEach(name => fn(name, CANDLE_PANE))
    Object.entries(sub).forEach(([name, paneId]) => fn(name, paneId))
  }

  // DATA-004: volume profile detail cache
  const profileHistory = new ProfileHistory()
  let currentProfileSource: ProfileSource | undefined
  let profileTimer: ReturnType<typeof setTimeout> | null = null
  let profileEpoch = 0, profileDataset = '', profileJobKey = '', profileDetailBars: KLineData[] = [], profilePending = false
  let lastProfileBuild: { key: string, detail: KLineData[], source: ProfileSource } | undefined
  const publishedProfiles = new WeakMap<Indicator, { source: ProfileSource, unsupported: boolean }>()

  const profileInstances = () => {
    const out: Array<{ name: string, paneId: string, indicator: Indicator }> = []
    eachIndicator((name, paneId) => {
      if (indicatorType(name) !== 'VRVP' && indicatorType(name) !== 'SVP') return
      const indicator = widget?.getIndicatorByPaneId(paneId, name) as Nullable<Indicator>
      if (indicator?.visible) out.push({ name, paneId, indicator })
    })
    return out
  }

  const publishProfileSource = (source: ProfileSource) => {
    const changed = currentProfileSource !== source
    currentProfileSource = source
    profileInstances().forEach(({ name, paneId, indicator }) => {
      const unsupported = isBrickType(untrack(candleType)) || (indicatorType(name) === 'SVP' && periodDurationMs(untrack(period)) > UTC_DAY)
      const prev = publishedProfiles.get(indicator)
      if (prev?.source === source && prev.unsupported === unsupported) return
      publishedProfiles.set(indicator, { source, unsupported })
      widget?.overrideIndicator({ name, extendData: { ...indicator.extendData, volumeProfile: { ...source, unsupported } } }, paneId)
    })
    if (changed) refreshDataDrawings(false)
  }

  const resetProfileJob = () => { profileJobKey = ''; profileDetailBars = []; profilePending = false }

  const refreshProfiles = async () => {
    profileTimer = null
    const chart = widget
    if (!chart || disposed || loadingVisible() || rawData.length === 0) return
    const allInstances = profileInstances()
    const brick = isBrickType(untrack(candleType))
    const parent = untrack(period)
    const instances = allInstances.filter(({ name }) => !brick && !(indicatorType(name) === 'SVP' && periodDurationMs(parent) > UTC_DAY))
    const drawings = [...dataDrawingIds].map(id => chart.getOverlayById(id))
      .filter(o => o?.name === 'fixedRangeVolumeProfile' && o.visible && !brick)
    if (!instances.length && !drawings.length) {
      profileEpoch++; profileHistory.cancelPending(); resetProfileJob()
      if (allInstances.length) publishProfileSource({ ...profileSource(rawData, parent, []), unsupported: true })
      else currentProfileSource = undefined
      return
    }
    const currentSymbol = untrack(symbol)
    const dataset = `${symbolKey(currentSymbol)}|${parent.multiplier}${parent.timespan}`
    if (profileDataset !== dataset) { profileDataset = dataset; profileHistory.reset(); currentProfileSource = undefined; resetProfileJob() }
    const dataRequest = reqId, raw = rawData.slice(), visible = chart.getVisibleRange()
    let from = instances.length ? Math.max(0, Math.min(raw.length - 1, Math.floor(visible.from))) : raw.length - 1
    let to = instances.length ? Math.max(from, Math.min(raw.length - 1, Math.ceil(visible.to) - 1)) : 0
    if (instances.some(({ name }) => indicatorType(name) === 'SVP')) {
      const day = (i: number) => Math.floor(raw[i].timestamp / UTC_DAY)
      while (from > 0 && day(from - 1) === day(from)) from--
      while (to + 1 < raw.length && day(to + 1) === day(to)) to++
    }
    for (const drawing of drawings) {
      for (const pt of drawing!.points) {
        const idx = pt.timestamp !== undefined ? raw.findIndex(b => b.timestamp === pt.timestamp) : Math.round(pt.dataIndex ?? 0)
        if (idx >= 0 && idx < raw.length) { from = Math.min(from, idx); to = Math.max(to, idx) }
      }
    }
    const now = Date.now()
    let closedTo = to
    while (closedTo >= from && bucketEnd(raw[closedTo].timestamp, parent) > now) closedTo--
    const left = raw[from].timestamp
    const right = closedTo >= from ? bucketEnd(raw[closedTo].timestamp, parent) : left
    const advertised = currentSymbol.intervals ?? untrack(feedConfig)?.intervals ?? props.periods
    const finer = !brick ? profileDetailPeriod(parent, advertised, left, right) : undefined
    const jobKey = `${dataset}|${left}|${right}|${finer?.text ?? ''}`
    const buildSource = (detail: KLineData[], state: ProfileSource['state'] = 'ready'): ProfileSource => {
      const tail = rawData[rawData.length - 1]
      const key = `${jobKey}:${reqId}:${rawData.length}:${rawData[0]?.timestamp}:${tail?.timestamp}:${tail?.open}:${tail?.high}:${tail?.low}:${tail?.close}:${tail?.volume}:${state}`
      if (lastProfileBuild?.key === key && lastProfileBuild.detail === detail) return lastProfileBuild.source
      const latest = rawData.slice()
      const src = profileSource(latest, parent, detail, finer)
      const q = profileSource(latest.filter(b => b.timestamp >= left && b.timestamp < bucketEnd(raw[to].timestamp, parent)), parent, detail, finer)
      const res = { ...src, state, detailedParents: q.detailedParents, fallbackParents: q.fallbackParents }
      lastProfileBuild = { key, detail, source: res }
      return res
    }
    if (jobKey === profileJobKey) {
      publishProfileSource(buildSource(profileDetailBars, profilePending ? 'loading' : finer ? 'ready' : 'unavailable'))
      return
    }
    profileHistory.cancelPending()
    profileJobKey = jobKey; profileDetailBars = []
    const epoch = ++profileEpoch
    profilePending = !!finer && right > left
    publishProfileSource(buildSource(profileDetailBars, profilePending ? 'loading' : 'unavailable'))
    if (!finer || right <= left) return
    const profileCurrent = () => !disposed && dataRequest === reqId && epoch === profileEpoch && dataset === profileDataset
    const bars = await profileHistory.load(props.datafeed, currentSymbol, finer, left, right, cause => {
      reportDiagnostic({ code: 'history_failed', cause, symbol: currentSymbol, period: finer, scope: 'profile', retryable: false }, profileCurrent)
    })
    if (!profileCurrent()) return
    profileDetailBars = bars; profilePending = false
    publishProfileSource(buildSource(bars))
  }

  const scheduleProfiles = () => { if (!disposed && profileTimer === null) profileTimer = setTimeout(() => { void refreshProfiles() }, 160) }

  // Shared helper for HTF & Compare live subscriptions
  const subscribeStudyFeed = (
    subs: Map<string, FeedSubscription>, seriesMap: Map<string, KLineData[]>,
    key: string, subSymbol: SymbolInfo, p: Period, scope: 'indicator' | 'compare',
    diagPrefix: string, current: () => boolean, onBar: () => void
  ): boolean => {
    const callback: DatafeedSubscribeCallback = bar => {
      if (!current() || subs.get(key)?.callback !== callback || !validHistoryCandle(bar)) return
      const series = seriesMap.get(key)
      if (!series) return
      const last = series[series.length - 1]
      if (!last || bar.timestamp > last.timestamp) series.push(bar)
      else if (bar.timestamp === last.timestamp) series[series.length - 1] = bar
      else return
      onBar()
    }
    subs.set(key, { symbol: subSymbol, period: p, callback })
    try {
      props.datafeed.subscribe(subSymbol, p, callback)
      studyFailures.delete(`${diagPrefix}-subscribe:${key}`)
    } catch (cause) {
      if (subs.get(key)?.callback === callback) subs.delete(key)
      unsubscribeFeed({ symbol: subSymbol, period: p, callback }, scope, current)
      studyDiagnostic(`${diagPrefix}-subscribe:${key}`, { code: 'subscription_failed', cause, symbol: subSymbol, period: p, scope }, current)
      throw cause
    }
    if (!current()) { unsubscribeFeed({ symbol: subSymbol, period: p, callback }, scope, current); return false }
    return true
  }

  // IND-002: higher-timeframe studies
  const htfSeries = new Map<string, KLineData[]>()
  const htfSubs = new Map<string, FeedSubscription>()
  const htfPending = new Map<string, Promise<KLineData[]>>()
  let studyEpoch = 0

  const htfKeyUsed = (key: string) => {
    let found = false
    eachIndicator((name, paneId) => {
      if (found) return
      const ind = widget?.getIndicatorByPaneId(paneId, name) as Nullable<{ timeframe?: string }>
      if (ind?.timeframe && `${symbolKey(untrack(symbol))}|${ind.timeframe}` === key) found = true
    }, false)
    return found
  }

  const ensureHtfBars = async (subSymbol: SymbolInfo, p: Period): Promise<KLineData[]> => {
    const key = `${symbolKey(subSymbol)}|${p.text}`
    const epoch = studyEpoch, request = reqId
    const current = () => !disposed && epoch === studyEpoch && request === reqId && htfKeyUsed(key)
    if (!current()) return []
    let bars = htfSeries.get(key)
    if (bars === undefined) {
      let pending = htfPending.get(key)
      if (!pending) {
        const [from, to] = adjustFromTo(p, Date.now(), 2000)
        pending = Promise.resolve().then(async () => {
          if (!current() || htfPending.get(key) !== pending) return []
          const fetched = await props.datafeed.getHistoryKLineData(subSymbol, p, from, to)
          if (!current() || htfPending.get(key) !== pending) return []
          const normalized = normalizeHistory(fetched)
          studyFailures.delete(`htf-history:${key}`)
          htfSeries.set(key, normalized)
          return normalized
        }).catch(cause => {
          if (htfPending.get(key) === pending) studyDiagnostic(`htf-history:${key}`, { code: 'history_failed', cause, symbol: subSymbol, period: p, scope: 'indicator' }, current)
          throw cause
        }).finally(() => { if (htfPending.get(key) === pending) htfPending.delete(key) })
        htfPending.set(key, pending)
      }
      await pending
      bars = htfSeries.get(key)
      if (bars === undefined) return []
    }
    if (!current()) return []
    if (!htfSubs.has(key)) subscribeStudyFeed(htfSubs, htfSeries, key, subSymbol, p, 'indicator', 'htf', current, () => { void refreshHtfIndicators() })
    return bars
  }

  const refreshHtfIndicators = async () => {
    const chart = widget
    if (!chart || disposed || chart.getDataList().length === 0) return
    const request = reqId, epoch = studyEpoch, jobs: Promise<unknown>[] = []
    eachIndicator((name, paneId) => {
      const ind = chart.getIndicatorByPaneId(paneId, name) as Nullable<{ timeframe?: string, timeframeData?: KLineData[] }>
      const p = ind?.timeframe ? props.periods.find(c => c.text === ind.timeframe) : undefined
      if (!ind?.timeframe || !p) return
      const tf = ind.timeframe
      jobs.push(ensureHtfBars({ ...untrack(symbol) }, p).then(bars => {
        if (disposed || request !== reqId || epoch !== studyEpoch || chart.getIndicatorByPaneId(paneId, name) !== ind || ind.timeframe !== tf) return
        ind.timeframeData = mapHtfBuckets(chart.getDataList(), bars)
        return chart.calcInstance(name, paneId)
      }))
    })
    await Promise.all(jobs).catch(() => {})
  }

  const pruneHtfState = () => {
    const used = new Set<string>()
    eachIndicator((name, paneId) => {
      const ind = widget?.getIndicatorByPaneId(paneId, name) as Nullable<{ timeframe?: string }>
      if (ind?.timeframe) used.add(`${symbolKey(symbol())}|${ind.timeframe}`)
    })
    for (const key of htfPending.keys()) if (!used.has(key)) htfPending.delete(key)
    for (const [key, sub] of [...htfSubs.entries()]) {
      if (used.has(key)) continue
      htfSubs.delete(key); htfSeries.delete(key)
      studyFailures.delete(`htf-history:${key}`); studyFailures.delete(`htf-subscribe:${key}`)
      unsubscribeFeed(sub, 'indicator')
    }
  }

  // M5: compare symbols on the main pane
  const compareBars = new Map<string, KLineData[]>()
  const compareSubs = new Map<string, FeedSubscription>()
  let compareRefreshTimer: Nullable<ReturnType<typeof setTimeout>> = null
  const compareHistoryDone = new Set<string>()
  const compareHistoryTried = new Map<string, number>()
  const comparePending = new Map<string, Promise<void>>()

  const scheduleCompareRefresh = () => {
    if (disposed || compareRefreshTimer !== null) return
    compareRefreshTimer = setTimeout(() => { compareRefreshTimer = null; void refreshCompares() }, REALTIME_UPDATE_INTERVAL)
  }

  const compareTargets = () => {
    const chart = widget
    if (!chart) return []
    const out: Array<{ name: string, target: StoredCompareTarget, mode: CompareMode }> = []
    mainIndicators().forEach(name => {
      if (indicatorType(name) !== 'COMPARE') return
      const inst = chart.getIndicatorByPaneId(CANDLE_PANE, name) as Nullable<{ extendData?: { symbol?: StoredCompareTarget, mode?: CompareMode } }>
      if (inst?.extendData?.symbol) out.push({ name, target: inst.extendData.symbol, mode: inst.extendData.mode ?? 'pinned' })
    })
    return out
  }

  const addCompare = async (result: SymbolSearchResult) => {
    const chart = widget
    if (!chart) return
    if (compareTargets().some(e => e.target.ticker === result.ticker && (e.target.exchange ?? '').toUpperCase() === result.exchange.toUpperCase())) {
      void refreshCompares(); return
    }
    const taken = compareTargets().map(e => (chart.getIndicatorByPaneId(CANDLE_PANE, e.name) as any)?.styles?.plots?.compare?.color ?? '').filter(Boolean)
    const id = nextIndicatorId('COMPARE', [...mainIndicators(), ...Object.keys(subIndicators())])
    const shortName = result.symbol ?? result.ticker
    const target: StoredCompareTarget = { ticker: result.ticker, exchange: result.exchange, market: result.market, shortName, mode: 'independent' }
    if (!createIndicator(chart, id, true, { id: CANDLE_PANE }, { name: id, compare: target, plots: { compare: { color: nextCompareColor(taken) } } })) return
    setMainIndicators([...mainIndicators(), id])
    persistIndicators(activeIndicatorTicker, historyLabel('history_add_compare', shortName))
    void refreshCompares()
  }

  const ensureCompareBars = async (target: StoredCompareTarget, sourcePeriod: Period): Promise<KLineData[]> => {
    const key = `${symbolKey(target)}|${sourcePeriod.text}`
    const request = reqId, epoch = studyEpoch
    const current = () => !disposed && request === reqId && epoch === studyEpoch &&
      compareTargets().some(e => `${symbolKey(e.target)}|${untrack(period).text}` === key)
    if (!current()) return []
    if (!compareBars.has(key)) compareBars.set(key, [])
    const subSymbol: SymbolInfo = { ticker: target.ticker, exchange: target.exchange, market: target.market, shortName: target.shortName, name: target.name }
    if (!compareSubs.has(key) && !disposed) {
      if (!subscribeStudyFeed(compareSubs, compareBars, key, subSymbol, sourcePeriod, 'compare', 'compare', current, scheduleCompareRefresh)) return []
    }
    const alreadyPending = comparePending.has(key)
    if (!alreadyPending && !compareHistoryDone.has(key) && Date.now() - (compareHistoryTried.get(key) ?? 0) > COMPARE_HISTORY_RETRY_MS) {
      compareHistoryTried.set(key, Date.now())
      const pending = Promise.resolve().then(async () => {
        if (!current() || comparePending.get(key) !== pending) return
        const [from, to] = adjustFromTo(sourcePeriod, Date.now(), 500)
        const fetched = await props.datafeed.getHistoryKLineData(subSymbol, sourcePeriod, from, to)
        if (!current() || comparePending.get(key) !== pending) return
        studyFailures.delete(`compare-history:${key}`)
        compareHistoryDone.add(key)
        const byTs = new Map<number, KLineData>()
        for (const bar of normalizeHistory(fetched)) byTs.set(bar.timestamp, bar)
        for (const bar of compareBars.get(key) ?? []) byTs.set(bar.timestamp, bar)
        compareBars.set(key, [...byTs.values()].sort((a, b) => a.timestamp - b.timestamp))
      }).catch(cause => {
        if (comparePending.get(key) === pending) studyDiagnostic(`compare-history:${key}`, { code: 'history_failed', cause, symbol: target, period: sourcePeriod, scope: 'compare' }, current)
      }).finally(() => { if (comparePending.get(key) === pending) comparePending.delete(key) })
      comparePending.set(key, pending)
    }
    if (!alreadyPending) await comparePending.get(key)
    return current() ? compareBars.get(key) ?? [] : []
  }

  const refreshCompares = async () => {
    const chart = widget
    if (!chart || disposed || chart.getDataList().length === 0) return
    const request = reqId, epoch = studyEpoch, jobs: Promise<unknown>[] = []
    compareTargets().forEach(({ name, target, mode }) => {
      const inst = chart.getIndicatorByPaneId(CANDLE_PANE, name) as any
      jobs.push(ensureCompareBars(target, untrack(period)).then(bars => {
        if (disposed || request !== reqId || epoch !== studyEpoch || chart.getIndicatorByPaneId(CANDLE_PANE, name) !== inst ||
          symbolKey(inst?.extendData?.symbol ?? {}) !== symbolKey(target) || (inst?.extendData?.mode ?? 'pinned') !== mode) return
        const latest = chart.getDataList()
        if (!latest.length) return
        const values = normalizeCompareValues(fillLeadingGaps(alignSeries(latest.map(b => b.timestamp), bars)), latest[0].close, mode)
        if (!values) return
        chart.overrideIndicator({
          name,
          extendData: { ...(inst?.extendData ?? {}), symbol: target, mode, values },
          ownScale: mode === 'independent',
          ...(inst?.shortName === 'COMPARE' && target.shortName ? { shortName: target.shortName } : {})
        } as any, CANDLE_PANE)
      }))
    })
    await Promise.all(jobs).catch(() => {})
  }

  const pruneCompareState = () => {
    const used = new Set(compareTargets().map(({ target }) => `${symbolKey(target)}|${untrack(period).text}`))
    for (const key of comparePending.keys()) if (!used.has(key)) comparePending.delete(key)
    for (const [key, sub] of [...compareSubs.entries()]) {
      if (used.has(key)) continue
      compareSubs.delete(key); compareBars.delete(key); compareHistoryDone.delete(key); compareHistoryTried.delete(key)
      studyFailures.delete(`compare-history:${key}`); studyFailures.delete(`compare-subscribe:${key}`)
      unsubscribeFeed(sub, 'compare')
    }
  }

  const resetStudyData = () => {
    studyEpoch++; studyFailures.clear(); htfPending.clear(); comparePending.clear()
    const subs = [...htfSubs.values(), ...compareSubs.values()]
    htfSubs.clear(); compareSubs.clear(); htfSeries.clear(); compareBars.clear()
    compareHistoryDone.clear(); compareHistoryTried.clear()
    if (compareRefreshTimer !== null) { clearTimeout(compareRefreshTimer); compareRefreshTimer = null }
    for (const sub of subs) unsubscribeFeed(sub)
  }

  const [indicatorFavorites, setIndicatorFavorites] = createSignal(readIndicatorFavorites())
  const [toolbarFavorites, setToolbarFavorites] = createSignal(readToolbarFavorites())
  const [drawingPresets] = createSignal(readDrawingPresets())
  const [defaultDrawingPresets, setDefaultDrawingPresets] = createSignal(readDefaultDrawingPresets())
  const [indicatorTemplates, setIndicatorTemplates] = createSignal(readIndicatorTemplates())

  const toggleFav = (get: () => string[], set: (v: string[]) => void, save: (v: string[]) => void) => (name: string) => {
    const next = get().includes(name) ? get().filter(i => i !== name) : [...get(), name]
    set(next); save(next)
  }
  const toggleToolbarFavorite = toggleFav(toolbarFavorites, setToolbarFavorites, writeToolbarFavorites)
  const toggleIndicatorFavorite = toggleFav(indicatorFavorites, setIndicatorFavorites, writeIndicatorFavorites)

  const setDefaultDrawingPreset = (tool: string, name: string | null) => {
    const next = { ...defaultDrawingPresets() }
    if (name === null) delete next[tool]; else next[tool] = name
    setDefaultDrawingPresets(next); writeDefaultDrawingPresets(next)
  }

  const addIndicatorFromTemplate = (t: StoredIndicatorTemplate, placement: 'main' | 'sub') => {
    const id = nextIndicatorId(t.typeId, [...mainIndicators(), ...Object.keys(subIndicators())])
    const stored: StoredIndicator = { name: t.typeId, calcParams: t.calcParams, plots: t.plots, source: t.source, offset: t.offset, timeframe: t.timeframe }
    if (placement === 'main') {
      if (createIndicator(widget, id, true, { id: CANDLE_PANE }, stored)) setMainIndicators([...mainIndicators(), id])
    } else {
      const paneId = createIndicator(widget, id, true, undefined, stored)
      if (paneId) setSubIndicators({ ...subIndicators(), [id]: paneId })
    }
    persistIndicators(activeIndicatorTicker, historyLabel('history_add_indicator', id))
  }

  const moveIndicatorToPane = (name: string, fromPaneId: string, targetId: string) => {
    const chart = widget
    if (!chart || targetId === fromPaneId || (targetId === CANDLE_PANE && !canDragIndicatorToMain(name))) return
    const onMain = fromPaneId === CANDLE_PANE
    const stored = snapshotIndicator(name, fromPaneId, true)
    chart.removeIndicator(fromPaneId, name)
    if (onMain) setMainIndicators(mainIndicators().filter(i => i !== name))
    else { const next = { ...subIndicators() }; delete next[name]; setSubIndicators(next) }
    const isFresh = targetId === '__new__' || (targetId !== CANDLE_PANE && (chart as any).getPaneById?.(targetId) == null)
    const created = createIndicator(chart, name, true, isFresh ? undefined : { id: targetId }, stored)
    const finalPaneId = isFresh ? (created ?? '') : targetId
    if (!created) {
      const restored = createIndicator(chart, name, true, { id: fromPaneId, height: stored.height }, stored)
      if (onMain) setMainIndicators([...mainIndicators(), name])
      else if (restored) setSubIndicators({ ...subIndicators(), [name]: restored })
      return
    }
    if (finalPaneId === CANDLE_PANE) setMainIndicators([...mainIndicators(), name])
    else {
      setSubIndicators({ ...subIndicators(), [name]: finalPaneId })
      if (targetId === '__new__' && stored.height !== undefined) chart.setPaneOptions({ id: finalPaneId, height: stored.height } as any)
    }
    void refreshHtfIndicators(); void refreshCompares()
    persistIndicators(activeIndicatorTicker, historyLabel('history_move_indicator', name))
  }

  const updateTemplates = (next: StoredIndicatorTemplate[]) => { writeIndicatorTemplates(next); setIndicatorTemplates(next) }
  const saveIndicatorTemplate = (name: string, t: { typeId: string, calcParams?: number[], plots?: Record<string, PlotStyle>, source?: string, offset?: number, timeframe?: string }) =>
    updateTemplates([...readIndicatorTemplates().filter(i => i.name !== name), { id: `tpl_${Date.now().toString(36)}`, name, ...t }])
  const deleteIndicatorTemplate = (id: string) => updateTemplates(readIndicatorTemplates().filter(i => i.id !== id))
  const renameIndicatorTemplate = (id: string, name: string) => updateTemplates(readIndicatorTemplates().map(i => i.id === id ? { ...i, name } : i))

  const storedSettings = read<StoredSettings>(SETTINGS_KEY) ?? {}
  const [timezoneModalVisible, setTimezoneModalVisible] = createSignal(false)
  const [goToDateVisible, setGoToDateVisible] = createSignal(false)
  const [intervalBuilderVisible, setIntervalBuilderVisible] = createSignal(false)
  const initialTimezone = storedSettings.timezone ?? props.timezone
  const [timezone, setTimezone] = createSignal<SelectDataSourceItem>({ key: initialTimezone, text: translateTimezone(initialTimezone, props.locale) })
  const [settingModalVisible, setSettingModalVisible] = createSignal(false)
  const [widgetDefaultStyles, setWidgetDefaultStyles] = createSignal<Styles>()
  const [screenshotUrl, setScreenshotUrl] = createSignal('')
  const [drawingBarVisible, setDrawingBarVisible] = createSignal(storedSettings.drawingBarVisible ?? props.drawingBarVisible)
  const [cursorMode, setCursorMode] = createSignal<CursorMode>(storedSettings.cursorMode === 'arrow' ? 'arrow' : 'crosshair')
  const [storedStyles, setStoredStyles] = createSignal(storedSettings.styles ?? null)

  const storedCandleType = (storedSettings.chartType ?? storedSettings.styles?.['candle.type'] ?? props.styles?.candle?.type ?? CandleType.CandleSolid) as ChartType
  const isLineLocked = (p: Period): boolean => isLineLockedPeriod(p, !!props.allowSecondCandles)
  const initialCandleType = resolveChartTypeForPeriod(props.period, (storedSettings.preSecondChartType as ChartType | undefined) ?? storedCandleType, !!props.allowSecondCandles)
  const [candleType, setCandleType] = createSignal<ChartType>(initialCandleType)
  let rawData: KLineData[] = [], boxSize = 0, preSecondCandleType: Nullable<ChartType> = null
  const [contextMenu, setContextMenu] = createSignal<{ visible: boolean; x: number; y: number; price: string; customItems: import('./types').ChartContextMenuItem[] }>({ visible: false, x: 0, y: 0, price: '', customItems: [] })
  const [loadingVisible, setLoadingVisible] = createSignal(false)
  let followLive = true

  const [barCountdownVisible, setBarCountdownVisible] = createSignal(storedSettings.barCountdown ?? false)
  const toggleBarCountdown = () => { setBarCountdownVisible(v => !v); closeContextMenu() }

  const [performanceMode, setPerformanceMode] = createSignal(storedSettings.performanceMode ?? false)
  const togglePerformanceMode = () => {
    const next = !performanceMode()
    setPerformanceMode(next); setMaxPixelRatio(next ? 1 : undefined); widget?.resize(); closeContextMenu()
  }

  const [dataState, setDataState] = createSignal<'ok' | 'empty' | 'error'>('ok')
  const [retryTick, setRetryTick] = createSignal(0)
  const [keyHint, setKeyHint] = createSignal('')
  const [activeTool, setActiveTool] = createSignal('')
  const [continuousDrawing, setContinuousDrawing] = createSignal(false)

  const closedIndicatorSettings = { visible: false, indicatorName: '', paneId: '', calcParams: [], plots: [] }
  const [indicatorSettingModalParams, setIndicatorSettingModalParams] = createSignal<IndicatorSettingParams & { visible: boolean }>(closedIndicatorSettings)

  let activeIndicatorTicker: Nullable<string> = null
  let indicatorsReady = false, restoringIndicators = false

  const snapshotIndicator = (name: string, paneId: string, withHeight = false): StoredIndicator => {
    const ind = widget?.getIndicatorByPaneId(paneId, name) as Nullable<Indicator>
    return toStoredIndicator({
      name, calcParams: ind?.calcParams, visible: ind?.visible, plots: (ind?.styles as any)?.plots,
      height: withHeight ? widget?.getSize(paneId)?.height : undefined,
      pane: paneId !== CANDLE_PANE ? paneId : undefined,
      source: (ind as any)?.source, offset: (ind as any)?.offset, timeframe: (ind as any)?.timeframe,
      compare: (ind as any)?.extendData?.symbol
    }) ?? { name }
  }

  const indicatorLayout = (withHeights = false): StoredIndicatorLayout => ({
    main: mainIndicators().map(name => snapshotIndicator(name, CANDLE_PANE)),
    sub: (widget?.getPaneOrder() ?? []).flatMap(paneId =>
      [...((widget?.getIndicatorByPaneId(paneId) as Map<string, Indicator>)?.keys() ?? [])]
        .filter(name => subIndicators()[name] === paneId)
        .map(name => snapshotIndicator(name, paneId, withHeights))
    )
  })

  const historyLabel = (key: string, name?: string) => i18n(key, props.locale).replace('{name}', name ? indicatorType(name) : '')

  const persistIndicators = (ticker: Nullable<string> = activeIndicatorTicker, label = '') => {
    if (!indicatorsReady || restoringIndicators || ticker === null) return
    write(indicatorsKey(ticker), indicatorLayout(true))
    if (label && ticker === activeIndicatorTicker) recordHistory(label)
    scheduleProfiles()
  }

  const applyIndicatorLayout = (next: StoredIndicatorLayout) => {
    if (!widget) return
    const panes = storedIndicatorPanes(next.sub)
    next = { main: next.main, sub: panes.flatMap(p => p.indicators) }
    const { remove, add, update } = indicatorLayoutChanges(indicatorLayout(true), next)
    const main = new Set(mainIndicators()), sub = { ...subIndicators() }
    remove.forEach(({ main: onMain, item }) => {
      widget!.removeIndicator(onMain ? CANDLE_PANE : sub[item.name], item.name)
      if (onMain) main.delete(item.name); else delete sub[item.name]
    })
    update.forEach(({ main: onMain, item }) => {
      widget!.overrideIndicator({
        name: item.name, calcParams: item.calcParams, visible: item.visible, styles: { plots: item.plots ?? {} },
        source: item.source ?? 'close', offset: item.offset ?? 0, timeframe: item.timeframe ?? ''
      } as any, onMain ? CANDLE_PANE : sub[item.name])
    })
    add.forEach(({ main: onMain, item }) => {
      if (onMain) { if (createIndicator(widget, item.name, true, { id: CANDLE_PANE }, item)) main.add(item.name) }
      else {
        const pane = panes.find(p => p.id === item.pane)!
        const paneId = createIndicator(widget, item.name, true, { id: pane.id, height: pane.height }, item)
        if (paneId) sub[item.name] = paneId
      }
    })
    const nextMain = next.main.map(i => i.name).filter(id => main.has(id))
    setMainIndicators(nextMain)
    setSubIndicators(Object.fromEntries(next.sub.filter(i => sub[i.name]).map(i => [i.name, sub[i.name]])))
    widget.setIndicatorOrder(CANDLE_PANE, nextMain)
    panes.forEach(p => {
      widget!.setIndicatorOrder(p.id, p.indicators.filter(i => sub[i.name]).map(i => i.name))
      if (p.height !== undefined) widget!.setPaneOptions({ id: p.id, height: p.height })
    })
    widget.setPaneOrder(panes.map(p => p.id).filter(id => widget!.getDom(id) !== null))
    void refreshHtfIndicators(); void refreshCompares()
  }

  const [maximizedPane, setMaximizedPane] = createSignal<string | null>(null)
  const savedPaneHeights = new Map<string, number>()

  const replay = new ReplayController()
  const [replayState, setReplayState] = createSignal<ReplayState>(replay.getState())
  let replayInit = true
  createEffect(() => {
    const st = replayState()
    if (replayInit) { replayInit = false; return }
    props.onReplayChange?.(st)
  })
  let replayTimer: Nullable<ReturnType<typeof setInterval>> = null

  const clearReplayTimer = () => { if (replayTimer !== null) { clearInterval(replayTimer); replayTimer = null } }
  const syncReplayState = () => setReplayState(replay.getState())

  const applyReplaySlice = (slice: KLineData[]) => {
    rawData = slice
    presentData()
    refreshDataDrawings()
    syncReplayState()
  }

  const startReplayAtIndex = (index: number): boolean => {
    if (!widget || rawData.length < 2) return false
    clearReplayTimer()
    const source = replay.isActive() ? replay.stop() : rawData
    const slice = replay.start(source, index)
    if (!slice) return false
    applyReplaySlice(slice)
    return true
  }

  const startReplay = (timestamp?: number): boolean => {
    if (!widget || rawData.length < 2) return false
    clearReplayTimer()
    const source = replay.isActive() ? replay.stop() : rawData
    const slice = typeof timestamp === 'number'
      ? replay.startAtTimestamp(source, timestamp)
      : replay.start(source, Math.max(1, Math.floor(source.length * 0.5)))
    if (!slice) return false
    applyReplaySlice(slice)
    return true
  }

  const enterReplayPicking = () => {
    if (!widget || rawData.length < 2) return
    clearReplayTimer()
    if (replay.isActive()) {
      const full = replay.stop()
      rawData = full
      presentData()
    }
    setReplayState(replay.enterPicking())
  }

  const stepReplayForward = () => {
    if (!widget || !replay.isActive()) return
    const next = replay.stepForward()
    if (!next) { clearReplayTimer(); syncReplayState(); return }
    rawData.push(next)
    const type = untrack(candleType)
    if (!isSynthetic(type)) widget.updateData(next)
    else presentData()
    refreshDataDrawings(true, next.timestamp)
    if (replay.getState().status !== 'playing') clearReplayTimer()
    syncReplayState()
  }

  const stepReplayBackward = () => {
    if (!widget || !replay.isActive()) return
    clearReplayTimer()
    replay.setStatus('paused')
    const slice = replay.stepBackward()
    if (slice) applyReplaySlice(slice)
    else syncReplayState()
  }

  const toggleReplayPlay = () => {
    if (!replay.isActive()) return
    if (replay.getState().status === 'playing') {
      clearReplayTimer()
      setReplayState(replay.setStatus('paused'))
      return
    }
    setReplayState(replay.setStatus('playing'))
    clearReplayTimer()
    replayTimer = setInterval(stepReplayForward, replayIntervalMs(replay.getState().speed))
  }

  const setReplaySpeed = (speed: ReplaySpeed) => {
    const state = replay.setSpeed(speed)
    setReplayState(state)
    if (state.status === 'playing') {
      clearReplayTimer()
      replayTimer = setInterval(stepReplayForward, replayIntervalMs(speed))
    }
  }

  const stopReplay = () => {
    clearReplayTimer()
    if (replay.isActive()) {
      const full = replay.stop()
      if (full.length && widget) {
        rawData = full
        presentData()
        refreshDataDrawings()
      }
    } else {
      replay.stop()
    }
    syncReplayState()
  }

  const restoreMaximizedPane = (): boolean => {
    const cur = maximizedPane()
    if (!cur || !widget) return false
    for (const [id, height] of savedPaneHeights) {
      if (widget.getDom(id) !== null) widget.setPaneOptions({ id, height })
    }
    savedPaneHeights.clear()
    setMaximizedPane(null)
    return true
  }

  const toggleMaximizePane = (paneId: string) => {
    if (!widget || loadingVisible()) return
    if (maximizedPane() === paneId) { restoreMaximizedPane(); return }
    const order = widget.getPaneOrder()
    if (!order.includes(paneId)) return
    if (savedPaneHeights.size === 0) {
      for (const id of order) {
        const h = widget.getSize(id, DomPosition.Main)?.height
        if (typeof h === 'number' && h > 0) savedPaneHeights.set(id, h)
      }
    }
    const totalHeight = widgetRef?.getBoundingClientRect().height ?? 480
    const targetHeight = Math.max(200, Math.round(totalHeight - 48))
    for (const id of order) {
      widget.setPaneOptions({ id, height: id === paneId ? targetHeight : 24 })
    }
    setMaximizedPane(paneId)
  }

  const reorderPane = (paneId: string, direction: -1 | 1) => {
    if (!widget || loadingVisible()) return
    const order = widget.getPaneOrder(), idx = order.indexOf(paneId), target = idx + direction
    if (idx < 0 || target < 0 || target >= order.length) return
    ;[order[idx], order[target]] = [order[target], order[idx]]
    if (widget.setPaneOrder(order)) { setSubIndicators({ ...subIndicators() }); persistIndicators(activeIndicatorTicker, historyLabel('history_reorder_pane')) }
  }

  const restoreIndicators = (ticker: string, legacyTicker: string) => {
    if (!widget) return
    restoringIndicators = true
    eachIndicator((name, paneId) => widget?.removeIndicator(paneId, name))
    const layout = toStoredIndicatorLayout(readMigrated<unknown>(indicatorsKey(ticker), indicatorsKey(legacyTicker))) ??
      toStoredIndicatorLayout({ main: props.mainIndicators, sub: props.subIndicators }) ?? { main: [], sub: [] }
    const nextMain: string[] = [], nextSub: Record<string, string> = {}
    layout.main.forEach(item => { if (createIndicator(widget, item.name, true, { id: CANDLE_PANE }, item)) nextMain.push(item.name) })
    storedIndicatorPanes(layout.sub).forEach(pane => pane.indicators.forEach(item => {
      const paneId = createIndicator(widget, item.name, true, { id: pane.id, height: pane.height }, item)
      if (paneId) nextSub[item.name] = paneId
    }))
    setMainIndicators(nextMain); setSubIndicators(nextSub)
    restoringIndicators = false
  }

  const [drawingManagerVisible, setDrawingManagerVisible] = createSignal(false)
  const [drawingEditor, setDrawingEditor] = createSignal<DrawingItem | null>(null)
  const [drawingItems, setDrawingItems] = createSignal<DrawingItem[]>([])
  const [selectedDrawingIds, setSelectedDrawingIds] = createSignal<string[]>([])
  const [clipboardAvailable, setClipboardAvailable] = createSignal(false)
  let releaseClipboard: (() => void) | undefined
  let syncingObjectSelection = false
  const [historyState, setHistoryState] = createSignal({ canUndo: false, canRedo: false, undoLabel: '', redoLabel: '' })
  const drawingHistory = new DrawingHistory<ChartSnapshot>()
  drawingHistory.reset({ drawings: [], indicators: { main: [], sub: [] }, chartType: initialCandleType, settings: { styles: storedStyles(), timezone: timezone().key } })
  let drawingTransaction = false
  const [textEditor, setTextEditor] = createSignal<Nullable<{ id: string, text: string, isNew: boolean }>>(null)

  const modalVisible = () =>
    indicatorModalVisible() || timezoneModalVisible() || goToDateVisible() || intervalBuilderVisible() || settingModalVisible() ||
    screenshotUrl().length > 0 || indicatorSettingModalParams().visible || textEditor() !== null || drawingEditor() !== null ||
    symbolSearchVisible() || workspaceModalVisible()

  const applyCursorMode = (mode: CursorMode) => {
    const paneIds = [CANDLE_PANE, ...Object.values(subIndicators())]
    if (!widget) return
    const show = mode === 'crosshair'
    if (widget.getStyles().crosshair.show !== show) widget.setStyles({ crosshair: { show } })
    const cursor = mode === 'arrow' ? 'default' : 'crosshair'
    ;[widget.getDom(), ...paneIds.map(id => widget!.getDom(id, DomPosition.Main))].forEach(dom => { if (dom) dom.style.cursor = cursor })
  }

  const applyCandleType = (type: ChartType) => {
    const nativeType = nativeCandleType(type)
    if (widget && widget.getStyles().candle.type !== nativeType) widget.setStyles({ candle: { type: nativeType } })
  }

  let hasStudySourceDeps = false

  const refreshStudySources = async () => {
    const chart = widget
    if (!chart || disposed) return
    const dataList = chart.getDataList()
    if (!dataList.length) return
    const entries: Array<{ id: string; paneId: string; ind: any; parsed: ReturnType<typeof parseStudySource>; dependsOn?: string }> = []
    const byId = new Map<string, any>()
    let anyStudy = false
    eachIndicator((id, paneId) => {
      const ind = chart.getIndicatorByPaneId(paneId, id) as any
      if (!ind) return
      byId.set(id, ind)
      const parsed = isStudySource(ind.source) ? parseStudySource(ind.source) : null
      if (parsed) anyStudy = true
      entries.push({ id, paneId, ind, parsed, dependsOn: parsed?.indicatorId })
    })
    hasStudySourceDeps = anyStudy

    const ordered = topologicalStudyOrder(entries)
    let dirty = false
    for (const item of ordered) {
      if (disposed || chart !== widget) return
      if (!item.parsed) {
        if (item.ind._studySourceApplied && !item.ind.timeframe) {
          item.ind.timeframeData = undefined
          item.ind._studySourceApplied = false
          await chart.calcInstance(item.id, item.paneId)
          dirty = true
        }
        continue
      }
      const src = byId.get(item.parsed.indicatorId)
      if (!src || item.parsed.indicatorId === item.id) {
        item.ind.timeframeData = undefined
        item.ind._studySourceApplied = false
        item.ind.source = 'close'
        await chart.calcInstance(item.id, item.paneId)
        dirty = true
        continue
      }
      if (!Array.isArray(src.result) || !src.result.length) continue
      item.ind.timeframeData = buildStudySourceBars(dataList, src.result as Array<Record<string, unknown>>, item.parsed.plotKey)
      item.ind._studySourceApplied = true
      await chart.calcInstance(item.id, item.paneId)
      dirty = true
    }
    if (dirty && !disposed && chart === widget) {
      ;(chart as any).adjustPaneViewport?.(false, true, true, true)
    }
  }

  const availableStudySourcesFor = (excludeId: string) => {
    const chart = widget
    if (!chart) return []
    const items: Array<{ id: string; figures: Array<{ key: string; title?: string }> }> = []
    const edges: Array<{ id: string; dependsOn?: string }> = []
    eachIndicator((id, paneId) => {
      const ind = chart.getIndicatorByPaneId(paneId, id) as any
      if (!ind) return
      const parsed = isStudySource(ind.source) ? parseStudySource(ind.source) : null
      edges.push({ id, dependsOn: parsed?.indicatorId })
      if (Array.isArray(ind.figures)) {
        items.push({ id, figures: ind.figures.map((f: any) => ({ key: f.key, title: f.title })) })
      }
    })
    return listAvailableStudySources(items, collectDownstreamIds(edges, excludeId))
  }

  const presentData = () => {
    const type = untrack(candleType)
    if (type === 'renko') boxSize = renkoBoxSize(rawData)
    widget?.applyNewData(transformBars(type, rawData, boxSize), !isBrickType(type) && rawData.length > 0)
    if (untrack(quickTradeOpt)) setLastMarketPrice(rawData[rawData.length - 1]?.close)
    syncSessionsOverlay()
    void refreshStudySources()
  }

  const syncBricks = (next: KLineData[]) => {
    if (!widget) return
    const list = widget.getDataList(), start = divergenceIndex(list, next)
    if (start === null) return
    if (widget.updateDataBatch) widget.updateDataBatch(next.slice(start), start)
    else { list.splice(start); next.slice(start).forEach(item => widget!.updateData(item)) }
  }

  let realtimeUpdateTimer: Nullable<ReturnType<typeof setTimeout>> = null
  let realtimeUpdateDirty = false, realtimeScrollPending = false, realtimeLastTimestamp: number | undefined
  let flowBaseGap: number | null = null

  const flushRealtimeUpdate = () => {
    realtimeUpdateTimer = null
    if (!realtimeUpdateDirty || !widget) return
    realtimeUpdateDirty = false
    const type = untrack(candleType), last = rawData[rawData.length - 1]
    const updatedTs = realtimeLastTimestamp ?? last?.timestamp
    realtimeLastTimestamp = undefined
    if (!isSynthetic(type)) { if (last) widget.updateData(last) }
    else if (type === 'heikin_ashi') {
      if (last) {
        const list = widget.getDataList(), tail = list[list.length - 1]
        widget.updateData(heikinAshiBar(last, tail?.timestamp === last.timestamp ? list[list.length - 2] : tail))
      }
    } else syncBricks(transformBars(type, rawData, boxSize))
    if (realtimeScrollPending) { realtimeScrollPending = false; if (followLive) widget.scrollToRealTime() }
    refreshDataDrawings(true, updatedTs)
    if (untrack(quickTradeOpt) && last) setLastMarketPrice(last.close)
    if (hasStudySourceDeps) void refreshStudySources()
  }

  const scheduleRealtimeUpdate = () => {
    realtimeUpdateDirty = true
    if (realtimeUpdateTimer === null) realtimeUpdateTimer = setTimeout(flushRealtimeUpdate, REALTIME_UPDATE_INTERVAL)
  }

  const resetRealtimeQueue = () => {
    realtimeUpdateDirty = false; realtimeScrollPending = false; realtimeLastTimestamp = undefined; flowBaseGap = null
    if (realtimeUpdateTimer !== null) { clearTimeout(realtimeUpdateTimer); realtimeUpdateTimer = null }
  }

  const flowLoop = new FlowLoopController({
    isActive: () => !!widget && !loadingVisible() && dataState() === 'ok' && isLineLocked(untrack(period)) && followLive && !document.hidden,
    onActiveChange: active => { widget?.setStyles({ flowLine: active }) },
    onFrame: () => {
      if (!widget) return
      const timeScale = (widget as unknown as { getChartStore: () => { getTimeScaleStore: () => { getOffsetRightDistance: () => number } } }).getChartStore().getTimeScaleStore()
      const barSpace = widget.getBarSpace(), frac = (Date.now() % 1000) / 1000
      if (flowBaseGap === null) {
        const mainSize = widget.getSize?.(CANDLE_PANE, DomPosition.Main)
        flowBaseGap = mainSize?.width ? Math.max(48, Math.min(120, mainSize.width * 0.09)) : timeScale.getOffsetRightDistance()
        return
      }
      const carryBars = buildCarryForwardBars(rawData[rawData.length - 1], Math.floor(Date.now() / 1000) * 1000, 90)
      if (carryBars.length > 0) {
        for (const c of carryBars) rawData.push(c)
        if (widget.updateDataBatch) widget.updateDataBatch(carryBars)
        else for (const c of carryBars) widget.updateData(c)
        scheduleCompareRefresh()
      }
      widget.setOffsetRightDistance(flowBaseGap + barSpace * frac)
    }
  })

  const applyRealtimeBar = (data: KLineData) => {
    if (replay.isActive()) {
      replay.appendLiveBar(data)
      syncReplayState()
      return
    }
    recovering?.live.add(data.timestamp)
    if (dataState() !== 'ok') setDataState('ok')
    const last = rawData[rawData.length - 1]
    const isNewBar = last === undefined || data.timestamp > last.timestamp
    if (last && data.timestamp < last.timestamp) return
    if (last && data.timestamp === last.timestamp) rawData[rawData.length - 1] = data
    else rawData.push(data)
    realtimeLastTimestamp = data.timestamp
    scheduleRealtimeUpdate()
    if (isNewBar && !isSynthetic(untrack(candleType)) && !isLineLocked(untrack(period))) realtimeScrollPending = true
    props.onBarUpdate?.({ bar: { ...data }, symbol: untrack(symbol), period: untrack(period) })
  }

  const applyLastPriceLineForPeriod = (p: Period) => {
    const show = !isLineLocked(p)
    if (widget && widget.getStyles().candle.priceMark.last.line.show !== show) widget.setStyles({ candle: { priceMark: { last: { line: { show } } } } })
  }

  const reapplyChartModes = () => untrack(() => {
    applyCursorMode(cursorMode()); applyCandleType(candleType()); applyLastPriceLineForPeriod(untrack(period))
  })

  const closeIndicatorSettings = () => setIndicatorSettingModalParams(closedIndicatorSettings)

  const overrideIndicatorAndPersist = (override: { name: string, visible?: boolean, calcParams?: number[], styles?: any, source?: string, offset?: number, timeframe?: string }, paneId: string, label: string) => {
    const ticker = activeIndicatorTicker
    widget?.overrideIndicator(override as any, paneId, () => { if (ticker === activeIndicatorTicker) persistIndicators(ticker, label) })
  }

  const closeModals = (): boolean => {
    if (!modalVisible()) return false
    cancelTextEditor(); setDrawingEditor(null); setIndicatorModalVisible(false); setTimezoneModalVisible(false)
    setGoToDateVisible(false); setIntervalBuilderVisible(false); setSettingModalVisible(false); setScreenshotUrl('')
    setSymbolSearchVisible(false); closeIndicatorSettings()
    return true
  }

  const addIndicatorApi = (name: string, options?: AddIndicatorOptions): string | null => {
    if (!widget) return null
    const type = name.trim().toUpperCase()
    if (!type) return null
    const placement = options?.pane ?? (canDragIndicatorToMain(type) ? 'main' : 'sub')
    const id = nextIndicatorId(type, [...untrack(mainIndicators), ...Object.keys(untrack(subIndicators))])
    const stored: StoredIndicator = {
      name: type,
      ...(options?.calcParams ? { calcParams: options.calcParams } : {}),
      ...(options?.plots ? { plots: options.plots } : {}),
      ...(options?.source ? { source: options.source } : {}),
      ...(options?.offset !== undefined ? { offset: options.offset } : {}),
      ...(options?.timeframe ? { timeframe: options.timeframe } : {})
    }
    if (placement === 'main') {
      if (!createIndicator(widget, id, true, { id: CANDLE_PANE }, stored)) return null
      setMainIndicators([...untrack(mainIndicators), id])
    } else {
      const paneId = createIndicator(widget, id, true, undefined, stored)
      if (!paneId) return null
      setSubIndicators({ ...untrack(subIndicators), [id]: paneId })
    }
    persistIndicators(activeIndicatorTicker, historyLabel('history_add_indicator', id))
    if (isStudySource(options?.source) || hasStudySourceDeps) void refreshStudySources()
    props.onIndicatorChange?.({ indicators: getIndicatorsApi() })
    return id
  }

  const removeIndicatorApi = (idOrName: string): boolean => {
    if (!widget) return false
    const needle = idOrName.trim()
    if (!needle) return false
    const mains = untrack(mainIndicators)
    const subs = untrack(subIndicators)
    const mainMatch = mains.find(id => id === needle || indicatorType(id) === needle.toUpperCase())
    if (mainMatch) {
      widget.removeIndicator(CANDLE_PANE, mainMatch)
      setMainIndicators(mains.filter(id => id !== mainMatch))
      persistIndicators(activeIndicatorTicker, historyLabel('history_remove_indicator', mainMatch))
      if (hasStudySourceDeps) void refreshStudySources()
      props.onIndicatorChange?.({ indicators: getIndicatorsApi() })
      return true
    }
    const subMatch = Object.keys(subs).find(id => id === needle || indicatorType(id) === needle.toUpperCase())
    if (subMatch) {
      widget.removeIndicator(subs[subMatch], subMatch)
      const next = { ...subs }
      delete next[subMatch]
      setSubIndicators(next)
      persistIndicators(activeIndicatorTicker, historyLabel('history_remove_indicator', subMatch))
      if (hasStudySourceDeps) void refreshStudySources()
      props.onIndicatorChange?.({ indicators: getIndicatorsApi() })
      return true
    }
    return false
  }

  const getIndicatorsApi = (): ChartIndicatorInfo[] => {
    const out: ChartIndicatorInfo[] = []
    for (const id of untrack(mainIndicators)) {
      const ind = widget?.getIndicatorByPaneId(CANDLE_PANE, id) as Indicator | null | undefined
      out.push({ id, name: indicatorType(id), pane: 'main', paneId: CANDLE_PANE, calcParams: ind && Array.isArray(ind.calcParams) ? [...ind.calcParams] : [] })
    }
    for (const [id, paneId] of Object.entries(untrack(subIndicators))) {
      const ind = widget?.getIndicatorByPaneId(paneId, id) as Indicator | null | undefined
      out.push({ id, name: indicatorType(id), pane: 'sub', paneId, calcParams: ind && Array.isArray(ind.calcParams) ? [...ind.calcParams] : [] })
    }
    return out
  }

  const captureScreenshotApi = (options?: ScreenshotOptions): string | null => {
    if (!widget) return null
    const resolved = resolveTheme(untrack(theme))
    const bg = options?.backgroundColor ?? resolved.colors.background ?? (resolved.base === 'dark' ? '#151517' : '#ffffff')
    return widget.getConvertPictureUrl(options?.includeOverlay ?? true, options?.type ?? 'png', bg)
  }

  const [sessionsConfig, setSessionsConfig] = createSignal<ChartSessionsConfig | undefined>(props.sessions)
  let sessionLayerCreated = false
  const syncSessionsOverlay = () => {
    if (!widget) return
    const cfg = untrack(sessionsConfig)
    const pMs = periodDurationMs(untrack(period))
    const intraday = pMs <= 0 || pMs < 86_400_000
    const computed = intraday ? computeSessionOverlay(widget.getDataList(), cfg) : null
    if (!computed) {
      if (sessionLayerCreated) {
        widget.removeOverlay({ groupId: SESSION_GROUP_ID })
        sessionLayerCreated = false
      }
      return
    }
    if (sessionLayerCreated) {
      widget.overrideOverlay({ id: 'hc_session_layer', extendData: computed })
      return
    }
    widget.createOverlay({
      name: 'sessionLayer',
      id: 'hc_session_layer',
      groupId: SESSION_GROUP_ID,
      lock: true,
      points: [{ dataIndex: 0, value: 0 }],
      extendData: computed
    }, CANDLE_PANE)
    sessionLayerCreated = true
  }
  createEffect(() => {
    sessionsConfig()
    syncSessionsOverlay()
  })

  const [quickTradeOpt, setQuickTradeOpt] = createSignal<import('./types').QuickTradeOptions | null>(props.quickTrade ?? null)
  const [quickTradeQty, setQuickTradeQty] = createSignal(String(props.quickTrade?.defaultQuantity ?? 1))
  const [quickTradeBid, setQuickTradeBid] = createSignal<number | undefined>(
    typeof props.quickTrade?.bid === 'number' && Number.isFinite(props.quickTrade.bid) ? props.quickTrade.bid : undefined
  )
  const [quickTradeAsk, setQuickTradeAsk] = createSignal<number | undefined>(
    typeof props.quickTrade?.ask === 'number' && Number.isFinite(props.quickTrade.ask) ? props.quickTrade.ask : undefined
  )
  const [lastMarketPrice, setLastMarketPrice] = createSignal<number | undefined>(undefined)
  const [leftAxisWidth, setLeftAxisWidth] = createSignal(0)

  let prevQuickTradeSymKey = symbolKey(props.symbol)
  createEffect(() => {
    const key = symbolKey(symbol())
    if (key !== prevQuickTradeSymKey) {
      prevQuickTradeSymKey = key
      setQuickTradeBid(undefined)
      setQuickTradeAsk(undefined)
      setLastMarketPrice(undefined)
    }
  })

  const submitQuickTrade = (side: 'buy' | 'sell') => {
    const opt = untrack(quickTradeOpt)
    if (!opt) return
    const qty = Number(untrack(quickTradeQty))
    const fallback = untrack(lastMarketPrice)
    const price = side === 'sell' ? (untrack(quickTradeBid) ?? fallback) : (untrack(quickTradeAsk) ?? fallback)
    if (!Number.isFinite(qty) || qty <= 0 || price === undefined || !Number.isFinite(price)) return
    try {
      opt.onOrder({ side, price, quantity: qty, symbol: untrack(symbol) })
    } catch (err) {
      console.error('quickTrade onOrder callback failed', err)
    }
  }

  const [watermarkOpt, setWatermarkOpt] = createSignal<import('./types').ChartWatermarkOptions | undefined>(props.watermark)
  const resolvedWatermark = createMemo(() => {
    const opt = watermarkOpt()
    if (!opt) return null
    if (typeof opt === 'string') return { text: opt, subtext: '', color: 'var(--klinecharts-pro-text-color)', fontSize: 42, opacity: 0.08 }
    if (opt !== true && opt.text !== undefined && opt.subtext !== undefined) {
      return {
        text: opt.text,
        subtext: opt.subtext,
        color: opt.color ?? 'var(--klinecharts-pro-text-color)',
        fontSize: opt.fontSize ?? 42,
        opacity: opt.opacity ?? 0.08
      }
    }
    const s = symbol(), p = period()
    const defaultTitle = `${s.shortName ?? s.ticker} · ${p.text}`
    const defaultSub = s.exchange ?? ''
    if (opt === true) return { text: defaultTitle, subtext: defaultSub, color: 'var(--klinecharts-pro-text-color)', fontSize: 42, opacity: 0.08 }
    return {
      text: opt.text ?? defaultTitle,
      subtext: opt.subtext ?? defaultSub,
      color: opt.color ?? 'var(--klinecharts-pro-text-color)',
      fontSize: opt.fontSize ?? 42,
      opacity: opt.opacity ?? 0.08
    }
  })

  const [customHeaderButtons, setCustomHeaderButtons] = createSignal<import('./types').ChartHeaderButton[]>(props.headerButtons ?? [])
  const addHeaderButtonApi = (button: import('./types').ChartHeaderButton): (() => void) => {
    setCustomHeaderButtons(prev => [...prev.filter(b => b.id !== button.id), button])
    return () => removeHeaderButtonApi(button.id)
  }
  const removeHeaderButtonApi = (id: string): void => {
    setCustomHeaderButtons(prev => prev.filter(b => b.id !== id))
  }

  props.ref({
    setSelection, setTheme: (next: string | ThemeDefinition) => setTheme(next), getTheme: () => resolveTheme(theme()).name, setStyles, getStyles: () => widget!.getStyles(),
    setLocale, getLocale: () => locale(),
    setTimezone: tz => setTimezone({ key: tz, text: translateTimezone(props.timezone, locale()) }),
    getTimezone: () => timezone().key, setSymbol: applySymbol, getSymbol: () => symbol(), resolvedSymbol: () => symbol(),
    setPeriod: p => changePeriod(typeof p === 'string' ? (parsePeriodText(p) ?? untrack(period)) : p), getPeriod: () => period(), getChart: () => widget,
    getDrawings: () => snapshotDrawings().map(({ id, ...drawing }) => drawing),
    setDrawings: drawings => { if (widget) replaceDrawings(drawings) },
    addIndicator: addIndicatorApi,
    removeIndicator: removeIndicatorApi,
    getIndicators: getIndicatorsApi,
    setChartType: type => changeCandleType(type),
    getChartType: () => untrack(candleType),
    scrollToTimestamp: ts => goToTimestamp(ts),
    captureScreenshot: captureScreenshotApi,
    addHeaderButton: addHeaderButtonApi,
    removeHeaderButton: removeHeaderButtonApi,
    setWatermark: next => setWatermarkOpt(next),
    setSessions: next => setSessionsConfig(next),
    setPriceAxisPosition: pos => {
      setStyles(prev => ({ ...prev, yAxis: { ...(prev?.yAxis ?? {}), position: pos as any } }))
      setStoredStyles(prev => ({ ...(prev ?? {}), 'yAxis.position': pos }))
      requestAnimationFrame(syncChartActionsWidth)
    },
    getPriceAxisPosition: () => ((widget?.getStyles()?.yAxis?.position ?? 'right') === 'left' ? 'left' : 'right'),
    setQuickTrade: next => {
      setQuickTradeOpt(next ?? null)
      if (next?.defaultQuantity !== undefined) setQuickTradeQty(String(next.defaultQuantity))
      if (next) {
        setQuickTradeBid(typeof next.bid === 'number' && Number.isFinite(next.bid) ? next.bid : undefined)
        setQuickTradeAsk(typeof next.ask === 'number' && Number.isFinite(next.ask) ? next.ask : undefined)
        setLastMarketPrice(rawData.length ? rawData[rawData.length - 1]?.close : undefined)
      } else {
        setQuickTradeBid(undefined)
        setQuickTradeAsk(undefined)
      }
    },
    updateQuickTradeQuote: q => {
      if (!untrack(quickTradeOpt)) return
      if ('bid' in q) {
        const nextBid = typeof q.bid === 'number' && Number.isFinite(q.bid) ? q.bid : undefined
        if (nextBid !== untrack(quickTradeBid)) setQuickTradeBid(nextBid)
      }
      if ('ask' in q) {
        const nextAsk = typeof q.ask === 'number' && Number.isFinite(q.ask) ? q.ask : undefined
        if (nextAsk !== untrack(quickTradeAsk)) setQuickTradeAsk(nextAsk)
      }
    },
    startReplay, stopReplay, getReplayState: () => replay.getState(),
    setFeatures: patch => {
      setFeaturesState(prev => {
        const next = { ...prev, ...patch }
        if (patch.drawingBar === false) setDrawingBarVisible(false)
        else if (patch.drawingBar === true) setDrawingBarVisible(true)
        return next
      })
    },
    getFeatures: () => ({ ...untrack(featuresState) }),
    applyDirectData: bars => {
      rawData = [...bars].sort((a, b) => a.timestamp - b.timestamp)
      setDataState(rawData.length ? 'ok' : 'empty')
      setLoadingVisible(false)
      presentData()
      props.onHistoryLoaded?.({ count: rawData.length, symbol: untrack(symbol), period: untrack(period) })
    },
    pushDirectBar: bar => {
      applyRealtimeBar(bar)
    },
    getWorkspace: () => captureWorkspace(), applyWorkspace: state => applyWorkspace(state)
  })

  const syncChartActionsWidth = () => {
    const yAxisDom = widget?.getDom(CANDLE_PANE, DomPosition.YAxis)
    const width = yAxisDom?.clientWidth ?? 0
    if (!chartActionsRef || width <= 0) return
    chartActionsRef.style.width = `${width}px`
    const isLeft = (widget?.getStyles()?.yAxis?.position ?? 'right') === 'left'
    setLeftAxisWidth(isLeft ? width : 0)
    if (isLeft) {
      chartActionsRef.style.right = 'auto'
      chartActionsRef.style.left = `${drawingBarVisible() ? 52 : 0}px`
    } else {
      chartActionsRef.style.left = 'auto'
      chartActionsRef.style.right = '0px'
    }
  }
  const handleResize = () => { widget?.resize(); syncChartActionsWidth() }
  let resizeObserver: Nullable<ResizeObserver> = null

  let menuOpenedAt = 0, longPressTimer = 0, longPressOrigin: Nullable<{ x: number, y: number }> = null
  const closeContextMenu = () => {
    if (contextMenu().visible && Date.now() - menuOpenedAt > 300) setContextMenu({ visible: false, x: 0, y: 0, price: '', customItems: [] })
  }
  const cancelLongPress = () => { if (longPressTimer) { window.clearTimeout(longPressTimer); longPressTimer = 0 } longPressOrigin = null }
  const handlePointerDown = (e: PointerEvent) => {
    if (replayState().status === 'picking' && widget && widgetRef) {
      const rect = widgetRef.getBoundingClientRect()
      const pt = firstOf(widget.convertFromPixel([{ x: e.clientX - rect.left, y: e.clientY - rect.top }], { paneId: CANDLE_PANE }))
      if (pt && typeof pt.dataIndex === 'number') {
        e.preventDefault()
        startReplayAtIndex(Math.max(1, Math.round(pt.dataIndex)))
        return
      }
    }
    cancelLongPress()
    if (e.pointerType === 'mouse') return
    const { clientX: x, clientY: y } = e
    longPressOrigin = { x, y }
    longPressTimer = window.setTimeout(() => { longPressTimer = 0; longPressOrigin = null; openContextMenu(x, y) }, 500)
  }
  const handlePointerMove = (e: PointerEvent) => {
    if (longPressOrigin && (Math.abs(e.clientX - longPressOrigin.x) > 10 || Math.abs(e.clientY - longPressOrigin.y) > 10)) cancelLongPress()
  }
  const openContextMenu = (clientX: number, clientY: number) => {
    if (featuresState().contextMenu === false) return
    if (!widget || !widgetRef) return
    const rect = widgetRef.getBoundingClientRect()
    const point = firstOf(widget.convertFromPixel([{ x: clientX - rect.left, y: clientY - rect.top }], { paneId: CANDLE_PANE, absolute: true }))
    const value = point?.value
    const formattedPrice = (() => {
      if (typeof value !== 'number' || !isFinite(value)) return ''
      if (props.formatters?.formatPrice) {
        try { return props.formatters.formatPrice(value) } catch (err) { console.error('formatPrice callback failed', err) }
      }
      return utils.formatPrecision(value, candlePricePrecision)
    })()
    const menuCtx: import('./types').ChartContextMenuContext = {
      price: typeof value === 'number' && isFinite(value) ? value : undefined,
      formattedPrice,
      timestamp: typeof point?.timestamp === 'number' ? point.timestamp : undefined,
      symbol: untrack(symbol),
      period: untrack(period)
    }
    const customItems: import('./types').ChartContextMenuItem[] = []
    if (props.onContextMenu) {
      try {
        const res = props.onContextMenu(menuCtx)
        if (Array.isArray(res)) customItems.push(...res)
      } catch (err) {
        console.error('onContextMenu callback failed', err)
      }
    }
    for (const provider of props.getContextMenuProviders?.() ?? []) {
      try {
        const res = provider(menuCtx)
        if (Array.isArray(res)) customItems.push(...res)
      } catch (err) {
        console.error('Context menu provider failed', err)
      }
    }
    menuOpenedAt = Date.now()
    const estH = 220 + customItems.length * 36
    const clampedX = Math.max(8, Math.min(clientX, window.innerWidth - 220))
    const clampedY = Math.max(8, Math.min(clientY, window.innerHeight - Math.min(estH, window.innerHeight - 16)))
    setContextMenu({ visible: true, x: clampedX, y: clampedY, price: formattedPrice, customItems })
    requestAnimationFrame(() => {
      if (!contextMenuRef) return
      const w = contextMenuRef.offsetWidth, h = contextMenuRef.offsetHeight
      const nx = Math.max(8, Math.min(clientX, window.innerWidth - w - 8))
      const ny = Math.max(8, Math.min(clientY, window.innerHeight - h - 8))
      if (nx !== clampedX || ny !== clampedY) {
        setContextMenu(cur => cur.visible ? { ...cur, x: nx, y: ny } : cur)
      }
    })
  }
  const handleWidgetContextMenu = (e: MouseEvent) => { e.preventDefault(); openContextMenu(e.clientX, e.clientY) }

  let selectedOverlayId: Nullable<string> = null, pendingOverlayId: Nullable<string> = null
  const drawingIds = new Set<string>(), drawingObjectGroups = new Map<string, string>(), dataDrawingIds = new Set<string>()
  let restoredTicker: Nullable<string> = null, restoring = false, lastDrawing: Nullable<OverlayCreate> = null

  const refreshDataDrawing = (overlay: Nullable<Overlay>, updatedTimestamp?: number) => {
    if (!widget || !overlay || !DATA_DRAWING_TOOLS.has(overlay.name)) return
    let extendData: ReturnType<typeof buildDerivedDrawingData>
    if (overlay.name === 'fixedRangeVolumeProfile') {
      const times = overlay.points.map(pt => pt.timestamp ?? rawData[Math.round(pt.dataIndex ?? 0)]?.timestamp).filter((t): t is number => typeof t === 'number')
      if (!times.length) return
      const minTime = Math.min(...times), maxTime = Math.max(...times)
      if (updatedTimestamp !== undefined && updatedTimestamp > maxTime) return
      const parents = sliceByTimestampRange(rawData, minTime, maxTime, true)
      const detailedTimes = new Set(currentProfileSource?.detailedTimestamps ?? [])
      let detailed = 0
      for (const bar of parents) if (detailedTimes.has(bar.timestamp)) detailed++
      const sourceLabel = `${detailed ? `${detailed < parents.length ? 'Mixed' : 'Finer candles'} ${currentProfileSource?.period?.text ?? ''}` : 'Chart candles'} · OHLCV estimate`
      extendData = isBrickType(untrack(candleType)) ? {} : { ...volumeProfileData(rawData, overlay.points, 24, 0.7, currentProfileSource?.bars), sourceLabel }
    } else extendData = buildDerivedDrawingData(overlay.name, widget.getDataList(), overlay.points)
    if (extendData) widget.overrideOverlay({ id: overlay.id, extendData })
  }

  const refreshDataDrawings = (refreshProfiles = true, updatedTimestamp?: number) => {
    if (refreshProfiles) scheduleProfiles()
    dataDrawingIds.forEach(id => {
      const overlay = widget?.getOverlayById(id)
      if (overlay) refreshDataDrawing(overlay, updatedTimestamp); else dataDrawingIds.delete(id)
    })
  }

  const snapshotDrawings = (): DrawingItem[] => {
    const out: DrawingItem[] = []
    ;(widget?.getOverlayOrder(CANDLE_PANE, DRAWING_GROUP_ID) ?? []).forEach(id => {
      if (!drawingIds.has(id)) return
      const overlay = widget?.getOverlayById(id)
      if (!overlay || overlay.currentStep !== -1 || (textEditor()?.isNew && textEditor()?.id === id)) return
      const stored = toStoredDrawing({ ...overlay, objectGroup: drawingObjectGroups.get(id) }, DRAWING_GROUP_ID)
      if (stored) out.push({ ...stored, id })
    })
    return deepClone(out)
  }

  const updateHistoryState = () => setHistoryState({
    canUndo: drawingHistory.canUndo, canRedo: drawingHistory.canRedo,
    undoLabel: drawingHistory.undoLabel, redoLabel: drawingHistory.redoLabel
  })
  const snapshotChart = (drawings = snapshotDrawings()): ChartSnapshot => ({
    drawings, indicators: indicatorLayout(true), chartType: untrack(candleType),
    settings: { styles: storedStyles(), timezone: timezone().key }
  })
  const recordHistory = (label: string, drawings?: DrawingItem[]) => { drawingHistory.record(snapshotChart(drawings), label); updateHistoryState() }

  const persistDrawings = (label = historyLabel('history_drawing')) => {
    if (restoring || drawingTransaction || !widget) return
    const out = snapshotDrawings()
    const stored = out.map(({ id, ...drawing }) => drawing)
    write(drawingsKey(restoredTicker ?? symbolKey(symbol())), stored)
    recordHistory(label, out); setDrawingItems(out)
    props.onDrawingsChange?.(stored)
  }

  const mutateDrawings = (action: () => void, label = historyLabel('history_drawings')) => {
    if (loadingVisible()) return
    drawingTransaction = true
    try { action() } finally { drawingTransaction = false }
    persistDrawings(label)
  }

  const removeDrawing = (id: string) => mutateDrawings(() => { widget?.removeOverlay(id) }, historyLabel('history_remove_drawing'))
  const toggleDrawing = (id: string, field: 'visible' | 'lock') => mutateDrawings(() => {
    const o = widget?.getOverlayById(id)
    if (o?.groupId === DRAWING_GROUP_ID) widget?.overrideOverlay({ id, [field]: !o[field] })
  }, historyLabel('history_edit_drawing'))

  const selectedOwnedDrawings = () => snapshotDrawings().filter(i => selectedDrawingIds().includes(i.id))
  const selectObjects = (ids: string[]) => {
    const valid = snapshotDrawings().filter(i => ids.includes(i.id)).map(i => i.id)
    setSelectedDrawingIds(valid); selectedOverlayId = valid[valid.length - 1] ?? null
    syncingObjectSelection = true
    try { widget?.selectOverlay(selectedOverlayId); widget?.setOverlaySelection(valid, DRAWING_GROUP_ID) } finally { syncingObjectSelection = false }
  }
  const selectObject = (id: string, additive: boolean) =>
    selectObjects(additive ? (selectedDrawingIds().includes(id) ? selectedDrawingIds().filter(i => i !== id) : [...selectedDrawingIds(), id]) : [id])
  const assignObjectGroup = (name: string | undefined) => mutateDrawings(() => {
    selectedOwnedDrawings().forEach(i => { if (name?.trim()) drawingObjectGroups.set(i.id, name.trim().slice(0, 80)); else drawingObjectGroups.delete(i.id) })
  }, historyLabel('history_group_drawings'))
  const bulkObjects = (action: 'delete' | 'duplicate' | 'show' | 'hide' | 'lock' | 'unlock') => {
    const selected = selectedOwnedDrawings()
    if (!selected.length) return
    mutateDrawings(() => {
      const duplicates: string[] = []
      selected.forEach(item => {
        if (action === 'delete') widget?.removeOverlay(item.id)
        else if (action === 'duplicate') {
          const { id, ...copy } = item
          const created = createDrawing({ ...copy, visible: true, lock: false } as OverlayCreate)
          if (created) duplicates.push(created)
        } else widget?.overrideOverlay({ id: item.id, ...(action === 'lock' || action === 'unlock' ? { lock: action === 'lock' } : { visible: action === 'show' }) })
      })
      if (action === 'delete') selectObjects([])
      if (action === 'duplicate') { pendingOverlayId = null; setActiveTool(''); selectObjects(duplicates) }
    }, historyLabel(`history_objects_${action}`))
  }
  const reorderObjects = (direction: -1 | 1) => mutateDrawings(() => {
    const next = reorderDrawings(snapshotDrawings(), new Set(selectedDrawingIds()), direction)
    widget?.setOverlayOrder(CANDLE_PANE, DRAWING_GROUP_ID, next.map(i => i.id))
  }, historyLabel('history_order_drawings'))
  const copyObjects = () => {
    const items = selectedOwnedDrawings()
    if (!items.length || !widget) return false
    const data = widget.getDataList()
    drawingClipboard.copy(items.map(({ id, ...item }) => ({
      ...item, points: item.points.map(pt => {
        if (pt.timestamp !== undefined || pt.dataIndex === undefined) return pt
        const timestamp = chartTimeAtIndex(data, pt.dataIndex, untrack(period))
        return timestamp !== undefined ? { timestamp, ...(pt.value !== undefined ? { value: pt.value } : {}) } : pt
      })
    })))
    return true
  }
  const pasteObjects = () => {
    if (!widget || loadingVisible() || !clipboardAvailable() || !rawData.length) return false
    const data = widget.getDataList(), range = widget.getVisibleRange()
    const anchor = data[Math.max(0, Math.min(data.length - 1, Math.round((range.from + range.to) / 2)))]
    if (!anchor) return false
    mutateDrawings(() => {
      const created: string[] = []
      pasteDrawings(drawingClipboard.read(), { timestamp: anchor.timestamp, value: anchor.close }).forEach(item => {
        const id = createDrawing(item as OverlayCreate)
        if (id) created.push(id)
      })
      pendingOverlayId = null; setActiveTool(''); selectObjects(created)
    }, historyLabel('history_paste_drawings'))
    return true
  }
  const duplicateDrawing = (id: string) => mutateDrawings(() => {
    const orig = snapshotDrawings().find(d => d.id === id)
    if (!orig) return
    const { id: _, ...copy } = orig
    restoring = true
    try { createDrawing({ ...copy, lock: false, visible: true } as OverlayCreate) } finally { restoring = false }
    pendingOverlayId = null; refreshDataDrawings()
  }, historyLabel('history_duplicate_drawing'))
  const saveDrawing = (drawing: DrawingItem) => {
    mutateDrawings(() => {
      if (widget?.getOverlayById(drawing.id)?.groupId !== DRAWING_GROUP_ID) return
      widget.overrideOverlay(drawing as OverlayCreate)
      refreshDataDrawing(widget.getOverlayById(drawing.id)); scheduleProfiles()
    }, historyLabel('history_edit_drawing'))
    setDrawingEditor(null)
  }

  const travelHistory = (direction: 'undo' | 'redo') => {
    if (loadingVisible() || modalVisible() || cancelDrawing()) return
    const state = drawingHistory[direction]()
    if (!state) return
    if (JSON.stringify(state.drawings) !== JSON.stringify(snapshotDrawings())) {
      replaceDrawings(state.drawings)
      write(drawingsKey(restoredTicker ?? symbolKey(symbol())), state.drawings.map(({ id, ...d }) => d))
    }
    applyIndicatorLayout(state.indicators)
    if (activeIndicatorTicker !== null) write(indicatorsKey(activeIndicatorTicker), indicatorLayout(true))
    if (state.chartType !== untrack(candleType)) changeCandleType(state.chartType, false)
    if (state.settings) {
      if (JSON.stringify(state.settings.styles) !== JSON.stringify(storedStyles())) setStoredStyles(state.settings.styles)
      if (state.settings.timezone !== timezone().key) setTimezone({ key: state.settings.timezone, text: translateTimezone(state.settings.timezone, props.locale) })
    }
    updateHistoryState()
  }
  const historyTitle = (key: string, label: string) => i18n(key, props.locale).replace('{action}', label ? `${label} ` : '')

  const captureWorkspace = (): ChartWorkspaceState => {
    if (!widget || loadingVisible() || workspaceRestoring() || dataState() === 'error') throw new Error('Wait for the chart to load')
    return JSON.parse(JSON.stringify({
      version: 1, symbol: untrack(symbol), period: untrack(period),
      indicators: indicatorLayout(true), drawings: snapshotDrawings().map(({ id, ...d }) => d),
      settings: { styles: storedStyles(), timezone: timezone().key, chartType: candleType(), drawingBarVisible: drawingBarVisible(), cursorMode: cursorMode(), barCountdown: barCountdownVisible(), performanceMode: performanceMode(), customIntervals: customPeriods().map(p => p.text) },
      historyStart: rawData[0]?.timestamp, appearance: widget.getStyles(),
      viewport: isBrickType(candleType()) ? undefined : captureTimeViewport(widget, period()), theme: theme(), locale: locale()
    }))
  }

  const applyWorkspace = (value: ChartWorkspaceState): Promise<void> => {
    const state = toChartWorkspace(value)
    if (!state || disposed) return Promise.reject(new Error('Invalid workspace or disposed chart'))
    selectionRequests.cancel('superseded')
    pendingWorkspace?.reject(new Error('Workspace load superseded'))
    return new Promise((resolve, reject) => {
      pendingWorkspace = { state, resolve, reject }
      setWorkspaceRestoring(true)
      batch(() => {
        const intervals = (state.settings.customIntervals ?? []).map(parsePeriodText).filter((p): p is Period => p !== null)
        intervals.forEach(p => { (props.datafeed as Partial<AggregatingDatafeed>).declareInterval?.(p) })
        setCustomPeriods(intervals); applySymbol(state.symbol); changePeriod(state.period); setRetryTick(t => t + 1)
      })
    })
  }

  const finishWorkspace = async () => {
    const job = pendingWorkspace
    if (!job || !widget) return
    const request = reqId
    const current = () => !disposed && pendingWorkspace === job && request === reqId
    try {
      const s = job.state
      batch(() => {
        setTheme(s.theme); setLocale(s.locale); setStyles(s.appearance ?? props.styles); setStoredStyles(s.settings.styles ?? null)
        setTimezone({ key: s.settings.timezone ?? 'UTC', text: s.settings.timezone ?? 'UTC' })
        setDrawingBarVisible(s.settings.drawingBarVisible !== false)
        setCursorMode(s.settings.cursorMode === 'arrow' ? 'arrow' : 'crosshair')
        setBarCountdownVisible(s.settings.barCountdown === true); setPerformanceMode(s.settings.performanceMode === true)
      })
      changeCandleType((s.settings.chartType ?? CandleType.CandleSolid) as ChartType, false)
      applyIndicatorLayout(s.indicators); replaceDrawings(s.drawings)
      if (s.viewport && !isBrickType(untrack(candleType))) {
        for (let page = 0; current() && rawData.length && rawData[0].timestamp > Math.max(s.viewport.from, s.historyStart ?? -Infinity) && page < 100; page++) {
          if (!await loadOlderPage()) break
        }
        if (!current()) return
        restoreTimeViewport(widget, untrack(period), s.viewport)
      }
      if (!current()) return
      persistIndicators(); persistDrawings()
      drawingHistory.reset(snapshotChart()); updateHistoryState()
      pendingWorkspace = null; setWorkspaceRestoring(false); job.resolve()
    } catch (error) {
      if (pendingWorkspace === job) { pendingWorkspace = null; setWorkspaceRestoring(false) }
      job.reject(error instanceof Error ? error : new Error(String(error)))
    }
  }

  const persistChartState = () => {
    persistDrawings(); persistIndicators()
    if (widget) write(VIEWPORT_KEY, { barSpace: widget.getBarSpace() })
  }

  const rearmTool = () => { if (continuousDrawing() && lastDrawing) createDrawing(lastDrawing); else setActiveTool('') }
  let lastDrawingClick = { id: '', at: 0 }

  const drawingEvents = {
    onPressedMoveEnd: (e: { overlay: Overlay }) => { refreshDataDrawing(e.overlay); scheduleProfiles(); persistDrawings(); return false },
    onRemoved: (e: { overlay: Overlay }) => {
      const id = e.overlay.id
      if (selectedOverlayId === id) selectedOverlayId = null
      dataDrawingIds.delete(id); drawingObjectGroups.delete(id)
      setSelectedDrawingIds(ids => ids.filter(i => i !== id))
      if (drawingIds.delete(id)) persistDrawings()
      return false
    },
    onSelected: (e: { overlay: Overlay }) => {
      if (!syncingObjectSelection) selectedOverlayId = selectedDrawingIds().includes(e.overlay.id) ? e.overlay.id : selectedDrawingIds().at(-1) ?? null
      return false
    },
    onDeselected: (e: { overlay: Overlay }) => {
      if (syncingObjectSelection) return false
      const current = widget?.getSelectedOverlayId()
      if (!current || !drawingIds.has(current)) { setSelectedDrawingIds([]); widget?.setOverlaySelection([], DRAWING_GROUP_ID) }
      if (selectedOverlayId === e.overlay.id) selectedOverlayId = null
      return false
    },
    onClick: (e: { overlay: Overlay, ctrlKey?: boolean, metaKey?: boolean, shiftKey?: boolean }) => {
      if (syncingObjectSelection) return false
      const { id, name } = e.overlay
      const additive = e.ctrlKey || e.metaKey || e.shiftKey
      const ids = additive ? (selectedDrawingIds().includes(id) ? selectedDrawingIds().filter(i => i !== id) : [...selectedDrawingIds(), id]) : [id]
      setSelectedDrawingIds(ids); selectedOverlayId = ids.at(-1) ?? null
      widget?.setOverlaySelection(ids, DRAWING_GROUP_ID)
      if (TEXT_TOOLS.has(name)) {
        const now = Date.now()
        if (lastDrawingClick.id === id && now - lastDrawingClick.at < 400) { lastDrawingClick = { id: '', at: 0 }; openTextEditor(id, false) }
        else lastDrawingClick = { id, at: now }
      }
      return false
    }
  }

  const placePosition = (drawn: Overlay) => {
    if (!widget || drawn.points.length !== 1) return
    const entry = drawn.points[0]
    const px = firstOf(widget.convertToPixel(entry, { paneId: CANDLE_PANE }))
    const size = widget.getSize(CANDLE_PANE, DomPosition.Main)
    if (px?.x === undefined || px.y === undefined || !size) return
    const [, target, stop] = getPositionCoordinates(drawn.name as PositionSide, { x: px.x, y: px.y }, size.height, widget.getBarSpace())
    const converted = widget.convertFromPixel([target, stop], { paneId: CANDLE_PANE })
    const [t, s] = Array.isArray(converted) ? converted : [converted, converted]
    const edge = { timestamp: t?.timestamp, dataIndex: t?.dataIndex }
    widget.overrideOverlay({ id: drawn.id, points: [entry, { ...edge, value: t?.value }, { ...edge, value: s?.value }] })
  }

  let measureId: Nullable<string> = null
  const clearMeasure = (): boolean => {
    widgetRef?.removeEventListener('mousedown', clearMeasure, true)
    widgetRef?.removeEventListener('touchstart', clearMeasure, true)
    if (!measureId) return false
    widget?.removeOverlay(measureId); measureId = null
    return true
  }
  const showMeasure = (id: string) => {
    clearMeasure(); measureId = id
    widgetRef?.addEventListener('mousedown', clearMeasure, true)
    widgetRef?.addEventListener('touchstart', clearMeasure, { capture: true, passive: true })
  }

  const openTextEditor = (id: string, isNew: boolean) => {
    const overlay = widget?.getOverlayById(id)
    if (overlay) setTextEditor({ id, text: getText(overlay), isNew })
  }
  const confirmTextEditor = (text: string) => {
    const editor = textEditor(); setTextEditor(null)
    if (!editor) return
    if (text.trim() === '') widget?.removeOverlay(editor.id)
    else { widget?.overrideOverlay({ id: editor.id, extendData: { text } }); persistDrawings() }
    if (editor.isNew) rearmTool()
  }
  const cancelTextEditor = () => {
    const editor = textEditor(); setTextEditor(null)
    if (editor?.isNew) { widget?.removeOverlay(editor.id); setActiveTool('') }
  }

  const createDrawing = (overlay: OverlayCreate): Nullable<string> => {
    if (!restoring && loadingVisible()) return null
    if (!restoring) {
      freehandTool = null
      if (FREEHAND_TOOLS.has(overlay.name)) { cancelDrawing(); freehandTool = overlay; lastDrawing = overlay; setActiveTool(overlay.name); return null }
    }
    const defaultPresetName = defaultDrawingPresets()[overlay.name]
    const preset = defaultPresetName !== undefined ? drawingPresets().find(i => i.name === defaultPresetName) : undefined
    const id = widget?.createOverlay({
      ...overlay, ...(preset ? presetToOverlayParts(preset.draft, overlay.name) : {}), groupId: DRAWING_GROUP_ID, ...drawingEvents,
      onDrawEnd: e => {
        pendingOverlayId = null
        const drawn = e.overlay
        if (drawn.name === 'measure') { showMeasure(drawn.id); setActiveTool(''); return false }
        drawingIds.add(drawn.id); refreshDataDrawing(drawn); scheduleProfiles()
        if (POSITION_TOOLS.has(drawn.name)) placePosition(drawn)
        if (!TEXT_TOOLS.has(drawn.name)) persistDrawings()
        if (!restoring) { if (TEXT_TOOLS.has(drawn.name)) openTextEditor(drawn.id, true); else rearmTool() }
        return false
      }
    })
    pendingOverlayId = id ?? null
    if (id && overlay.name !== 'measure') {
      drawingIds.add(id)
      const group = (overlay as OverlayCreate & StoredDrawing).objectGroup
      if (typeof group === 'string' && group.trim()) drawingObjectGroups.set(id, group.trim().slice(0, 80))
      if (DATA_DRAWING_TOOLS.has(overlay.name)) dataDrawingIds.add(id)
    }
    if (!restoring) { lastDrawing = overlay; setActiveTool(overlay.name) }
    if (id && widget?.getOverlayById(id)?.currentStep === -1) { pendingOverlayId = null; setActiveTool('') }
    return id ?? null
  }

  // Freehand strokes
  let freehandTool: Nullable<OverlayCreate> = null
  let stroke: Nullable<{ name: string, id: Nullable<string>, points: Array<Partial<Point>>, dx: number[], last: Nullable<Coordinate>, rect: DOMRect, frame: number }> = null

  const flushStroke = () => {
    if (!stroke || !widget || stroke.points.length < 2) return
    const points = stroke.points.slice(), extendData = { dx: stroke.dx.slice() }
    if (stroke.id) widget.overrideOverlay({ id: stroke.id, points, extendData })
    else stroke.id = widget.createOverlay({ ...freehandTool, name: stroke.name, groupId: DRAWING_GROUP_ID, points, extendData, ...drawingEvents })
  }

  const sampleStroke = (clientX: number, clientY: number) => {
    if (!stroke || !widget) return
    const { rect } = stroke
    const next = { x: Math.min(Math.max(clientX - rect.left, 0), rect.width), y: Math.min(Math.max(clientY - rect.top, 0), rect.height) }
    if (!shouldSample(stroke.last, next)) return
    const point = firstOf(widget.convertFromPixel([next], { paneId: CANDLE_PANE }))
    if (point?.dataIndex === undefined) return
    const center = firstOf(widget.convertToPixel({ dataIndex: point.dataIndex }, { paneId: CANDLE_PANE }))
    const barSpace = widget.getBarSpace()
    stroke.points.push({ timestamp: point.timestamp, dataIndex: point.dataIndex, value: point.value })
    stroke.dx.push(center?.x === undefined || barSpace <= 0 ? 0 : Math.round((next.x - center.x) / barSpace * 1000) / 1000)
    stroke.last = next
    if (!stroke.frame) stroke.frame = requestAnimationFrame(() => { if (stroke) { stroke.frame = 0; flushStroke() } })
  }

  const pointerOf = (e: MouseEvent | TouchEvent) => 'touches' in e ? (e.touches[0] ?? e.changedTouches[0]) : e
  const onStrokeMove = (e: MouseEvent | TouchEvent) => { const p = pointerOf(e); if (stroke && p) { e.preventDefault(); sampleStroke(p.clientX, p.clientY) } }
  const onStrokeEnd = () => {
    ;([['mousemove', onStrokeMove], ['mouseup', onStrokeEnd], ['touchmove', onStrokeMove], ['touchend', onStrokeEnd], ['touchcancel', onStrokeEnd]] as const)
      .forEach(([ev, fn]) => window.removeEventListener(ev, fn as EventListener))
    if (!stroke) return
    cancelAnimationFrame(stroke.frame); flushStroke()
    const id = stroke.id; stroke = null
    if (id) { drawingIds.add(id); persistDrawings() }
    if (!continuousDrawing()) { freehandTool = null; setActiveTool('') }
  }
  const onStrokeStart = (e: MouseEvent | TouchEvent) => {
    if (!freehandTool || !widget || stroke || ('button' in e && e.button !== 0)) return
    const p = pointerOf(e), paneDom = widget.getDom(CANDLE_PANE, DomPosition.Main)
    if (!p || !paneDom) return
    const rect = paneDom.getBoundingClientRect()
    if (p.clientX < rect.left || p.clientX > rect.right || p.clientY < rect.top || p.clientY > rect.bottom) return
    e.stopPropagation(); e.preventDefault()
    stroke = { name: freehandTool.name, id: null, points: [], dx: [], last: null, rect, frame: 0 }
    sampleStroke(p.clientX, p.clientY)
    window.addEventListener('mousemove', onStrokeMove)
    window.addEventListener('mouseup', onStrokeEnd)
    window.addEventListener('touchmove', onStrokeMove, { passive: false })
    window.addEventListener('touchend', onStrokeEnd)
    window.addEventListener('touchcancel', onStrokeEnd)
  }

  const replaceDrawings = (drawings: StoredDrawing[]) => {
    restoring = true
    try {
      widget?.removeOverlay({ groupId: DRAWING_GROUP_ID })
      drawingIds.clear(); drawingObjectGroups.clear(); dataDrawingIds.clear()
      setSelectedDrawingIds([]); widget?.setOverlaySelection([], DRAWING_GROUP_ID)
      drawings.forEach(item => { createDrawing(item as OverlayCreate) })
      refreshDataDrawings()
      pendingOverlayId = null; selectedOverlayId = null; setActiveTool(''); setDrawingEditor(null)
    } finally { restoring = false }
    setDrawingItems(snapshotDrawings())
  }

  const restoreDrawings = (ticker: string, legacyTicker: string) => {
    const stored = readMigrated<StoredDrawing[]>(drawingsKey(ticker), drawingsKey(legacyTicker))
    replaceDrawings(Array.isArray(stored) ? stored : [])
    drawingHistory.reset(snapshotChart()); updateHistoryState()
  }

  const cancelDrawing = (): boolean => {
    if (freehandTool) { freehandTool = null; setActiveTool(''); return true }
    if (!pendingOverlayId) return false
    widget?.removeOverlay(pendingOverlayId); pendingOverlayId = null; setActiveTool('')
    return true
  }

  const removeSelectedDrawing = () => {
    if (selectedDrawingIds().length) { bulkObjects('delete'); return }
    if (selectedOverlayId) { removeDrawing(selectedOverlayId); selectedOverlayId = null }
  }

  const resetChart = () => {
    if (!widget) return
    resetRealtimeQueue(); followLive = true; widget.resetViewport()
    ;(widget as any).getAllPanes?.()?.forEach((pane: any) => {
      const yAxis = pane?.getAxisComponent?.()
      if (yAxis && typeof yAxis.getAutoCalcTickFlag === 'function' && !yAxis.getAutoCalcTickFlag()) yAxis.setAutoCalcTickFlag(true)
    })
    ;(widget as any).adjustPaneViewport(false, true, true, true)
    closeContextMenu()
  }

  const changeCursorMode = (mode: CursorMode) => { cancelDrawing(); setActiveTool(''); setCursorMode(mode) }

  const changeCandleType = (rawType: ChartType, record = true) => {
    const type = resolveChartTypeForPeriod(untrack(period), rawType, !!props.allowSecondCandles), prev = candleType()
    setCandleType(type)
    if (!isLineLockedPeriod(untrack(period), !!props.allowSecondCandles)) setStoredStyles({ ...(storedStyles() ?? {}), 'candle.type': nativeCandleType(type) })
    if (prev !== type && (isSynthetic(prev) || isSynthetic(type))) { presentData(); refreshDataDrawings() }
    if (record && prev !== type) recordHistory(historyLabel('history_chart_type'))
    if (prev !== type) props.onChartTypeChange?.(type)
  }

  const copyPrice = () => {
    const price = contextMenu().price
    const cb = (window as Window & { HLClipboard?: { copy: (t: string, o?: { message?: string }) => Promise<boolean> } }).HLClipboard
    if (price && cb?.copy) cb.copy(price, { message: 'Price copied to clipboard' }).catch(() => {})
    closeContextMenu()
  }

  const exportVisibleCsv = () => {
    closeContextMenu()
    if (!widget) return
    const list = widget.getDataList()
    if (!list.length) return
    const range = (widget as any).getVisibleRange?.() ?? { from: 0, to: list.length - 1 }
    const from = Math.max(0, Math.floor(range.from)), to = Math.min(list.length - 1, Math.ceil(range.to))
    const price = (v: number) => utils.formatPrecision(v, candlePricePrecision)
    const chart = widget, cols: Array<{ title: string, read: (i: number) => string }> = []
    eachIndicator((name, paneId) => {
      const ind = chart.getIndicatorByPaneId(paneId, name) as Nullable<Indicator & { result?: Array<Record<string, number | undefined>> }>
      if (!ind || ind.visible === false) return
      const base = ind.shortName || name, figs = ind.figures ?? []
      figs.forEach(fig => {
        if (!fig?.key) return
        let title = figs.length > 1 ? `${base}.${fig.key}` : base, suffix = 2
        while (cols.some(c => c.title === title)) title = `${base}~${suffix++}.${fig.key}`
        cols.push({ title, read: i => { const v = ind.result?.[i]?.[fig.key]; return typeof v === 'number' && Number.isFinite(v) ? utils.formatPrecision(v, ind.precision) : '' } })
      })
    })
    const rows = [['time,open,high,low,close,volume', ...cols.map(c => c.title)].filter(Boolean).join(',')]
    for (let i = from; i <= to; i++) {
      const b = list[i]
      if (!b) continue
      rows.push([[new Date(b.timestamp).toISOString(), price(b.open), price(b.high), price(b.low), price(b.close), typeof b.volume === 'number' ? String(b.volume) : ''].join(','), ...cols.map(c => c.read(i))].filter(Boolean).join(','))
    }
    const url = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url; a.download = `${symbolKey(symbol()).replace(/:/g, '-')}-${period().text}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  const loadOlderPage = (): Promise<boolean> => {
    const chart = widget
    if (!chart || disposed || loadingVisible() || isBrickType(untrack(candleType)) || !rawData.length) return Promise.resolve(false)
    const request = reqId, s = untrack(symbol), p = untrack(period), before = rawData[0].timestamp
    const [, to] = adjustFromTo(p, before - 1, 1)
    const [from] = adjustFromTo(p, to, 500)
    const current = () => !disposed && request === reqId && chart === widget
    return historyPager.request(
      () => props.datafeed.getHistoryKLineData(s, p, from, to),
      page => {
        if (!current() || isBrickType(untrack(candleType))) return false
        const older = normalizeHistory(page, from, Math.min(to, before - 1))
        setHistoryPagingError(false); rawData = older.concat(rawData)
        if (untrack(candleType) === 'heikin_ashi' && older.length) chart.replaceData(heikinAshi(rawData), true)
        else chart.applyMoreData(older, older.length > 0)
        refreshDataDrawings(); syncSessionsOverlay(); void refreshHtfIndicators(); void refreshStudySources(); void refreshCompares()
        return older.length > 0
      },
      cause => {
        if (!current()) return
        chart.applyMoreData([], false)
        if (!current()) return
        setHistoryPagingError(true)
        reportDiagnostic({ code: 'history_failed', cause, symbol: s, period: p, scope: 'paging' }, current)
      },
      { attempts: 3, delayMs: 250 }
    )
  }

  const recoverData = async () => {
    if (disposed || loadingVisible() || !widget || !rawData.length || recovering || isBrickType(untrack(candleType))) return
    const chart = widget, s = untrack(symbol), p = untrack(period)
    const job = { request: reqId, live: new Set<number>() }
    recovering = job; setRecoveryError(false)
    const current = () => !disposed && widget === chart && reqId === job.request && recovering === job
    try {
      const from = Math.max(rawData[0].timestamp, rawData[rawData.length - 1].timestamp - periodDurationMs(p))
      const repaired = await fetchRecovery(props.datafeed, s, p, from, Date.now(), current)
      if (!current()) return
      const viewport = captureTimeViewport(chart, p)
      resetRealtimeQueue(); rawData = mergeRecovered(rawData, repaired, job.live); resetStudyData()
      chart.replaceData(transformBars(untrack(candleType), rawData, boxSize))
      if (!followLive) restoreTimeViewport(chart, p, viewport)
      refreshDataDrawings(); void refreshHtfIndicators(); void refreshCompares()
    } catch (cause) {
      if (current()) { setRecoveryError(true); reportDiagnostic({ code: 'recovery_failed', cause, symbol: s, period: p }, () => widget === chart && reqId === job.request) }
    } finally { if (recovering === job) recovering = null }
  }

  let goingToHistory: object | null = null
  const goToTimestamp = async (target: number) => {
    if (!widget || goingToHistory || loadingVisible() || !Number.isFinite(target)) return
    if (isBrickType(untrack(candleType))) { widget.scrollToTimestamp(target, 0); return }
    const chart = widget, request = reqId, token = {}
    goingToHistory = token
    try {
      for (let i = 0; i < 60; i++) {
        if (disposed || request !== reqId) return
        const list = chart.getDataList()
        if (!list.length || list[0].timestamp <= target || !await loadOlderPage()) break
      }
      if (!disposed && request === reqId) chart.scrollToTimestamp(target, 0)
    } finally { if (goingToHistory === token) goingToHistory = null }
  }

  let countdownDom: Nullable<HTMLElement> = null
  let visibilityHandler: Nullable<() => void> = null
  let countdownTimer: Nullable<ReturnType<typeof setInterval>> = null
  let lastCountdownText = '', lastCountdownTop = ''

  const formatCountdown = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000)), pad = (v: number) => String(v).padStart(2, '0')
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60
    return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`
  }

  const updateBarCountdown = () => {
    if (!countdownDom || document.hidden) return
    const hide = () => { if (countdownDom!.style.display !== 'none') countdownDom!.style.display = 'none' }
    if (!barCountdownVisible() || !widget || loadingVisible() || isBrickType(untrack(candleType)) || isLineLocked(untrack(period)) || periodDurationMs(untrack(period)) <= 0) { hide(); return }
    const list = widget.getDataList(), last = list[list.length - 1]
    if (!last) { hide(); return }
    const barEnd = bucketEnd(last.timestamp, untrack(period)), rem = barEnd - Date.now()
    if (rem > barEnd - last.timestamp) { hide(); return }
    const px = firstOf(widget.convertToPixel([{ dataIndex: list.length - 1, value: last.close }], { paneId: CANDLE_PANE }))
    if (px?.y === undefined) { hide(); return }
    const nextText = formatCountdown(rem), nextTop = `${Math.round(px.y)}px`
    if (nextText !== lastCountdownText) { lastCountdownText = nextText; countdownDom.textContent = nextText }
    if (nextTop !== lastCountdownTop) { lastCountdownTop = nextTop; countdownDom.style.top = nextTop }
    if (countdownDom.style.display !== 'flex') countdownDom.style.display = 'flex'
  }

  onMount(() => {
    if (performanceMode()) setMaxPixelRatio(1)
    widget = init(widgetRef!, {
      customApi: {
        formatDate: (dtf: Intl.DateTimeFormat, ts, _fmt: string, type: FormatDateType) => {
          if (props.formatters?.formatDate) {
            try {
              const kind = type === FormatDateType.XAxis ? 'xAxis' : type === FormatDateType.Crosshair ? 'crosshair' : 'tooltip'
              return props.formatters.formatDate(ts, kind)
            } catch {}
          }
          const pair = DATE_FMTS[period().timespan]
          return utils.formatDate(dtf, ts, pair ? (type === FormatDateType.XAxis ? pair[0] : pair[1]) : 'YYYY-MM-DD HH:mm')
        },
        ...(props.formatters?.formatBigNumber ? {
          formatBigNumber: (v: string | number) => {
            try { return props.formatters!.formatBigNumber!(v) } catch { return utils.formatBigNumber(v) }
          }
        } : {})
      }
    })
    if (widget) {
      const yAxis = widget.getDom(CANDLE_PANE, DomPosition.YAxis)
      priceUnitDom = document.createElement('span'); priceUnitDom.className = 'klinecharts-pro-price-unit'; yAxis?.appendChild(priceUnitDom)
      countdownDom = document.createElement('span'); countdownDom.className = 'klinecharts-pro-countdown'; countdownDom.style.display = 'none'; yAxis?.appendChild(countdownDom)
    }
    syncChartActionsWidth()
    if (widgetRef) { resizeObserver = new ResizeObserver(handleResize); resizeObserver.observe(widgetRef) }

    if (props.datafeed.config) {
      Promise.resolve().then(() => disposed ? undefined : props.datafeed.config!()).then(cfg => {
        if (disposed) return
        if (!validDatafeedConfiguration(cfg)) throw new Error('config() returned an invalid DatafeedConfiguration')
        setFeedConfig(cfg)
      }).catch(cause => { reportDiagnostic({ code: 'configuration_failed', cause }) })
    }

    const storedIntervals = (storedSettings.customIntervals ?? []).map(parsePeriodText).filter((p): p is Period => p !== null)
    if (storedIntervals.length) {
      storedIntervals.forEach(p => { (props.datafeed as unknown as Partial<AggregatingDatafeed>).declareInterval?.(p) })
      setCustomPeriods(storedIntervals)
    }

    widget?.subscribeAction(ActionType.OnVisibleRangeChange, (range: { from: number, to: number }) => {
      const total = widget?.getDataList().length ?? 0
      if (!total) return
      const nextFollow = range.to >= total - 1
      if (nextFollow !== followLive) { followLive = nextFollow; flowLoop.sync() }
      scheduleProfiles()
    })

    visibilityHandler = () => { if (document.visibilityState === 'hidden') persistDrawings(); flowLoop.sync() }
    countdownTimer = setInterval(updateBarCountdown, 500)
    flowLoop.sync()

    unbindIndicatorDrag = bindIndicatorDrag({
      chart: widget!, host: widgetRef!, sources: subIndicators, context: () => reqId,
      blocked: () => modalVisible() || loadingVisible(),
      move: (name, fromPaneId, targetPaneId) => moveIndicatorToPane(name, fromPaneId, targetPaneId),
      label: () => i18n('indicator_on_chart', locale()),
      paneLabel: () => i18n('indicator_move_to', locale())
    })
    widgetRef?.addEventListener('mousedown', onStrokeStart, true)
    widgetRef?.addEventListener('touchstart', onStrokeStart, { capture: true, passive: false })
    widgetRef?.addEventListener('contextmenu', handleWidgetContextMenu)
    widgetRef?.addEventListener('pointerdown', handlePointerDown)
    widgetRef?.addEventListener('pointerup', cancelLongPress)
    widgetRef?.addEventListener('pointermove', handlePointerMove)
    widgetRef?.addEventListener('pointercancel', cancelLongPress)
    document.addEventListener('click', closeContextMenu)
    document.addEventListener('scroll', closeContextMenu, true)
    document.addEventListener('visibilitychange', visibilityHandler)
    window.addEventListener('pagehide', persistChartState)

    unbindShortcuts = bindShortcuts({
      periods: () => props.periods,
      isBlocked: () => modalVisible() || loadingVisible(),
      isActive: () => {
        const root = widgetRef?.closest('.klinecharts-pro')
        return !!root && (root.contains(document.activeElement) || (document.activeElement === document.body && root.matches(':hover')))
      },
      onPeriod: changePeriod, onSearch: () => openSymbolSearch('symbol'), onBufferChange: setKeyHint,
      onEscape: () => {
        if (contextMenu().visible) { closeContextMenu(); return true }
        if (cancelDrawing() || clearMeasure() || closeModals()) return true
        if (workspaceModalVisible() && !pendingWorkspace) { setWorkspaceModalVisible(false); return true }
        if (drawingManagerVisible()) { setDrawingManagerVisible(false); return true }
        if (replayState().status !== 'idle') { stopReplay(); return true }
        if (restoreMaximizedPane()) return true
        return false
      },
      onDelete: removeSelectedDrawing, onCopy: copyObjects, onPaste: pasteObjects,
      onUndo: () => travelHistory('undo'), onRedo: () => travelHistory('redo'),
      onDraw: name => { createDrawing({ name, visible: true, lock: false }) },
      onFullScreen: () => toggleFullScreen(widgetRef?.closest('.klinecharts-pro') as Nullable<HTMLElement>),
      onReset: resetChart,
      onScroll: dir => { widget?.scrollByDistance(dir * (widget?.getBarSpace() ?? 6) * 3, 100) },
      onZoom: dir => {
        const b = widget?.getSize(CANDLE_PANE, DomPosition.Main)
        widget?.zoomAtCoordinate(dir > 0 ? 1.12 : 1 / 1.12, { x: (b?.width ?? 0) / 2, y: (b?.height ?? 0) / 2 }, 180)
      },
      getCustomShortcuts: props.getCustomShortcuts
    }, props.shortcuts, widgetRef?.closest('.klinecharts-pro') as Nullable<HTMLElement>)

    activeIndicatorTicker = symbolKey(symbol())
    restoreIndicators(activeIndicatorTicker, symbol().ticker)
    indicatorsReady = true
    const barSpace = read<{ barSpace?: unknown }>(VIEWPORT_KEY)?.barSpace
    if (typeof barSpace === 'number' && barSpace >= 1 && barSpace <= 50) widget?.setBarSpace(barSpace)
    releaseClipboard = drawingClipboard.subscribe(setClipboardAvailable)
    try {
      releaseConnection = props.datafeed.subscribeConnection?.(event => {
        if (disposed) return
        const selected = untrack(symbol), selectedPeriod = untrack(period)
        if ((event.exchange && event.exchange.toUpperCase() !== selected.exchange?.toUpperCase()) || (event.symbol && symbolKey(event.symbol) !== symbolKey(selected))) return
        const key = event.symbol ? symbolKey(event.symbol) : event.exchange?.toUpperCase() ?? '*'
        if (event.status === 'disconnected' && !connectionOutages.has(key)) {
          const marker = {}
          connectionOutages.set(key, marker)
          reportDiagnostic({ code: 'connection_lost', cause: event.cause ?? event, symbol: selected, period: selectedPeriod }, () => symbolKey(untrack(symbol)) === symbolKey(selected) && connectionOutages.get(key) === marker)
        } else if (event.status !== 'disconnected') connectionOutages.delete(key)
        if (event.status === 'reconnected') void recoverData()
      })
    } catch (cause) { reportDiagnostic({ code: 'subscription_failed', operation: 'subscribeConnection', cause, retryable: false }) }
    widget?.loadMore(() => { void loadOlderPage() })
    widget?.subscribeAction(ActionType.OnTooltipIconClick, data => {
      if (!data.indicatorName) return
      if (data.iconId === 'visible' || data.iconId === 'invisible') {
        overrideIndicatorAndPersist({ name: data.indicatorName, visible: data.iconId === 'visible' }, data.paneId, historyLabel('history_indicator_visibility', data.indicatorName))
      } else if (data.iconId === 'setting') {
        const ind = widget?.getIndicatorByPaneId(data.paneId, data.indicatorName) as Indicator
        setIndicatorSettingModalParams({
          visible: true, indicatorName: data.indicatorName, paneId: data.paneId, calcParams: ind.calcParams,
          plots: plotDefaults(ind, widget?.getStyles().indicator, widget?.getDataList() ?? []),
          plotStyles: (ind.styles as any)?.plots, source: (ind as any).source, offset: (ind as any).offset, timeframe: (ind as any).timeframe
        })
      } else if (data.iconId === 'close') {
        widget?.removeIndicator(data.paneId, data.indicatorName)
        if (data.paneId === CANDLE_PANE) setMainIndicators(mainIndicators().filter(n => n !== data.indicatorName))
        else { const next = { ...subIndicators() }; delete next[data.indicatorName]; setSubIndicators(next) }
        persistIndicators(activeIndicatorTicker, historyLabel('history_remove_indicator', data.indicatorName))
      }
    })
  })

  onCleanup(() => {
    clearReplayTimer(); replay.stop()
    selectionRequests.cancel('disposed')
    resizeObserver?.disconnect(); resizeObserver = null
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
    pendingWorkspace?.reject(new Error('Chart disposed')); pendingWorkspace = null
    releaseClipboard?.()
    try { releaseConnection?.() } catch (cause) { reportDiagnostic({ code: 'subscription_failed', operation: 'unsubscribe', cause, retryable: false }) }
    historyPager.reset(); recovering = null; resetRealtimeQueue(); profileEpoch++; profileHistory.reset()
    if (profileTimer !== null) { clearTimeout(profileTimer); profileTimer = null }
    if (compareRefreshTimer !== null) { clearTimeout(compareRefreshTimer); compareRefreshTimer = null }
    flowLoop.dispose(); cancelLongPress(); onStrokeEnd(); clearMeasure()
    unbindIndicatorDrag?.(); unbindIndicatorDrag = undefined
    widgetRef?.removeEventListener('mousedown', onStrokeStart, true)
    widgetRef?.removeEventListener('touchstart', onStrokeStart, true)
    widgetRef?.removeEventListener('contextmenu', handleWidgetContextMenu)
    widgetRef?.removeEventListener('pointerdown', handlePointerDown)
    widgetRef?.removeEventListener('pointerup', cancelLongPress)
    widgetRef?.removeEventListener('pointermove', handlePointerMove)
    widgetRef?.removeEventListener('pointercancel', cancelLongPress)
    document.removeEventListener('click', closeContextMenu)
    document.removeEventListener('scroll', closeContextMenu, true)
    if (visibilityHandler) { document.removeEventListener('visibilitychange', visibilityHandler); visibilityHandler = null }
    window.removeEventListener('pagehide', persistChartState)
    unbindShortcuts?.(); unbindShortcuts = null
    persistChartState()
    if (widget !== null) dispose(widget)
    disposed = true; reqId++; resetStudyData(); historyPager.reset()
    setHistoryPagingError(false); setRecoveryError(false); recovering = null; goingToHistory = null
    releaseMainSubscription()
    ;[...htfSubs.values(), ...compareSubs.values()].forEach(sub => unsubscribeFeed(sub))
    htfSubs.clear(); compareSubs.clear()
  })

  createEffect(() => {
    const s = symbol()
    if (s?.priceCurrency) { priceUnitDom.innerHTML = s.priceCurrency.toLocaleUpperCase(); priceUnitDom.style.display = 'flex' }
    else priceUnitDom.style.display = 'none'
    candlePricePrecision = s?.pricePrecision ?? 2
    if (typeof s?.minPriceDelta === 'number' && s.minPriceDelta > 0) candlePricePrecision = Math.min(candlePricePrecision, Math.max(0, Math.round(-Math.log10(s.minPriceDelta))))
    candleVolumePrecision = s?.volumePrecision ?? 0
    widget?.setPriceVolumePrecision(candlePricePrecision, candleVolumePrecision)
  })

  createEffect(() => {
    const s = symbol(), ticker = symbolKey(s)
    if (!widget || !indicatorsReady || ticker === activeIndicatorTicker) return
    untrack(() => {
      persistIndicators(activeIndicatorTicker); setIndicatorModalVisible(false); closeIndicatorSettings()
      activeIndicatorTicker = ticker; restoreIndicators(ticker, s.ticker)
    })
  })

  createEffect(() => {
    const s = symbol()
    if (!s) return
    const storedText = readSymbolPeriods()[symbolKey(s)]
    if (storedText === undefined) return
    const stored = effectivePeriods().find(c => c.text === storedText)
    if (stored && stored.text !== untrack(period).text) setPeriod(stored)
  })

  let unsupportedPeriodKey = ''
  createEffect(() => {
    const cur = period(), periods = effectivePeriods(), s = symbol()
    const custom = customPeriods().some(c => samePeriod(c, cur))
    const declared = custom || [s.intervals, feedConfig()?.intervals].every(list => !list?.length || list.some(c => samePeriod(c, cur)))
    const offered = periods.some(c => c.text === cur.text)
    const listed = periods.some(c => samePeriod(c, cur))
    if (offered && listed && declared) { unsupportedPeriodKey = ''; return }
    const snapped = offered ? cur : snapPeriod(cur, periods)
    if (snapped && snapped.text !== cur.text) setPeriod(snapped)
    if (listed && declared) { unsupportedPeriodKey = ''; return }
    const key = `${symbolKey(s)}|${cur.multiplier}:${cur.timespan}|${snapped?.text ?? ''}`
    if (key === unsupportedPeriodKey) return
    unsupportedPeriodKey = key
    const gen = symbolResolveGeneration
    reportDiagnostic({ code: 'unsupported_period', symbol: s, requestedPeriod: cur, period: snapped ?? cur },
      () => gen === symbolResolveGeneration && symbol() === s && period().text === (snapped ?? cur).text)
  })

  createEffect((prevSecond?: boolean) => {
    const isSecond = isLineLockedPeriod(period(), !!props.allowSecondCandles)
    if (isSecond && !prevSecond) { preSecondCandleType = untrack(candleType); changeCandleType(CandleType.Line, false) }
    else if (!isSecond && prevSecond) { const restore = preSecondCandleType; preSecondCandleType = null; if (restore !== null) changeCandleType(restore, false) }
    return isSecond
  })

  createEffect(() => {
    void [mainIndicators(), subIndicators(), symbol(), period(), feedConfig()]
    scheduleProfiles()
    void refreshHtfIndicators().then(pruneHtfState)
    void refreshCompares().then(pruneCompareState)
  })

  let mainSubscription: FeedSubscription | null = null
  const releaseMainSubscription = () => {
    if (!mainSubscription) return
    const sub = mainSubscription; mainSubscription = null
    unsubscribeFeed(sub, 'main')
  }

  createEffect((prev?: PrevSymbolPeriod) => {
    releaseMainSubscription()
    const s = symbol(), p = period()
    widget?.setPeriodTag(p.text)
    if (prev && symbolKey(prev.symbol) !== symbolKey(s)) {
      cancelTextEditor(); onStrokeEnd(); cancelDrawing(); setDrawingEditor(null); persistDrawings()
    }
    retryTick()
    if (pendingWorkspace && (symbolKey(pendingWorkspace.state.symbol) !== symbolKey(s) || pendingWorkspace.state.period.text !== p.text)) {
      pendingWorkspace.reject(new Error('Workspace load interrupted by selection change')); pendingWorkspace = null; setWorkspaceRestoring(false)
    }
    const id = ++reqId
    if (connectionSymbol !== symbolKey(s)) { connectionOutages.clear(); connectionSymbol = symbolKey(s) }
    selectionRequests.bind(id); mainLoadError = undefined; resetStudyData(); historyPager.reset()
    setHistoryPagingError(false); setRecoveryError(false); recovering = null; goingToHistory = null
    profileEpoch++; profileHistory.reset(); resetProfileJob(); currentProfileSource = undefined
    untrack(profileInstances).forEach(({ name, paneId, indicator }) => {
      widget?.overrideIndicator({ name, extendData: { ...indicator.extendData, volumeProfile: undefined } }, paneId)
    })
    resetRealtimeQueue(); setLoadingVisible(true)
    void (async () => {
      const [from, to] = adjustFromTo(p, Date.now(), isBrickType(untrack(candleType)) ? 2000 : 500)
      let attempted: FeedSubscription | null = null
      try {
        const list = await props.datafeed.getHistoryKLineData(s, p, from, to)
        if (id !== reqId) return
        rawData = normalizeHistory(list); presentData()
        if (disposed || id !== reqId) return
        if (symbolKey(s) !== restoredTicker) { restoredTicker = symbolKey(s); restoreDrawings(restoredTicker, s.ticker) }
        else refreshDataDrawings()
        void refreshHtfIndicators(); void refreshCompares()
        if (disposed || id !== reqId) return
        const callback: DatafeedSubscribeCallback = data => {
          if (disposed || id !== reqId || !validHistoryCandle(data)) return
          applyRealtimeBar(data); refreshDataDrawings()
        }
        attempted = { symbol: s, period: p, callback }; mainSubscription = attempted
        props.datafeed.subscribe(s, p, callback)
        if (disposed || id !== reqId) {
          if (mainSubscription === attempted) mainSubscription = null
          unsubscribeFeed(attempted, 'main', () => id === reqId)
          return
        }
        setDataState(rawData.length > 0 ? 'ok' : 'empty')
      } catch (e) {
        if (attempted) { if (mainSubscription === attempted) mainSubscription = null; unsubscribeFeed(attempted, 'main', () => id === reqId) }
        if (disposed || id !== reqId) return
        mainLoadError = new ChartSelectionError('load_failed', e); setDataState('error')
        reportDiagnostic({ code: attempted ? 'subscription_failed' : 'history_failed', cause: e, symbol: s, period: p, scope: 'main' }, () => id === reqId)
      }
      setLoadingVisible(false)
      if (dataState() !== 'error') widget?.applyMoreData([], rawData.length > 0 && !isBrickType(untrack(candleType)))
      if (disposed || id !== reqId) return
      syncChartActionsWidth()
      if (pendingWorkspace) {
        if (dataState() === 'error') { pendingWorkspace.reject(new Error('Workspace market data could not load')); pendingWorkspace = null; setWorkspaceRestoring(false) }
        else await finishWorkspace()
      }
    })()
    return { symbol: s, period: p }
  })

  let selectionNotificationQueued = false
  createEffect(() => {
    void [symbol(), period(), selectionResolving(), loadingVisible(), workspaceRestoring(), dataState(), candleType()]
    if (selectionNotificationQueued) return
    selectionNotificationQueued = true
    queueMicrotask(() => {
      selectionNotificationQueued = false
      if (disposed) return
      untrack(() => {
        const request = reqId, error = mainLoadError
        const loading = selectionResolving() || loadingVisible() || workspaceRestoring()
        const selection: ChartSelection = {
          symbol: symbol(), period: period(), loading,
          dataReady: !loading && dataState() === 'ok' && (widget?.getDataList().length ?? 0) > 0,
          timeBased: !isBrickType(candleType())
        }
        props.onSelectionChange?.(selection)
        if (!disposed && request === reqId) selectionRequests.complete(request, selection, error)
      })
    })
  })

  createEffect(() => {
    const resolved = resolveTheme(theme())
    applyThemeCssVars(widgetRef?.closest('.klinecharts-pro') as HTMLElement | null, resolved)
    widget?.setStyles(resolved.base)
    const color = resolved.base === 'dark' ? '#929AA5' : '#76808F'
    widget?.setStyles({
      candle: { tooltip: { custom: candleTooltipLegends } },
      indicator: {
        tooltip: {
          icons: TOOLTIP_ICONS.map(([id, icon, marginLeft]) => ({
            id, position: TooltipIconPosition.Middle, marginLeft, marginTop: 7, marginRight: 0, marginBottom: 0,
            paddingLeft: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0, icon, fontFamily: 'icomoon', size: 14,
            color, activeColor: color, backgroundColor: 'transparent', activeBackgroundColor: 'rgba(22, 119, 255, 0.15)'
          }))
        }
      }
    })
    const themeCanvas = themeToCanvasStyles(resolved)
    if (Object.keys(themeCanvas).length) widget?.setStyles(themeCanvas)
    if (styles()) widget?.setStyles(styles())
    if (widget) setWidgetDefaultStyles(deepClone(widget.getStyles()))
    reapplyChartModes()
    props.onThemeChange?.(resolved.name)
  })

  createEffect(() => { widget?.setLocale(locale()) })
  createEffect(() => { const tz = timezone().key; candleDateTimeFormat = buildDateTimeFormat(tz); widget?.setTimezone(tz) })
  createEffect(() => {
    if (styles()) { widget?.setStyles(styles()); setWidgetDefaultStyles(deepClone(widget!.getStyles())); reapplyChartModes() }
  })
  createEffect(() => { void [loadingVisible(), dataState(), period()]; flowLoop.sync() })
  createEffect(() => {
    const flat = storedStyles()
    if (!flat) return
    const style = {}
    Object.keys(flat).forEach(key => setByPath(style, key, flat[key]))
    if (isLineLockedPeriod(untrack(period), !!props.allowSecondCandles)) setByPath(style, 'candle.type', CandleType.Line)
    widget?.setStyles(style); reapplyChartModes()
  })
  createEffect(() => applyCursorMode(cursorMode()))
  createEffect(() => applyCandleType(candleType()))
  createEffect(() => applyLastPriceLineForPeriod(period()))
  createEffect(() => {
    write(SETTINGS_KEY, {
      styles: storedStyles() ?? undefined, timezone: timezone().key, drawingBarVisible: drawingBarVisible(), cursorMode: cursorMode(),
      chartType: isLineLocked(period()) ? (preSecondCandleType ?? storedCandleType) : candleType(),
      preSecondChartType: preSecondCandleType ?? undefined, barCountdown: barCountdownVisible(),
      performanceMode: performanceMode() || undefined,
      customIntervals: customPeriods().length > 0 ? customPeriods().map(p => p.text) : undefined
    })
  })

  return (
    <>
      <i class="icon-close klinecharts-pro-load-icon"/>
      <Show when={indicatorModalVisible()}>
        <IndicatorModal locale={props.locale} favorites={indicatorFavorites()} templates={indicatorTemplates()}
          catalog={props.catalog?.indicators}
          onToggleFavorite={toggleIndicatorFavorite} onAddTemplate={addIndicatorFromTemplate}
          onDeleteTemplate={deleteIndicatorTemplate} onRenameTemplate={renameIndicatorTemplate}
          mainIndicators={mainIndicators()} subIndicators={subIndicators()}
          onClose={() => setIndicatorModalVisible(false)}
          onAdd={(name, placement) => {
            const id = nextIndicatorId(name, [...mainIndicators(), ...Object.keys(subIndicators())])
            if (placement === 'main') { if (createIndicator(widget, id, true, { id: CANDLE_PANE })) setMainIndicators([...mainIndicators(), id]) }
            else { const paneId = createIndicator(widget, id); if (paneId) setSubIndicators({ ...subIndicators(), [id]: paneId }) }
            persistIndicators(activeIndicatorTicker, historyLabel('history_add_indicator', id))
          }}/>
      </Show>
      <Show when={symbolSearchVisible()}>
        <SymbolSearchModal locale={props.locale} config={feedConfig()} recents={symbolRecents()} mode={symbolSearchMode()}
          onSearch={(q, f) => props.datafeed.searchSymbols!(q, f)}
          onSearchError={(cause, current) => reportDiagnostic({ code: 'symbol_search_failed', cause }, current)}
          onSelect={r => { pushSymbolRecent(r); if (symbolSearchMode() === 'compare') void addCompare(r); else applySymbol(`${r.exchange}:${r.ticker}`) }}
          onClose={() => setSymbolSearchVisible(false)}/>
      </Show>
      <Show when={timezoneModalVisible()}>
        <TimezoneModal locale={props.locale} timezone={timezone()} onClose={() => setTimezoneModalVisible(false)}
          onConfirm={tz => { setTimezone(tz); recordHistory(historyLabel('history_timezone', translateTimezone(tz.key, props.locale))) }}/>
      </Show>
      <Show when={goToDateVisible()}>
        <GoToDateModal locale={props.locale} onClose={() => setGoToDateVisible(false)} onConfirm={t => { void goToTimestamp(t) }}/>
      </Show>
      <Show when={intervalBuilderVisible()}>
        <IntervalBuilderModal locale={props.locale} onClose={() => setIntervalBuilderVisible(false)} onConfirm={addCustomInterval}/>
      </Show>
      <Show when={settingModalVisible()}>
        <SettingModal locale={props.locale} currentTheme={resolveTheme(theme()).name} currentStyles={utils.clone(widget!.getStyles())} onClose={() => setSettingModalVisible(false)}
          onThemeChange={next => { setTheme(next); recordHistory(historyLabel('history_chart_settings')) }}
          onChange={(style, key, value) => { widget?.setStyles(style); setStoredStyles({ ...(storedStyles() ?? {}), [key]: value }); recordHistory(historyLabel('history_chart_settings')) }}
          onRestoreDefault={(options: SelectDataSourceItem[]) => {
            const style = {}, remaining = { ...(storedStyles() ?? {}) }
            options.forEach(o => { setByPath(style, o.key, utils.formatValue(widgetDefaultStyles(), o.key)); delete remaining[o.key] })
            widget?.setStyles(style); recordHistory(historyLabel('history_chart_settings'))
            setStoredStyles(Object.keys(remaining).length > 0 ? remaining : null)
          }}/>
      </Show>
      <Show when={screenshotUrl().length > 0}>
        <ScreenshotModal locale={props.locale} url={screenshotUrl()} onClose={() => setScreenshotUrl('')}/>
      </Show>
      <Show when={textEditor()} keyed>
        {editor => <TextEditorModal locale={props.locale} text={editor.text} onConfirm={confirmTextEditor} onClose={cancelTextEditor}/>}
      </Show>
      <Show when={indicatorSettingModalParams().visible}>
        <IndicatorSettingModal locale={props.locale} periods={props.periods} params={indicatorSettingModalParams()}
          studySources={availableStudySourcesFor(indicatorSettingModalParams().indicatorName)}
          onClose={closeIndicatorSettings} onSaveTemplate={saveIndicatorTemplate}
          moveTargets={(() => {
            const cur = indicatorSettingModalParams(), targets: Array<{ id: string, label: string }> = []
            if (cur.paneId !== CANDLE_PANE && canDragIndicatorToMain(cur.indicatorName)) targets.push({ id: CANDLE_PANE, label: i18n('indicator_on_chart', props.locale) })
            const members = Object.entries(subIndicators())
            ;(widget as Nullable<Chart>)?.getPaneOrder().forEach((paneId, i) => {
              if (paneId === cur.paneId) return
              const names = members.filter(([, id]) => id === paneId).map(([n]) => indicatorType(n))
              if (names.length) targets.push({ id: paneId, label: `${i + 1}. ${names.join(' + ')}` })
            })
            targets.push({ id: '__new__', label: i18n('indicator_new_pane', props.locale) })
            return targets
          })()}
          paneOrder={(() => {
            subIndicators()
            const order = (widget as Nullable<Chart>)?.getPaneOrder() ?? [], idx = order.indexOf(indicatorSettingModalParams().paneId)
            return idx < 0 ? undefined : { up: idx > 0, down: idx < order.length - 1 }
          })()}
          onReorderPane={dir => { reorderPane(indicatorSettingModalParams().paneId, dir); closeIndicatorSettings() }}
          paneMaximized={maximizedPane() === indicatorSettingModalParams().paneId}
          onToggleMaximizePane={() => { toggleMaximizePane(indicatorSettingModalParams().paneId); closeIndicatorSettings() }}
          onMovePane={targetPaneId => { const cur = indicatorSettingModalParams(); moveIndicatorToPane(cur.indicatorName, cur.paneId, targetPaneId) }}
          onConfirm={(params, plots, inputs) => {
            const mp = indicatorSettingModalParams()
            overrideIndicatorAndPersist({
              name: mp.indicatorName, styles: { plots: plots ?? {} }, source: inputs.source, offset: inputs.offset, timeframe: inputs.timeframe,
              ...(params ? { calcParams: params } : {})
            }, mp.paneId, historyLabel('history_indicator_settings', mp.indicatorName))
            void refreshHtfIndicators()
            void refreshStudySources()
          }}/>
      </Show>
      <Show when={drawingEditor()} keyed>{drawing => <DrawingEditor
        locale={props.locale} drawing={drawing} periods={effectivePeriods()} defaultPreset={defaultDrawingPresets()[drawing.name]}
        onSetDefaultPreset={name => setDefaultDrawingPreset(drawing.name, name)} onSave={saveDrawing} onClose={() => setDrawingEditor(null)}/>
      }</Show>
      <Show when={featuresState().header !== false}>
        <PeriodBar locale={props.locale} period={period()} periods={effectivePeriods()} quickPeriods={props.quickPeriods} candleType={candleType()}
          features={featuresState()} headerButtons={customHeaderButtons()}
          headerLeftSlot={props.slots?.headerLeft} headerRightSlot={props.slots?.headerRight} getChartInstance={props.getChartInstance}
          allowSecondCandles={props.allowSecondCandles}
          onPeriodChange={p => { if (replayState().status !== 'idle') stopReplay(); changePeriod(p) }} onCandleTypeChange={changeCandleType}
          onIntervalBuilderClick={() => setIntervalBuilderVisible(true)}
          onIndicatorClick={() => setIndicatorModalVisible(v => !v)}
          onSettingClick={() => setSettingModalVisible(v => !v)}
          onReplayClick={() => replayState().status === 'idle' ? enterReplayPicking() : stopReplay()}
          replayActive={replayState().status !== 'idle'}
          onScreenshotClick={() => { if (widget) setScreenshotUrl(widget.getConvertPictureUrl(true, 'jpeg', props.theme === 'dark' ? '#151517' : '#ffffff')) }}
          symbolLabel={searchAvailable() ? qualifiedSymbolName(symbol()) : ''}
          onSymbolClick={() => openSymbolSearch('symbol')} compareEnabled={searchAvailable()} onCompareClick={() => openSymbolSearch('compare')}
          canUndo={!loadingVisible() && historyState().canUndo} canRedo={!loadingVisible() && historyState().canRedo}
          undoTitle={historyTitle('undo_action', historyState().undoLabel)} redoTitle={historyTitle('redo_action', historyState().redoLabel)}
          onUndo={() => travelHistory('undo')} onRedo={() => travelHistory('redo')}
          onWorkspaces={() => setWorkspaceModalVisible(true)}
          onObjects={() => { cancelDrawing(); setDrawingManagerVisible(v => !v) }} objectsVisible={drawingManagerVisible()}/>
      </Show>
      <div class="klinecharts-pro-content">
        <Show when={workspaceModalVisible()}>
          <WorkspaceModal locale={props.locale} capture={() => [captureWorkspace()]} load={async ws => {
            if (ws.charts.length !== 1) throw new Error('Open multi-chart workspaces in the host workspace manager')
            await applyWorkspace(ws.charts[0])
          }} onClose={() => setWorkspaceModalVisible(false)}/>
        </Show>
        <Show when={drawingManagerVisible() && !loadingVisible()}>
          <DrawingManager locale={props.locale} drawings={drawingItems()} selected={selectedDrawingIds()} canPaste={clipboardAvailable()}
            onSelect={selectObject}
            onSelectGroup={(ids, checked) => selectObjects(checked ? [...new Set([...selectedDrawingIds(), ...ids])] : selectedDrawingIds().filter(id => !ids.includes(id)))}
            onGroup={assignObjectGroup} onBulk={bulkObjects} onReorder={reorderObjects} onCopy={copyObjects} onPaste={pasteObjects}
            onEdit={setDrawingEditor} onToggle={toggleDrawing} onDuplicate={duplicateDrawing} onRemove={removeDrawing} onClose={() => setDrawingManagerVisible(false)}/>
        </Show>
        <Show when={resolvedWatermark()}>
          <div
            class={`klinecharts-pro-watermark${drawingBarVisible() ? ' has-drawing-bar' : ''}`}
            aria-hidden="true"
            style={{ color: resolvedWatermark()!.color, opacity: String(resolvedWatermark()!.opacity) }}
          >
            <span class="watermark-title" style={{ 'font-size': `${resolvedWatermark()!.fontSize}px` }}>{resolvedWatermark()!.text}</span>
            <Show when={resolvedWatermark()!.subtext}><span class="watermark-sub">{resolvedWatermark()!.subtext}</span></Show>
          </div>
        </Show>
        <Show when={quickTradeOpt()}>
          {(() => {
            const bid = () => { const v = quickTradeBid() ?? lastMarketPrice(); return typeof v === 'number' && Number.isFinite(v) ? v : undefined }
            const ask = () => { const v = quickTradeAsk() ?? lastMarketPrice(); return typeof v === 'number' && Number.isFinite(v) ? v : undefined }
            const fmt = (v?: number) => {
              if (v === undefined) return '—'
              if (props.formatters?.formatPrice) {
                try { return props.formatters.formatPrice(v) } catch {}
              }
              return utils.formatPrecision(v, candlePricePrecision)
            }
            const validQty = () => { const n = Number(quickTradeQty()); return Number.isFinite(n) && n > 0 }
            return (
              <div
                class={`klinecharts-pro-quick-trade${drawingBarVisible() ? ' has-drawing-bar' : ''}`}
                style={leftAxisWidth() > 0 ? { left: `${(drawingBarVisible() ? 52 : 0) + leftAxisWidth() + 10}px` } : undefined}
                role="group"
                aria-label="Quick trade"
                onPointerDown={e => e.stopPropagation()}
              >
                <button type="button" class="qt-btn qt-sell" disabled={!validQty() || bid() === undefined} onClick={() => submitQuickTrade('sell')}>
                  <span class="qt-price">{fmt(bid())}</span>
                  <span class="qt-label">SELL</span>
                </button>
                <input
                  type="number"
                  class="qt-qty"
                  min="0"
                  step="any"
                  aria-label="Order quantity"
                  value={quickTradeQty()}
                  onWheel={e => { e.currentTarget.blur(); e.stopPropagation() }}
                  onInput={e => setQuickTradeQty(e.currentTarget.value)}
                />
                <button type="button" class="qt-btn qt-buy" disabled={!validQty() || ask() === undefined} onClick={() => submitQuickTrade('buy')}>
                  <span class="qt-price">{fmt(ask())}</span>
                  <span class="qt-label">BUY</span>
                </button>
              </div>
            )
          })()}
        </Show>
        <Show when={loadingVisible()}>
          <Show when={props.slots?.loadingState} fallback={<Loading/>}>
            {(() => {
              let host: HTMLDivElement | undefined
              createEffect(() => {
                const fn = props.slots?.loadingState
                if (!fn || !host) return
                host.innerHTML = ''
                let cleanup: void | (() => void)
                try { cleanup = fn(host, props.getChartInstance?.()?.getSelection() ?? null) } catch (e) { console.error('loadingState slot failed', e) }
                onCleanup(() => { try { if (typeof cleanup === 'function') cleanup() } catch {}; host && (host.innerHTML = '') })
              })
              return <div ref={el => { host = el }} class="klinecharts-pro-slot-loading" />
            })()}
          </Show>
        </Show>
        <Show when={keyHint().length > 0}><div class="klinecharts-pro-key-hint">{keyHint()}</div></Show>
        <Show when={replayState().status !== 'idle'}>
          <div class="klinecharts-pro-replay-bar" role="toolbar" aria-label={i18n('bar_replay', props.locale)}>
            <Show when={replayState().status === 'picking'} fallback={
              <>
                <button type="button" title={i18n('replay_pick_bar', props.locale)} aria-label={i18n('replay_pick_bar', props.locale)} onClick={enterReplayPicking}>✂</button>
                <button type="button" title={i18n('replay_step_back', props.locale)} aria-label={i18n('replay_step_back', props.locale)} disabled={replayState().cursor <= 0} onClick={stepReplayBackward}>⏮</button>
                <button type="button" class="replay-play" title={i18n(replayState().status === 'playing' ? 'replay_pause' : 'replay_play', props.locale)} aria-label={i18n(replayState().status === 'playing' ? 'replay_pause' : 'replay_play', props.locale)} onClick={toggleReplayPlay}>
                  {replayState().status === 'playing' ? '⏸' : '▶'}
                </button>
                <button type="button" title={i18n('replay_step_forward', props.locale)} aria-label={i18n('replay_step_forward', props.locale)} disabled={replayState().cursor >= replayState().total - 1} onClick={stepReplayForward}>⏭</button>
                <select aria-label={i18n('replay_speed', props.locale)} value={String(replayState().speed)} onChange={e => setReplaySpeed(Number(e.currentTarget.value) as ReplaySpeed)}>
                  {REPLAY_SPEEDS.map(s => <option value={String(s)}>{s}x</option>)}
                </select>
                <span class="replay-progress">{replayState().cursor + 1} / {replayState().total}</span>
                <button type="button" class="replay-exit" title={i18n('replay_exit', props.locale)} aria-label={i18n('replay_exit', props.locale)} onClick={stopReplay}>✕</button>
              </>
            }>
              <span class="replay-prompt">{i18n('replay_pick_prompt', props.locale)}</span>
              <button type="button" class="replay-start-mid" onClick={() => startReplay()}>{i18n('replay_start_mid', props.locale)}</button>
              <button type="button" class="replay-exit" title={i18n('replay_exit', props.locale)} aria-label={i18n('replay_exit', props.locale)} onClick={stopReplay}>✕</button>
            </Show>
          </div>
        </Show>
        <Show when={!loadingVisible() && dataState() !== 'ok'}>
          <Show when={props.slots?.emptyState} fallback={
            <Empty text={i18n(dataState() === 'error' ? 'load_failed' : 'no_data', props.locale)}>
              <Show when={dataState() === 'error'}><Button onClick={() => setRetryTick(t => t + 1)}>{i18n('retry', props.locale)}</Button></Show>
            </Empty>
          }>
            {(() => {
              let host: HTMLDivElement | undefined
              createEffect(() => {
                const fn = props.slots?.emptyState
                if (!fn || !host) return
                host.innerHTML = ''
                let cleanup: void | (() => void)
                try {
                  cleanup = fn(host, {
                    selection: props.getChartInstance?.()?.getSelection() ?? null,
                    error: dataState() === 'error',
                    retry: () => setRetryTick(t => t + 1)
                  })
                } catch (e) { console.error('emptyState slot failed', e) }
                onCleanup(() => { try { if (typeof cleanup === 'function') cleanup() } catch {}; host && (host.innerHTML = '') })
              })
              return <div ref={el => { host = el }} class="klinecharts-pro-slot-empty" />
            })()}
          </Show>
        </Show>
        <Show when={featuresState().drawingBar !== false}>
          <div class="klinecharts-pro-drawing-toggle" role="button" tabIndex={0} aria-expanded={drawingBarVisible()}
            classList={{ 'is-open': drawingBarVisible() }} title={drawingBarVisible() ? 'Hide Drawings Toolbar' : 'Show Drawings Toolbar'}
            onKeyDown={keyClick} onClick={() => { startTransition(() => setDrawingBarVisible(!drawingBarVisible())).catch(() => {}) }}>
            <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
        </Show>
        <Show when={drawingBarVisible()}>
          <DrawingBar locale={props.locale} favorites={toolbarFavorites()} catalog={props.catalog?.drawings} onToggleFavorite={toggleToolbarFavorite}
            activeName={activeTool()} cursorMode={cursorMode()} continuous={continuousDrawing()}
            onCursorModeChange={changeCursorMode} onContinuousChange={setContinuousDrawing} onDrawingItemClick={createDrawing}
            onModeChange={mode => mutateDrawings(() => { widget?.overrideOverlay({ groupId: DRAWING_GROUP_ID, mode: mode as OverlayMode }) })}
            onLockChange={lock => mutateDrawings(() => { widget?.overrideOverlay({ groupId: DRAWING_GROUP_ID, lock }) })}
            onVisibleChange={visible => mutateDrawings(() => { widget?.overrideOverlay({ groupId: DRAWING_GROUP_ID, visible }) })}
            onRemoveClick={groupId => mutateDrawings(() => { widget?.removeOverlay({ groupId }) })}/>
        </Show>
        <div ref={widgetRef} class='klinecharts-pro-widget' tabIndex={0}
          onPointerDown={() => widgetRef?.focus({ preventScroll: true })} data-drawing-bar-visible={drawingBarVisible()}/>
        <Show when={historyPagingError() || recoveryError()}>
          <div class="klinecharts-pro-data-retry" role="status">
            <span>{i18n(historyPagingError() ? 'history_page_error' : 'recovery_error', props.locale)}</span>
            <button type="button" onClick={() => { if (historyPagingError()) { setHistoryPagingError(false); void loadOlderPage() } else void recoverData() }}>{i18n('retry', props.locale)}</button>
            <Show when={recoveryError()}><button type="button" onClick={() => setRetryTick(t => t + 1)}>{i18n('reload_candles', props.locale)}</button></Show>
          </div>
        </Show>
        <div ref={chartActionsRef} class="klinecharts-pro-chart-actions">
          <span class="chart-action" role="button" tabIndex={0} aria-label={i18n('reset_chart', props.locale)} title={i18n('reset_chart', props.locale)} onKeyDown={keyClick} onClick={resetChart}>
            <svg viewBox="0 0 20 20">
              <path d="M10 3.5a6.5 6.5 0 1 0 6.29 8.14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
              <path d="M10 1.2v4.6l3.2-2.3z" stroke="none"/>
            </svg>
          </span>
          <span class="chart-action" role="button" tabIndex={0} aria-label={i18n('timezone', props.locale)} title={i18n('timezone', props.locale)} onKeyDown={keyClick} onClick={() => setTimezoneModalVisible(v => !v)}>
            <svg viewBox="0 0 20 20">
              <path d="M18.5446,9.09091C18.3333,6.61616,17.2887,4.31818,15.5751,2.63889C13.8498,0.94697,11.6197,0,9.28404,0C8.02817,0,6.81925,0.265151,5.66901,0.782828C5.65728,0.782828,5.65728,0.795454,5.64554,0.795454C5.6338,0.795454,5.6338,0.808081,5.62207,0.808081C4.53052,1.31313,3.55634,2.0202,2.71127,2.92929C1.85446,3.85101,1.18545,4.91162,0.715963,6.11111C0.246479,7.33586,0,8.64899,0,10C0,10.8712,0.105634,11.7172,0.305164,12.5379C0.305164,12.5631,0.316901,12.5884,0.328638,12.6136C0.739437,14.2298,1.51408,15.7197,2.62911,16.9571C4.07277,18.548,5.92723,19.5581,7.93427,19.8737C7.95775,19.8737,7.96948,19.8864,7.99296,19.8864C8.3216,19.9369,8.66197,19.9747,9.00235,19.9747L9.21362,19.9747C9.61268,19.9747,10.3756,19.9369,11.0094,19.697C11.1737,19.6338,11.3028,19.5076,11.3732,19.3434C11.4437,19.1793,11.4554,18.9899,11.3967,18.8131C11.3028,18.5354,11.0563,18.346,10.7864,18.346C10.716,18.346,10.6338,18.3586,10.5634,18.3838C10.0939,18.5606,9.46009,18.5859,9.20188,18.5859L9.09624,18.5859C9.20188,18.2702,9.23709,17.9167,9.15493,17.5505C9.00235,16.8939,8.50939,16.3384,7.58216,15.7955L7.19484,15.5682C6.57277,15.2146,6.23239,15.0253,6.03286,14.7348C5.83333,14.4444,5.69249,13.9899,5.51643,12.9798C5.38732,12.298,5.04695,11.7677,4.50704,11.4646C4.14319,11.2626,3.70892,11.149,3.19249,11.149C2.82864,11.149,2.42958,11.1995,2.00704,11.3005C1.79578,11.351,1.59624,11.4141,1.42019,11.4646C1.33803,10.9848,1.30282,10.4798,1.30282,9.97475C1.30282,6.93182,2.76995,4.26768,4.98826,2.72727C5,3.00505,5.05869,3.29545,5.17606,3.57323C5.48122,4.26768,6.10329,4.7096,7.01878,4.89899C7.06573,4.91162,7.10094,4.91162,7.13615,4.91162L7.1831,4.91162C7.26526,4.91162,7.57042,4.92424,7.88732,5.0505C8.3216,5.2399,8.56808,5.55555,8.65023,6.04798C8.84977,7.61364,9.07277,10.4293,8.79108,11.3384C8.76761,11.4141,8.75587,11.4899,8.75587,11.5657C8.75587,11.9444,9.0493,12.2601,9.40141,12.2601C9.57747,12.2601,9.74179,12.1843,9.85915,12.0581C9.97653,11.9318,12.6174,9.05303,13.3216,8.09343C13.4038,7.97979,13.4859,7.87878,13.5798,7.76515C13.9202,7.33586,14.2723,6.90656,14.4014,6.26262C14.554,5.56818,14.4014,4.79798,13.9437,3.85101C13.615,3.16919,13.5563,2.86616,13.5446,2.75252C13.5563,2.7399,13.5798,2.72727,13.6033,2.71464C15.6221,4.10353,17.0188,6.43939,17.2535,9.19192C17.2887,9.55808,17.5587,9.82323,17.8991,9.82323L17.9577,9.82323C18.3099,9.8106,18.5681,9.48232,18.5446,9.09091ZM3.19249,12.5631C3.48592,12.5631,3.72066,12.6136,3.89671,12.7146C4.08451,12.8283,4.19014,12.9924,4.23709,13.2702C4.43662,14.3434,4.61268,15.0631,5,15.6061C5.37559,16.1364,5.85681,16.4015,6.58451,16.8182L6.60798,16.8308C6.71362,16.8939,6.84272,16.9571,6.96009,17.0328C7.69953,17.4621,7.86385,17.7525,7.89906,17.8914C7.93427,18.0303,7.85211,18.2323,7.74648,18.4343C4.91784,17.8535,2.65258,15.6944,1.73709,12.8283C2.15962,12.702,2.71127,12.5631,3.19249,12.5631ZM12.7934,4.5202C13.4272,5.83333,13.1455,6.18687,12.5822,6.89394C12.4883,7.00758,12.3944,7.12121,12.3005,7.24747C11.9484,7.72727,11.0211,8.77525,10.2113,9.68434C10.2113,9.24242,10.1878,8.73737,10.1526,8.19444C10.0704,6.95707,9.92958,5.90909,9.92958,5.87121L9.92958,5.83333C9.75352,4.83586,9.20188,4.11616,8.3216,3.76263C7.82864,3.56061,7.37089,3.53535,7.19484,3.53535C6.73709,3.43434,6.4554,3.24495,6.33803,2.99242C6.19718,2.68939,6.29108,2.24747,6.38498,1.9697C7.28873,1.59091,8.26291,1.37626,9.28404,1.37626C10.3873,1.37626,11.4437,1.61616,12.4061,2.04545C12.3357,2.18434,12.277,2.34848,12.2535,2.5505C12.2066,3.04293,12.3709,3.64899,12.7934,4.5202Z"/>
              <path d="M15.22299772857666,9.722223632261718C12.59389772857666,9.722223632261718,10.44600772857666,12.020201374511718,10.44600772857666,14.861111374511719C10.44600772857666,17.70202137451172,12.58215772857666,20.000021374511718,15.223007728576661,20.000021374511718C17.86384772857666,20.000021374511718,19.99999772857666,17.70202137451172,19.99999772857666,14.861111374511719C19.99999772857666,12.020201374511718,17.85211772857666,9.72222212709572,15.22299772857666,9.722223632261718ZM15.22299772857666,18.598491374511717C13.30985772857666,18.598491374511717,11.737087728576661,16.91919137451172,11.737087728576661,14.848481374511719C11.737087728576661,12.777781374511719,13.29811772857666,11.098491374511719,15.22299772857666,11.098491374511719C17.14787772857666,11.098491374511719,18.708917728576658,12.777781374511719,18.708917728576658,14.848481374511719C18.708917728576658,16.91919137451172,17.13614772857666,18.59848137451172,15.22299772857666,18.598491374511717Z"/>
              <path d="M15.692486288146974,15.050496970825195L15.692486288146974,12.676760970825196C15.692486288146974,12.297972970825196,15.399058288146973,11.982316970825195,15.046945288146972,11.982316970825195C14.694833288146972,11.982316970825195,14.401406288146973,12.297972970825196,14.401406288146973,12.676760970825196L14.401406288146973,15.340896970825195C14.401406288146973,15.530296970825194,14.471829288146973,15.694436970825196,14.589200288146973,15.833326970825196L15.751176288146972,17.095956970825195C15.868546288146973,17.222216970825194,16.032866288146973,17.297976970825196,16.208916288146973,17.297976970825196C16.384976288146973,17.297976970825196,16.537556288146973,17.222216970825194,16.666666288146974,17.095956970825195C16.78403628814697,16.969686970825194,16.854456288146974,16.792916970825196,16.854456288146974,16.603526970825193C16.854456288146974,16.414136970825197,16.78403628814697,16.237366970825196,16.666666288146974,16.111106970825197L15.692486288146974,15.050496970825195Z"/>
            </svg>
          </span>
        </div>
        <Show when={contextMenu().visible}>
          <div ref={contextMenuRef} class="klinecharts-pro-context-menu"
            style={{ left: `${contextMenu().x}px`, top: `${contextMenu().y}px` }}
            onContextMenu={e => e.preventDefault()}>
            <span class="context-menu-item" onClick={resetChart}>{i18n('reset_chart', props.locale)}</span>
            <Show when={contextMenu().price !== ''}>
              <span class="context-menu-item" onClick={copyPrice}>
                <span>{i18n('copy_price', props.locale)}</span>
                <span class="context-menu-item-value">{contextMenu().price}</span>
              </span>
            </Show>
            <span class="context-menu-item" onClick={() => { closeContextMenu(); setGoToDateVisible(true) }}>{i18n('go_to_date', props.locale)}</span>
            <span class="context-menu-item" onClick={exportVisibleCsv}>{i18n('export_csv', props.locale)}</span>
            <span class="context-menu-item" role="menuitemcheckbox" aria-checked={barCountdownVisible()} onClick={toggleBarCountdown}>
              <span>{i18n('bar_countdown', props.locale)}</span>
              <span class="context-menu-item-value">{barCountdownVisible() ? '✓' : ''}</span>
            </span>
            <span class="context-menu-item" role="menuitemcheckbox" aria-checked={performanceMode()} onClick={togglePerformanceMode}>
              <span>{i18n('performance_mode', props.locale)}</span>
              <span class="context-menu-item-value">{performanceMode() ? '✓' : ''}</span>
            </span>
            <For each={contextMenu().customItems}>{item => (
              <>
                <Show when={item.separatorBefore}><div class="context-menu-sep" role="separator" /></Show>
                <span
                  class={`context-menu-item${item.disabled ? ' is-disabled' : ''}`}
                  onClick={() => {
                    if (item.disabled) return
                    setContextMenu({ visible: false, x: 0, y: 0, price: '', customItems: [] })
                    try { item.onClick() } catch (err) { console.error('Context menu item onClick failed', err) }
                  }}
                >
                  <span>{item.label}</span>
                  <Show when={item.value}><span class="context-menu-item-value">{item.value}</span></Show>
                </span>
              </>
            )}</For>
          </div>
        </Show>
      </div>
    </>
  )
}

export default ChartProComponent
