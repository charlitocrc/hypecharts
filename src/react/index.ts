import {
  createElement,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject
} from 'react'
import type { Chart, DeepPartial, Nullable, Styles } from 'klinecharts'
import type { AlertDeleteEvent, AlertMoveEvent, ChartAlert } from '../alerts'
import type { ChartType } from '../chartType'
import type {
  ChartBarUpdateEvent,
  ChartCrosshairEvent,
  ChartHistoryLoadedEvent,
  ChartIndicatorChangeEvent,
  ChartPointerEvent,
  ChartVisibleRangeEvent
} from '../events'
import type { ChartMark } from '../marks'
import type { StoredDrawing } from '../persist'
import type { ReplayState } from '../replay'
import type { ThemeDefinition } from '../theme'
import type {
  ChartOrder,
  ChartPosition,
  OrderCancelEvent,
  OrderMoveEvent,
  PositionCloseEvent,
  PositionReverseEvent
} from '../trading'
import type {
  ChartPro,
  ChartProOptions,
  ChartSelection,
  Period,
  SymbolInfo
} from '../types'

export interface HypeChartProps extends Omit<ChartProOptions, 'container'> {
  className?: string
  style?: CSSProperties
  /** Declaratively sync host-owned orders */
  orders?: ChartOrder[]
  /** Declaratively sync host-owned positions */
  positions?: ChartPosition[]
  /** Declaratively sync host-owned price alerts */
  alerts?: ChartAlert[]
  /** Declaratively sync host-owned candle marks */
  marks?: ChartMark[]
  /** Declaratively control chart style / candle type */
  chartType?: ChartType
  onReady?: (chart: ChartPro) => void
  onSelectionChange?: (selection: ChartSelection) => void
  onThemeChange?: (theme: string) => void
  onDrawingsChange?: (drawings: StoredDrawing[]) => void
  onCrosshair?: (event: ChartCrosshairEvent) => void
  onVisibleRange?: (event: ChartVisibleRangeEvent) => void
  onClick?: (event: ChartPointerEvent) => void
  onDoubleClick?: (event: ChartPointerEvent) => void
  onBarUpdate?: (event: ChartBarUpdateEvent) => void
  onHistoryLoaded?: (event: ChartHistoryLoadedEvent) => void
  onIndicatorChange?: (event: ChartIndicatorChangeEvent) => void
  onChartTypeChange?: (type: ChartType) => void
  onReplayChange?: (state: ReplayState) => void
  onOrderMove?: (event: OrderMoveEvent) => void
  onOrderCancel?: (event: OrderCancelEvent) => void
  onPositionClose?: (event: PositionCloseEvent) => void
  onPositionReverse?: (event: PositionReverseEvent) => void
  onAlertMove?: (event: AlertMoveEvent) => void
  onAlertDelete?: (event: AlertDeleteEvent) => void
}

export interface HypeChartRef {
  getInstance: () => ChartPro | null
  getChart: () => Nullable<Chart>
}

export interface UseHypeChartResult {
  ref: MutableRefObject<HypeChartRef | null>
  chart: ChartPro | null
  ready: boolean
  onReady: (instance: ChartPro) => void
}

/**
 * Convenience React hook for obtaining a reactive `ChartPro` handle alongside
 * `<HypeChart ref={ref} onReady={onReady} />`.
 */
export function useHypeChart (): UseHypeChartResult {
  const ref = useRef<HypeChartRef | null>(null)
  const [chart, setChart] = useState<ChartPro | null>(null)
  const onReady = useCallback((instance: ChartPro) => {
    setChart(instance)
    instance.subscribeDispose(() => {
      setChart(cur => cur === instance ? null : cur)
    })
  }, [])
  return { ref, chart, ready: chart !== null, onReady }
}

const symbolKey = (s?: SymbolInfo | string): string =>
  !s ? '' : typeof s === 'string' ? s : `${s.exchange ?? ''}:${s.ticker}`

const periodKey = (p?: Period | string): string =>
  !p ? '' : typeof p === 'string' ? p : `${p.multiplier}:${p.timespan}:${p.text}`

const themeKey = (t?: string | ThemeDefinition): string =>
  typeof t === 'string' ? t : t ? JSON.stringify(t) : ''

/**
 * React wrapper for HypeChart. SSR-safe and React StrictMode compatible.
 * Reactive updates to `symbol`, `period`, `theme`, `locale`, `timezone`,
 * `styles`, `features`, `orders`, `positions`, `alerts`, `marks`, and
 * `chartType` are applied in-place without recreating the chart instance.
 */
export const HypeChart = forwardRef<HypeChartRef, HypeChartProps>(function HypeChart (props, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const instanceRef = useRef<ChartPro | null>(null)
  const mountedRef = useRef(false)

  const callbacksRef = useRef({
    onReady: props.onReady,
    onSelectionChange: props.onSelectionChange,
    onThemeChange: props.onThemeChange,
    onDrawingsChange: props.onDrawingsChange,
    onCrosshair: props.onCrosshair,
    onVisibleRange: props.onVisibleRange,
    onClick: props.onClick,
    onDoubleClick: props.onDoubleClick,
    onBarUpdate: props.onBarUpdate,
    onHistoryLoaded: props.onHistoryLoaded,
    onIndicatorChange: props.onIndicatorChange,
    onChartTypeChange: props.onChartTypeChange,
    onReplayChange: props.onReplayChange,
    onOrderMove: props.onOrderMove,
    onOrderCancel: props.onOrderCancel,
    onPositionClose: props.onPositionClose,
    onPositionReverse: props.onPositionReverse,
    onAlertMove: props.onAlertMove,
    onAlertDelete: props.onAlertDelete,
    onContextMenu: props.onContextMenu,
    formatters: props.formatters,
    beforeOrderMove: props.beforeOrderMove,
    onQuickTradeOrder: props.quickTrade?.onOrder
  })
  callbacksRef.current = {
    onReady: props.onReady,
    onSelectionChange: props.onSelectionChange,
    onThemeChange: props.onThemeChange,
    onDrawingsChange: props.onDrawingsChange,
    onCrosshair: props.onCrosshair,
    onVisibleRange: props.onVisibleRange,
    onClick: props.onClick,
    onDoubleClick: props.onDoubleClick,
    onBarUpdate: props.onBarUpdate,
    onHistoryLoaded: props.onHistoryLoaded,
    onIndicatorChange: props.onIndicatorChange,
    onChartTypeChange: props.onChartTypeChange,
    onReplayChange: props.onReplayChange,
    onOrderMove: props.onOrderMove,
    onOrderCancel: props.onOrderCancel,
    onPositionClose: props.onPositionClose,
    onPositionReverse: props.onPositionReverse,
    onAlertMove: props.onAlertMove,
    onAlertDelete: props.onAlertDelete,
    onContextMenu: props.onContextMenu,
    formatters: props.formatters,
    beforeOrderMove: props.beforeOrderMove,
    onQuickTradeOrder: props.quickTrade?.onOrder
  }

  useImperativeHandle(ref, () => ({
    getInstance: () => instanceRef.current,
    getChart: () => instanceRef.current?.getChart() ?? null
  }), [])

  const initialSymbolKey = useRef(symbolKey(props.symbol))
  const initialPeriodKey = useRef(periodKey(props.period))
  const initialThemeKey = useRef(themeKey(props.theme))
  const initialLocale = useRef(props.locale)
  const initialTimezone = useRef(props.timezone)
  const initialStyles = useRef<DeepPartial<Styles> | undefined>(props.styles)
  const initialFeaturesKey = useRef(props.features ? JSON.stringify(props.features) : '')
  const initialSessionsKey = useRef(props.sessions ? JSON.stringify(props.sessions) : '')
  const initialPriceAxisPosition = useRef(props.priceAxisPosition)
  const quickTradeEnabledRef = useRef(!!props.quickTrade)
  const quickTradeDefaultQtyRef = useRef(props.quickTrade?.defaultQuantity)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    let cancelled = false
    let cleanup: (() => void) | null = null

    void import('../KLineChartPro').then(mod => {
      if (cancelled || !containerRef.current) return
      const Ctor = (mod as unknown as { KLineChartPro?: typeof mod.default; default?: typeof mod.default }).KLineChartPro ?? mod.default
      if (!Ctor) return

      const chart = new Ctor({
        container: el,
        symbol: props.symbol,
        period: props.period,
        datafeed: props.datafeed,
        data: props.data,
        exchange: props.exchange,
        theme: props.theme,
        styles: props.styles,
        locale: props.locale,
        timezone: props.timezone,
        drawingBarVisible: props.drawingBarVisible,
        features: props.features,
        headerButtons: props.headerButtons,
        storage: props.storage,
        storageKeyPrefix: props.storageKeyPrefix,
        watermark: props.watermark,
        sessions: props.sessions,
        allowSecondCandles: props.allowSecondCandles,
        priceAxisPosition: props.priceAxisPosition,
        slots: props.slots,
        catalog: props.catalog,
        shortcuts: props.shortcuts,
        plugins: props.plugins,
        beforeOrderMove: props.beforeOrderMove ? evt => callbacksRef.current.beforeOrderMove?.(evt) : undefined,
        quickTrade: props.quickTrade ? {
          defaultQuantity: props.quickTrade.defaultQuantity,
          bid: props.quickTrade.bid,
          ask: props.quickTrade.ask,
          onOrder: ord => callbacksRef.current.onQuickTradeOrder?.(ord)
        } : undefined,
        formatters: props.formatters ? {
          ...(props.formatters.formatDate ? { formatDate: (ts, type) => callbacksRef.current.formatters!.formatDate!(ts, type) } : {}),
          ...(props.formatters.formatBigNumber ? { formatBigNumber: v => callbacksRef.current.formatters!.formatBigNumber!(v) } : {}),
          ...(props.formatters.formatPrice ? { formatPrice: p => callbacksRef.current.formatters!.formatPrice!(p) } : {}),
          ...(props.formatters.formatLegend ? { formatLegend: ctx => callbacksRef.current.formatters!.formatLegend!(ctx) } : {})
        } : undefined,
        onContextMenu: props.onContextMenu ? ctx => callbacksRef.current.onContextMenu?.(ctx) : undefined,
        periods: props.periods,
        quickPeriods: props.quickPeriods,
        mainIndicators: props.mainIndicators,
        subIndicators: props.subIndicators,
        onSymbolResolveError: props.onSymbolResolveError,
        onDiagnostic: props.onDiagnostic
      })
      instanceRef.current = chart
      mountedRef.current = true

      initialSymbolKey.current = symbolKey(props.symbol)
      initialPeriodKey.current = periodKey(props.period)
      initialThemeKey.current = themeKey(props.theme)
      initialLocale.current = props.locale
      initialTimezone.current = props.timezone
      initialStyles.current = props.styles
      initialFeaturesKey.current = props.features ? JSON.stringify(props.features) : ''

      if (props.chartType) chart.setChartType(props.chartType)
      if (props.orders) chart.setOrders(props.orders)
      if (props.positions) chart.setPositions(props.positions)
      if (props.alerts) chart.setAlerts(props.alerts)
      if (props.marks) chart.setMarks(props.marks)

      const unsubs: Array<() => void> = [
        chart.subscribeSelectionChange(s => callbacksRef.current.onSelectionChange?.(s)),
        chart.subscribeThemeChange(t => callbacksRef.current.onThemeChange?.(t)),
        chart.subscribeDrawingsChange(d => callbacksRef.current.onDrawingsChange?.(d)),
        chart.on('barUpdate', e => callbacksRef.current.onBarUpdate?.(e)),
        chart.on('historyLoaded', e => callbacksRef.current.onHistoryLoaded?.(e)),
        chart.on('indicatorChange', e => callbacksRef.current.onIndicatorChange?.(e)),
        chart.on('chartTypeChange', t => callbacksRef.current.onChartTypeChange?.(t)),
        chart.on('replay', s => callbacksRef.current.onReplayChange?.(s)),
        chart.on('orderMove', e => callbacksRef.current.onOrderMove?.(e)),
        chart.on('orderCancel', e => callbacksRef.current.onOrderCancel?.(e)),
        chart.on('positionClose', e => callbacksRef.current.onPositionClose?.(e)),
        chart.on('positionReverse', e => callbacksRef.current.onPositionReverse?.(e)),
        chart.on('alertMove', e => callbacksRef.current.onAlertMove?.(e)),
        chart.on('alertDelete', e => callbacksRef.current.onAlertDelete?.(e))
      ]
      if (props.onCrosshair) unsubs.push(chart.on('crosshair', e => callbacksRef.current.onCrosshair?.(e)))
      if (props.onVisibleRange) unsubs.push(chart.on('visibleRange', e => callbacksRef.current.onVisibleRange?.(e)))
      if (props.onClick) unsubs.push(chart.on('click', e => callbacksRef.current.onClick?.(e)))
      if (props.onDoubleClick) unsubs.push(chart.on('doubleClick', e => callbacksRef.current.onDoubleClick?.(e)))

      callbacksRef.current.onReady?.(chart)

      cleanup = () => {
        mountedRef.current = false
        for (const fn of unsubs) fn()
        chart.dispose()
        instanceRef.current = null
      }
    })

    return () => {
      cancelled = true
      cleanup?.()
    }
    // Mount once per data source; other props sync reactively below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.datafeed, props.data, props.exchange])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current) return
    const nextSym = symbolKey(props.symbol)
    const nextPer = periodKey(props.period)
    if (nextSym !== initialSymbolKey.current || nextPer !== initialPeriodKey.current) {
      initialSymbolKey.current = nextSym
      initialPeriodKey.current = nextPer
      if (props.symbol !== undefined && props.period !== undefined) {
        void chart.setSelection({ symbol: props.symbol, period: props.period }).catch(() => {})
      } else if (props.symbol !== undefined) {
        void chart.setSelection({ symbol: props.symbol }).catch(() => {})
      } else if (props.period !== undefined) {
        void chart.setSelection({ period: props.period }).catch(() => {})
      }
    }
  }, [props.symbol, props.period])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || props.theme === undefined) return
    const next = themeKey(props.theme)
    if (next !== initialThemeKey.current) {
      initialThemeKey.current = next
      chart.setTheme(props.theme)
    }
  }, [props.theme])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || !props.locale) return
    if (props.locale !== initialLocale.current) {
      initialLocale.current = props.locale
      chart.setLocale(props.locale)
    }
  }, [props.locale])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || !props.timezone) return
    if (props.timezone !== initialTimezone.current) {
      initialTimezone.current = props.timezone
      chart.setTimezone(props.timezone)
    }
  }, [props.timezone])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || !props.styles) return
    if (props.styles !== initialStyles.current) {
      initialStyles.current = props.styles
      chart.setStyles(props.styles)
    }
  }, [props.styles])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || !props.features) return
    const next = JSON.stringify(props.features)
    if (next !== initialFeaturesKey.current) {
      initialFeaturesKey.current = next
      chart.setFeatures(props.features)
    }
  }, [props.features])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || !props.chartType) return
    chart.setChartType(props.chartType)
  }, [props.chartType])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || props.orders === undefined) return
    chart.setOrders(props.orders)
  }, [props.orders])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || props.positions === undefined) return
    chart.setPositions(props.positions)
  }, [props.positions])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || props.alerts === undefined) return
    chart.setAlerts(props.alerts)
  }, [props.alerts])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || props.marks === undefined) return
    chart.setMarks(props.marks)
  }, [props.marks])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current) return
    chart.setWatermark(props.watermark)
  }, [props.watermark])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current) return
    const next = props.sessions ? JSON.stringify(props.sessions) : ''
    if (next !== initialSessionsKey.current) {
      initialSessionsKey.current = next
      chart.setSessions(props.sessions)
    }
  }, [props.sessions])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current || !props.priceAxisPosition) return
    if (props.priceAxisPosition !== initialPriceAxisPosition.current) {
      initialPriceAxisPosition.current = props.priceAxisPosition
      chart.setPriceAxisPosition(props.priceAxisPosition)
    }
  }, [props.priceAxisPosition])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || !mountedRef.current) return
    const enabled = !!props.quickTrade
    const defQty = props.quickTrade?.defaultQuantity
    if (enabled !== quickTradeEnabledRef.current || defQty !== quickTradeDefaultQtyRef.current) {
      quickTradeEnabledRef.current = enabled
      quickTradeDefaultQtyRef.current = defQty
      chart.setQuickTrade(props.quickTrade ? {
        defaultQuantity: props.quickTrade.defaultQuantity,
        bid: props.quickTrade.bid,
        ask: props.quickTrade.ask,
        onOrder: ord => callbacksRef.current.onQuickTradeOrder?.(ord)
      } : null)
    } else if (props.quickTrade) {
      chart.updateQuickTradeQuote({ bid: props.quickTrade.bid, ask: props.quickTrade.ask })
    }
  }, [props.quickTrade])

  return createElement('div', {
    ref: containerRef,
    className: props.className,
    style: { width: '100%', height: '100%', ...props.style }
  })
})

export default HypeChart
