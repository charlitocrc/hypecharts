import { registerIndicator, registerOverlay, setMaxPixelRatio } from 'klinecharts'
import overlays from './extension'
import tradingLine from './extension/tradingLine'
import chartMark from './extension/chartMark'
import sessionLayer from './extension/sessionLayer'
import indicators from './indicator'
import KLineChartPro from './KLineChartPro'
import { createChartGrid, createChartSyncGroup } from './multiChart'
import { load } from './i18n'
import { aggregateBars, parsePeriodText, periodText } from './aggregate'
import './index.less'

overlays.forEach(registerOverlay)
registerOverlay(tradingLine)
registerOverlay(chartMark)
registerOverlay(sessionLayer)
indicators.forEach(registerIndicator)

export {
  KLineChartPro, KLineChartPro as HypeChart,
  createChartSyncGroup, createChartGrid, aggregateBars, parsePeriodText, periodText, setMaxPixelRatio,
  load as loadLocales, registerIndicator, registerOverlay
}
export { registerTheme, unregisterTheme, getTheme, getThemes, resolveTheme, subscribeThemes, themeToCssVars, themeToCanvasStyles } from './theme'
export { ReplayController, REPLAY_SPEEDS, replayIntervalMs } from './replay'
export { ChartSelectionError } from './selection'
export { createWorkspaceStore, toChartWorkspace, toNamedWorkspace } from './workspace'
export { setStorageAdapter, getStorageAdapter, createMemoryStorage, resolveStorageAdapter, createScopedStorage, type ChartStorageAdapter, type ChartStorageOption } from './persist'
export { defineHypeChartElement, type HypeChartElementInstance } from './webComponent'
export { ChartPluginManager, type ChartPlugin, type ChartPluginContext, type ChartContextMenuProvider } from './plugins'
export { resolveIndicatorCatalog, resolveDrawingGroupTools, registerCatalogTemplates, type ChartCatalogConfig, type ChartCatalogFilter, type CustomIndicatorEntry, type CustomDrawingEntry, type ResolvedIndicatorCatalog } from './catalog'
export { ALERTS_GROUP_ID, AlertsOverlayController, formatAlertBadge, type ChartAlert, type AlertMoveEvent, type AlertDeleteEvent } from './alerts'
export { CustomSeriesController, alignSeriesToBars, type ChartSeriesType, type ChartSeriesPoint, type ChartSeriesOptions, type ChartSeriesHandle } from './series'
export { matchesCombo, DEFAULT_SHORTCUT_BINDINGS } from './shortcuts'
export * from './datafeeds'
export type { BaseTheme, ThemeColors, ThemeTypography, ThemeRadius, ThemeDensity, ThemeDefinition, RegisteredTheme } from './theme'
export type { ReplayState, ReplaySpeed, ReplayStatus } from './replay'
export type { ChartSyncGroup, ChartSyncGroupOptions, ChartGrid, ChartGridOptions, ChartGridSizes } from './multiChart'
export type {
  Datafeed, BuiltinExchange, SymbolInfo, Period, DatafeedSubscribeCallback,
  ChartProOptions, ChartProOptions as HypeChartOptions,
  ChartPro, ChartPro as HypeChartInstance,
  ChartSelection, ChartFeatures, ChartHeaderButton, ChartContextMenuItem, ChartContextMenuContext,
  ChartWatermarkConfig, ChartWatermarkOptions, ChartCustomFormatters, ChartLegendItem, ChartLegendContext,
  ChartSlotRenderer, ChartSlots, ShortcutAction, ChartCustomShortcut, ChartShortcutsConfig, ChartVisibleRangeInput, PriceAxisPosition,
  QuickTradeOptions, QuickTradeOrderRequest, QuickTradeQuote, AddIndicatorOptions, ChartIndicatorInfo, ScreenshotOptions,
  DatafeedConfiguration, DatafeedExchange, DatafeedSymbolType, SymbolSearchFilters, SymbolSearchResult,
  SymbolResolveError, SymbolResolveErrorCode, ChartSelectionRequest, ChartSelectionOptions, ChartSelectionErrorCode,
  ChartDiagnostic, ChartDiagnosticCode
} from './types'
export { TRADING_GROUP_ID, TradingOverlayController, formatOrderBadge, formatPositionBadge } from './trading'
export { MARKS_GROUP_ID, SHAPES_GROUP_ID, MarksAndShapesController } from './marks'
export { SESSION_GROUP_ID, computeSessionOverlay, isExtendedHoursBar, type ChartSessionsConfig, type ChartSessionWindow, type ComputedSessionOverlay } from './sessions'
export { STUDY_SOURCE_PREFIX, isStudySource, formatStudySource, parseStudySource, buildStudySourceBars, listAvailableStudySources, type ParsedStudySource, type StudySourceOption } from './indicator/studySource'
export {
  lexPine, parsePine, compilePineScript, executePineScript,
  createPineIndicatorTemplate, registerPineIndicator, PineError,
  PineStrategyBroker, PineDrawingStore, PineCollectionStore, PineLiveSession, parsePineTimeframe, extractPineSymbols
} from './pine'
export type {
  PinePhase, SourceLoc, CompiledPineScript, PineScriptMeta, PineStrategyConfig, PineInputDef, PineInputType,
  PineObject, PineEnumValue, PineLocalSymbols, PineLogEntry,
  PinePlotOutput, PinePlotStyle, PineHlineOutput, PineHlineStyle, PineFillOutput,
  PineBgColorOutput, PinePlotShapeOutput, PineShapeLocation, PineAlertConditionOutput,
  PineLineObject, PineBoxObject, PineLabelObject, PineTableCell, PineTableObject,
  PineStrategyTrade, PineStrategyMarker, PineStrategyMetrics, PineStrategyReport,
  PineDiagnostic, PineRunOptions, PineExecutionResult, PineTemplateOptions
} from './pine'
export type { ChartOrder, ChartPosition, OrderMoveEvent, OrderCancelEvent, PositionCloseEvent, PositionReverseEvent, BeforeOrderMoveHook } from './trading'
export type { ChartMark, ChartShapePoint, ChartShapeOptions, ChartShapeRecord } from './marks'
export type { ChartEventMap, ChartEventName, ChartEventListener, ChartCrosshairEvent, ChartVisibleRangeEvent, ChartPointerEvent, ChartBarUpdateEvent, ChartHistoryLoadedEvent, ChartIndicatorChangeEvent } from './events'
export type { ChartType } from './chartType'
export type { KLineData, Chart, Styles, DeepPartial, Nullable, IndicatorTemplate, OverlayTemplate, Indicator, Overlay } from 'klinecharts'
export type { ChartWorkspaceState, NamedWorkspace } from './workspace'
export type { ConnectionEvent } from './dataRecovery'
