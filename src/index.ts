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
export { setStorageAdapter, getStorageAdapter, createMemoryStorage, type ChartStorageAdapter, type ChartStorageOption } from './persist'
export { defineHypeChartElement, type HypeChartElementInstance } from './webComponent'
export * from './datafeeds'
export type { BaseTheme, ThemeColors, ThemeDefinition, RegisteredTheme } from './theme'
export type { ReplayState, ReplaySpeed, ReplayStatus } from './replay'
export type { ChartSyncGroup, ChartSyncGroupOptions, ChartGrid, ChartGridOptions, ChartGridSizes } from './multiChart'
export type {
  Datafeed, BuiltinExchange, SymbolInfo, Period, DatafeedSubscribeCallback,
  ChartProOptions, ChartProOptions as HypeChartOptions,
  ChartPro, ChartPro as HypeChartInstance,
  ChartSelection, ChartFeatures, ChartHeaderButton, ChartContextMenuItem, ChartContextMenuContext,
  ChartWatermarkConfig, ChartWatermarkOptions, ChartCustomFormatters, PriceAxisPosition,
  QuickTradeOptions, QuickTradeOrderRequest, QuickTradeQuote, AddIndicatorOptions, ChartIndicatorInfo, ScreenshotOptions,
  DatafeedConfiguration, DatafeedExchange, DatafeedSymbolType, SymbolSearchFilters, SymbolSearchResult,
  SymbolResolveError, SymbolResolveErrorCode, ChartSelectionRequest, ChartSelectionOptions, ChartSelectionErrorCode,
  ChartDiagnostic, ChartDiagnosticCode
} from './types'
export { TRADING_GROUP_ID, TradingOverlayController, formatOrderBadge, formatPositionBadge } from './trading'
export { MARKS_GROUP_ID, SHAPES_GROUP_ID, MarksAndShapesController } from './marks'
export { SESSION_GROUP_ID, computeSessionOverlay, isExtendedHoursBar, type ChartSessionsConfig, type ChartSessionWindow, type ComputedSessionOverlay } from './sessions'
export { STUDY_SOURCE_PREFIX, isStudySource, formatStudySource, parseStudySource, buildStudySourceBars, listAvailableStudySources, type ParsedStudySource, type StudySourceOption } from './indicator/studySource'
export type { ChartOrder, ChartPosition, OrderMoveEvent, OrderCancelEvent } from './trading'
export type { ChartMark, ChartShapePoint, ChartShapeOptions } from './marks'
export type { ChartEventMap, ChartEventName, ChartEventListener, ChartCrosshairEvent, ChartVisibleRangeEvent } from './events'
export type { ChartType } from './chartType'
export type { KLineData, Chart, Styles, DeepPartial, Nullable, IndicatorTemplate, OverlayTemplate, Indicator, Overlay } from 'klinecharts'
export type { ChartWorkspaceState, NamedWorkspace } from './workspace'
export type { ConnectionEvent } from './dataRecovery'
