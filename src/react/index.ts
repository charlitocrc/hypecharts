import {
  createElement,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties
} from 'react'
import type { Chart, DeepPartial, Nullable, Styles } from 'klinecharts'
import type { StoredDrawing } from '../persist'
import type { ThemeDefinition } from '../theme'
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
  onReady?: (chart: ChartPro) => void
  onSelectionChange?: (selection: ChartSelection) => void
  onThemeChange?: (theme: string) => void
  onDrawingsChange?: (drawings: StoredDrawing[]) => void
}

export interface HypeChartRef {
  getInstance: () => ChartPro | null
  getChart: () => Nullable<Chart>
}

const symbolKey = (s?: SymbolInfo | string): string =>
  !s ? '' : typeof s === 'string' ? s : `${s.exchange ?? ''}:${s.ticker}`

const periodKey = (p?: Period | string): string =>
  !p ? '' : typeof p === 'string' ? p : `${p.multiplier}:${p.timespan}:${p.text}`

const themeKey = (t?: string | ThemeDefinition): string =>
  typeof t === 'string' ? t : t ? JSON.stringify(t) : ''

/**
 * React wrapper for HypeChart. SSR-safe and React StrictMode compatible.
 * Reactive updates to `symbol`, `period`, `theme`, `locale`, `timezone`, and
 * `styles` are applied in-place without recreating the chart instance.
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
    onContextMenu: props.onContextMenu,
    formatters: props.formatters,
    onQuickTradeOrder: props.quickTrade?.onOrder
  })
  callbacksRef.current = {
    onReady: props.onReady,
    onSelectionChange: props.onSelectionChange,
    onThemeChange: props.onThemeChange,
    onDrawingsChange: props.onDrawingsChange,
    onContextMenu: props.onContextMenu,
    formatters: props.formatters,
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
        watermark: props.watermark,
        sessions: props.sessions,
        allowSecondCandles: props.allowSecondCandles,
        priceAxisPosition: props.priceAxisPosition,
        quickTrade: props.quickTrade ? {
          defaultQuantity: props.quickTrade.defaultQuantity,
          bid: props.quickTrade.bid,
          ask: props.quickTrade.ask,
          onOrder: ord => callbacksRef.current.onQuickTradeOrder?.(ord)
        } : undefined,
        formatters: props.formatters ? {
          ...(props.formatters.formatDate ? { formatDate: (ts, type) => callbacksRef.current.formatters!.formatDate!(ts, type) } : {}),
          ...(props.formatters.formatBigNumber ? { formatBigNumber: v => callbacksRef.current.formatters!.formatBigNumber!(v) } : {}),
          ...(props.formatters.formatPrice ? { formatPrice: p => callbacksRef.current.formatters!.formatPrice!(p) } : {})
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

      const unsubSel = chart.subscribeSelectionChange(s => callbacksRef.current.onSelectionChange?.(s))
      const unsubTheme = chart.subscribeThemeChange(t => callbacksRef.current.onThemeChange?.(t))
      const unsubDraw = chart.subscribeDrawingsChange(d => callbacksRef.current.onDrawingsChange?.(d))

      callbacksRef.current.onReady?.(chart)

      cleanup = () => {
        mountedRef.current = false
        unsubSel()
        unsubTheme()
        unsubDraw()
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
