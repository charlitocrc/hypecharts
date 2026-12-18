import { registerIndicator, registerOverlay, setMaxPixelRatio } from 'klinecharts'
import overlays from './extension'
import indicators from './indicator'
import KLineChartPro from './KLineChartPro'
import { createChartGrid, createChartSyncGroup } from './multiChart'
import { load } from './i18n'
import { aggregateBars, parsePeriodText, periodText } from './aggregate'
import './index.less'

overlays.forEach(registerOverlay)
indicators.forEach(registerIndicator)

export { KLineChartPro, createChartSyncGroup, createChartGrid, aggregateBars, parsePeriodText, periodText, setMaxPixelRatio, load as loadLocales }
export { registerTheme, unregisterTheme, getTheme, getThemes, resolveTheme, subscribeThemes, themeToCssVars, themeToCanvasStyles } from './theme'
export { ChartSelectionError } from './selection'
export { createWorkspaceStore, toChartWorkspace, toNamedWorkspace } from './workspace'
export * from './datafeeds'
export type { BaseTheme, ThemeColors, ThemeDefinition, RegisteredTheme } from './theme'
export type { ChartSyncGroup, ChartSyncGroupOptions, ChartGrid, ChartGridOptions, ChartGridSizes } from './multiChart'
export type {
  Datafeed, SymbolInfo, Period, DatafeedSubscribeCallback, ChartProOptions, ChartPro, ChartSelection,
  DatafeedConfiguration, DatafeedExchange, DatafeedSymbolType, SymbolSearchFilters, SymbolSearchResult,
  SymbolResolveError, SymbolResolveErrorCode, ChartSelectionRequest, ChartSelectionOptions, ChartSelectionErrorCode,
  ChartDiagnostic, ChartDiagnosticCode
} from './types'
export type { KLineData, Chart, Styles, DeepPartial, Nullable } from 'klinecharts'
export type { ChartWorkspaceState, NamedWorkspace } from './workspace'
export type { ConnectionEvent } from './dataRecovery'
