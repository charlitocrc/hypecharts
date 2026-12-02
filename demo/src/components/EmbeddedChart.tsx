import { useCallback, useEffect, useRef, useState } from 'react'
import { createChartGrid, createWorkspaceStore, KLineChartPro } from '../../../src'
import type { ChartGrid, ChartSyncGroup, ChartGridSizes, ChartWorkspaceState, NamedWorkspace } from '../../../src'
import type { Datafeed, Period, SymbolInfo } from '../../../src/types'
import { createDemoFeed } from '../datafeed'
import { openWorkspaceModal } from './WorkspaceModalHost'

interface Asset {
  ticker: string
  name: string
}

const ASSETS: Asset[] = [
  { ticker: 'BTC', name: 'Bitcoin' },
  { ticker: 'ETH', name: 'Ethereum' },
  { ticker: 'SOL', name: 'Solana' },
  { ticker: 'DOGE', name: 'Dogecoin' },
  { ticker: 'XRP', name: 'XRP' }
]

const PERIODS: Period[] = [
  { multiplier: 1, timespan: 'second', text: '1s' },
  { multiplier: 1, timespan: 'minute', text: '1m' },
  { multiplier: 2, timespan: 'minute', text: '2m' },
  { multiplier: 3, timespan: 'minute', text: '3m' },
  { multiplier: 5, timespan: 'minute', text: '5m' },
  { multiplier: 15, timespan: 'minute', text: '15m' },
  { multiplier: 1, timespan: 'hour', text: '1h' },
  { multiplier: 4, timespan: 'hour', text: '4h' },
  { multiplier: 12, timespan: 'hour', text: '12h' },
  { multiplier: 1, timespan: 'day', text: '1d' },
  { multiplier: 1, timespan: 'week', text: '1w' },
  { multiplier: 1, timespan: 'month', text: '1M' }
]

interface Venue {
  key: string
  label: string
  integrated: boolean
  nameFor: (asset: Asset) => string
  chipLabel: (asset: Asset) => string
}

const VENUES: Venue[] = [
  {
    key: 'HYPERLIQUID', label: 'Hyperliquid', integrated: true,
    nameFor: a => `HYPERLIQUID:${a.ticker}`,
    chipLabel: a => `${a.ticker}-PERP`
  },
  {
    key: 'BINANCE', label: 'Binance', integrated: true,
    nameFor: a => `BINANCE:${a.ticker}USDT`,
    chipLabel: a => `${a.ticker}USDT`
  },
  { key: 'COINBASE', label: 'Coinbase', integrated: false, nameFor: a => `COINBASE:${a.ticker}`, chipLabel: a => a.ticker },
  { key: 'BYBIT', label: 'Bybit', integrated: false, nameFor: a => `BYBIT:${a.ticker}`, chipLabel: a => a.ticker },
  { key: 'OKX', label: 'OKX', integrated: false, nameFor: a => `OKX:${a.ticker}`, chipLabel: a => a.ticker },
  { key: 'LIGHTER', label: 'Lighter', integrated: false, nameFor: a => `LIGHTER:${a.ticker}`, chipLabel: a => a.ticker }
]

const INITIAL_ASSET = ASSETS[0]
const INITIAL_VENUE = VENUES[0]

const initialSymbol: SymbolInfo = {
  ticker: INITIAL_ASSET.ticker,
  name: INITIAL_ASSET.name,
  shortName: `${INITIAL_ASSET.ticker}-PERP`,
  exchange: INITIAL_VENUE.key,
  market: 'perp',
  pricePrecision: 1,
  volumePrecision: 2
}

const WORKSPACE_KEY = 'hypecharts-demo:workspace-v1'
interface SavedCell { symbol?: string, period?: string, state?: ChartWorkspaceState }
interface SavedWorkspace {
  layout: 'single' | 'split'
  cells: SavedCell[]
  sizes?: Partial<ChartGridSizes>
  links?: { symbol: boolean, period: boolean }
}

function readWorkspace (): SavedWorkspace | null {
  try {
    const raw = localStorage.getItem(WORKSPACE_KEY)
    if (raw === null) return null
    const parsed = JSON.parse(raw) as SavedWorkspace
    if ((parsed.layout !== 'single' && parsed.layout !== 'split') || !Array.isArray(parsed.cells)) return null
    return parsed
  } catch {
    return null
  }
}

export function EmbeddedChart () {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartsRef = useRef<KLineChartPro[]>([])
  const gridRef = useRef<ChartGrid | null>(null)
  const syncGroupRef = useRef<ChartSyncGroup | null>(null)
  const feedRef = useRef<Datafeed | null>(null)
  const lastSavedRef = useRef('')
  const restoringRef = useRef(false)
  const mountEpochRef = useRef(0)
  const namedStoreRef = useRef(createWorkspaceStore('hypecharts-demo:named-workspaces:v1'))

  const [liveVenues, setLiveVenues] = useState<string[]>([])
  const [discovering, setDiscovering] = useState(true)
  const [activeVenue, setActiveVenue] = useState<Venue>(INITIAL_VENUE)
  const [activeAssetIndex, setActiveAssetIndex] = useState(0)
  const [splitLayout, setSplitLayout] = useState(() => readWorkspace()?.layout === 'split')
  const [linkSymbol, setLinkSymbol] = useState(false)
  const [linkPeriod, setLinkPeriod] = useState(false)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [status, setStatus] = useState<{ text: string, kind: 'live' | 'simulated' | 'error' }>({
    text: 'connecting…',
    kind: 'live'
  })

  const activeVenueRef = useRef(activeVenue)
  activeVenueRef.current = activeVenue
  const activeAssetIndexRef = useRef(activeAssetIndex)
  activeAssetIndexRef.current = activeAssetIndex
  const liveVenuesRef = useRef(new Set<string>())
  const splitLayoutRef = useRef(splitLayout)
  splitLayoutRef.current = splitLayout
  const themeRef = useRef(theme)
  themeRef.current = theme

  const saveWorkspace = useCallback(() => {
    if (restoringRef.current) return
    try {
      const workspace: SavedWorkspace = {
        layout: splitLayoutRef.current ? 'split' : 'single',
        sizes: gridRef.current?.getSizes(),
        links: {
          symbol: syncGroupRef.current?.getOptions().symbol ?? false,
          period: syncGroupRef.current?.getOptions().period ?? false
        },
        cells: chartsRef.current.map((chart, index) => {
          if (!chart.getChart()) return {}
          const resolved = chart.resolvedSymbol()
          const symbol = resolved?.exchange && resolved?.ticker
            ? `${resolved.exchange}:${resolved.ticker}`
            : undefined
          const period = chart.getPeriod().text
          const previous = readWorkspace()?.cells[index]?.state
          let state: ChartWorkspaceState | undefined
          try { if (chart.getSelection()?.dataReady) state = chart.getWorkspace() } catch {}
          const matches = (candidate?: ChartWorkspaceState): boolean => !!candidate &&
            `${candidate.symbol.exchange}:${candidate.symbol.ticker}` === symbol && candidate.period.text === period
          if (!matches(state)) state = matches(previous) ? previous : undefined
          return { symbol, period, state }
        })
      }
      const serialized = JSON.stringify(workspace)
      if (serialized !== lastSavedRef.current) {
        lastSavedRef.current = serialized
        localStorage.setItem(WORKSPACE_KEY, serialized)
      }
    } catch {}
  }, [])

  const mountCharts = useCallback(async (nextSplit: boolean, named?: NamedWorkspace): Promise<void> => {
    const container = containerRef.current
    const datafeed = feedRef.current
    if (!container || !datafeed) return

    if (chartsRef.current.some(chart => chart.getChart() !== null)) saveWorkspace()
    const previous = chartsRef.current[0]?.getChart() ? chartsRef.current[0].resolvedSymbol() : undefined
    gridRef.current?.destroy()
    gridRef.current = null
    chartsRef.current = []

    const saved: SavedWorkspace | null = named ? {
      layout: named.charts.length > 1 ? 'split' : 'single',
      cells: named.charts.map(state => ({
        symbol: `${state.symbol.exchange}:${state.symbol.ticker}`,
        period: state.period.text,
        state
      })),
      sizes: named.grid.sizes,
      links: named.grid.links
    } : readWorkspace()

    const epoch = ++mountEpochRef.current
    const states = saved?.cells.map(cell => cell.state) ?? []
    const restoring = states.some(Boolean)

    const asset = ASSETS[activeAssetIndexRef.current]
    const venues = VENUES.filter(v => v.integrated && liveVenuesRef.current.has(v.key))
    const primary = venues.find(v => v.key === previous?.exchange?.toUpperCase()) ??
      (activeVenueRef.current.integrated && liveVenuesRef.current.has(activeVenueRef.current.key)
        ? activeVenueRef.current
        : venues[0] ?? INITIAL_VENUE)

    const defaultSpecFor = (index: number): SymbolInfo | string => {
      if (nextSplit && venues.length > 1) {
        if (index === 0) return previous ?? primary.nameFor(asset)
        return venues.find(v => v.key !== primary.key)!.nameFor(asset)
      }
      return index === 0
        ? (previous ?? (primary.key === INITIAL_VENUE.key ? initialSymbol : primary.nameFor(asset)))
        : initialSymbol
    }

    const createChart = (cell: HTMLElement, symbol: SymbolInfo, periodText?: string, timeAxisVisible = true): KLineChartPro =>
      new KLineChartPro({
        container: cell,
        theme: themeRef.current,
        locale: 'en-US',
        timezone: 'UTC',
        styles: { smoothness: 'medium', xAxis: { show: timeAxisVisible, ...(timeAxisVisible ? {} : { size: 0 }) } },
        symbol,
        period: PERIODS.find(p => p.text === periodText) ?? PERIODS.find(p => p.text === '15m') ?? PERIODS[0],
        periods: PERIODS,
        quickPeriods: ['1s', '15m', '1h', '4h'],
        mainIndicators: ['MA'],
        subIndicators: ['VOL'],
        onSymbolResolveError: error => {
          console.warn('symbol resolve failed:', error)
          setStatus({ text: `${error.name} unavailable — ${error.code.replace('unknown_', 'unknown ')}`, kind: 'error' })
        },
        datafeed
      })

    const grid = createChartGrid({
      container,
      columns: 1,
      gap: 4,
      sync: {
        symbol: !restoring && saved?.links?.symbol === true,
        period: !restoring && saved?.links?.period === true,
        range: !restoring,
        crosshair: !restoring
      },
      resizable: true,
      sizes: saved?.sizes,
      onResize: () => saveWorkspace(),
      sharedTimeAxis: true,
      createChart: (cell, index, { timeAxisVisible }) => {
        const chart = createChart(
          cell,
          states[index]?.symbol ?? (index === 0 ? (previous ?? initialSymbol) : initialSymbol),
          saved?.cells[index]?.period,
          timeAxisVisible
        )
        const savedSymbol = saved?.cells[index]?.symbol
        const target = savedSymbol !== undefined && !savedSymbol.includes('undefined')
          ? savedSymbol
          : defaultSpecFor(index)
        if (!states[index] && target !== chart.getSymbol()) chart.setSymbol(target)
        return chart
      }
    })

    grid.setLayout(named?.charts.length ?? (nextSplit ? 2 : 1), named?.grid.columns ?? 1)
    gridRef.current = grid
    chartsRef.current = grid.charts
    syncGroupRef.current = grid.syncGroup
    setLinkSymbol(grid.syncGroup?.getOptions().symbol ?? false)
    setLinkPeriod(grid.syncGroup?.getOptions().period ?? false)
    ;(window as unknown as { __hypecharts: KLineChartPro[] }).__hypecharts = grid.charts

    const restoringCharts = grid.charts.slice()
    await Promise.all(restoringCharts.map(async (chart, index) => {
      if (states[index]) await chart.applyWorkspace(states[index]!)
    }))
    if (epoch !== mountEpochRef.current) return
    grid.syncGroup?.setOptions({
      symbol: saved?.links?.symbol === true,
      period: saved?.links?.period === true,
      range: named?.grid.links?.range !== false,
      crosshair: named?.grid.links?.crosshair !== false
    })
    setLinkSymbol(grid.syncGroup?.getOptions().symbol ?? false)
    setLinkPeriod(grid.syncGroup?.getOptions().period ?? false)
    restoringRef.current = false
    saveWorkspace()
  }, [saveWorkspace])

  useEffect(() => {
    let cancelled = false
    const savedOnMount = readWorkspace()
    const initialSplit = savedOnMount?.layout === 'split'
    const initialCells = initialSplit ? savedOnMount?.cells : savedOnMount?.cells.slice(0, 1)
    const requiredVenues = initialSplit
      ? ['HYPERLIQUID', 'BINANCE']
      : initialCells?.map(cell => cell.symbol?.split(':')[0]).filter((v): v is string => !!v)

    void createDemoFeed(requiredVenues?.length ? requiredVenues : undefined).then(async demo => {
      if (cancelled) return
      feedRef.current = demo.datafeed
      ;(window as unknown as { __demoFeed: typeof demo.datafeed }).__demoFeed = demo.datafeed
      liveVenuesRef.current = new Set(demo.venues)
      setLiveVenues(demo.venues)
      setStatus({ text: demo.label, kind: demo.venues.length > 0 ? 'live' : 'simulated' })

      void demo.discoveryComplete.then(finalStatus => {
        if (cancelled) return
        setDiscovering(false)
        liveVenuesRef.current = new Set(finalStatus.venues)
        setLiveVenues(finalStatus.venues)
        setStatus(prev => prev.kind === 'error'
          ? prev
          : { text: finalStatus.label, kind: finalStatus.venues.length > 0 ? 'live' : 'simulated' })
      })

      await mountCharts(initialSplit)
    }).catch(error => {
      console.error(error)
      if (!cancelled) setStatus({ text: `failed to start: ${error}`, kind: 'error' })
    })

    const timer = setInterval(() => {
      const chart = chartsRef.current[0]
      if (chart && chart.getChart()) {
        const resolved = chart.resolvedSymbol()
        if (resolved?.exchange) {
          const venue = VENUES.find(v => v.key === resolved.exchange!.toUpperCase())
          const ticker = (resolved.shortName ?? resolved.ticker).replace(/-PERP|USDT$/i, '')
          const idx = ASSETS.findIndex(a => a.ticker === ticker)
          if (venue && (venue.key !== activeVenueRef.current.key || (idx >= 0 && idx !== activeAssetIndexRef.current))) {
            setActiveVenue(venue)
            if (idx >= 0) setActiveAssetIndex(idx)
            setStatus({
              text: liveVenuesRef.current.has(venue.key) ? `LIVE · ${venue.label}` : `${venue.label} (no live route)`,
              kind: liveVenuesRef.current.has(venue.key) ? 'live' : 'simulated'
            })
          }
        }
      }
      saveWorkspace()
    }, 1000)

    return () => {
      cancelled = true
      clearInterval(timer)
      gridRef.current?.destroy()
      gridRef.current = null
      chartsRef.current = []
    }
  }, [mountCharts, saveWorkspace])

  const selectAsset = (index: number) => {
    setActiveAssetIndex(index)
    const primary = chartsRef.current[0]
    if (!primary || !activeVenue.integrated || !liveVenuesRef.current.has(activeVenue.key)) return
    primary.setSymbol(activeVenue.nameFor(ASSETS[index]))
    saveWorkspace()
  }

  const selectVenue = (venue: Venue) => {
    setActiveVenue(venue)
    const primary = chartsRef.current[0]
    if (!primary || !venue.integrated || !liveVenuesRef.current.has(venue.key)) return
    primary.setSymbol(venue.nameFor(ASSETS[activeAssetIndex]))
    saveWorkspace()
  }

  const toggleSplit = () => {
    const venues = VENUES.filter(v => v.integrated && liveVenuesRef.current.has(v.key))
    if (venues.length < 2) {
      setStatus({
        text: discovering ? 'Checking the second exchange…' : 'split needs two reachable venues',
        kind: discovering ? 'live' : 'simulated'
      })
      return
    }
    const next = !splitLayout
    setSplitLayout(next)
    splitLayoutRef.current = next
    void mountCharts(next).catch(error => {
      restoringRef.current = false
      setStatus({ text: String(error), kind: 'error' })
    })
  }

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    themeRef.current = next
    document.body.dataset.theme = next
    chartsRef.current.forEach(instance => instance.setTheme(next))
  }

  const openWorkspaces = () => {
    openWorkspaceModal({
      theme,
      store: namedStoreRef.current,
      charts: () => chartsRef.current,
      grid: () => gridRef.current,
      syncGroup: () => syncGroupRef.current,
      columns: () => 1,
      onLoad: async workspace => {
        saveWorkspace()
        restoringRef.current = true
        const nextSplit = workspace.charts.length > 1
        setSplitLayout(nextSplit)
        splitLayoutRef.current = nextSplit
        try {
          await mountCharts(nextSplit, workspace)
          const loadedTheme = workspace.charts[0].theme === 'light' ? 'light' : 'dark'
          setTheme(loadedTheme)
          themeRef.current = loadedTheme
          document.body.dataset.theme = loadedTheme
        } finally {
          restoringRef.current = false
        }
      }
    })
  }

  const openChartSearch = () => {
    const btn = containerRef.current?.querySelector<HTMLElement>('.klinecharts-pro-period-bar .item.symbol')
    btn?.click()
  }

  return (
    <section id="chart-section" className="chart-section">
      <div className="wrap">
        <div className="chart-frame">
          <div className="chart-toolbar">
            <div className="toolbar-group" role="group" aria-label="Symbol">
              {ASSETS.map((asset, i) => (
                <button
                  key={asset.ticker}
                  type="button"
                  aria-pressed={i === activeAssetIndex}
                  className={`chip${i === activeAssetIndex ? ' active' : ''}`}
                  onClick={() => selectAsset(i)}
                >
                  {activeVenue.chipLabel(asset)}
                </button>
              ))}
              <button
                type="button"
                className="chip"
                title="Search any symbol across exchanges (/)"
                onClick={openChartSearch}
              >
                ⌕ Search
              </button>
            </div>

            <div className="toolbar-group" role="group" aria-label="Exchange">
              {VENUES.map(venue => {
                const live = venue.integrated && liveVenues.includes(venue.key)
                const pending = venue.integrated && !live && discovering
                const active = venue.key === activeVenue.key
                if (live) {
                  return (
                    <button
                      key={venue.key}
                      type="button"
                      aria-pressed={active}
                      className={`chip exchange live${active ? ' active' : ''}`}
                      aria-label={`Switch to ${venue.label}`}
                      onClick={() => selectVenue(venue)}
                    >
                      {venue.label}
                    </button>
                  )
                }
                return (
                  <span
                    key={venue.key}
                    className={`chip exchange roadmap${active ? ' active' : ''}`}
                    title={pending ? 'Checking connection' : venue.integrated ? 'Not reachable from this network' : 'Planned integration'}
                  >
                    {venue.label} · {pending ? 'checking…' : venue.integrated ? 'unavailable' : 'roadmap'}
                  </span>
                )
              })}
            </div>

            <div className="toolbar-spacer" />

            <span className={`feed-chip ${status.kind}`} id="feed-status">{status.text}</span>

            <button
              className="toolbar-btn"
              type="button"
              title="Two synced charts, one per venue"
              onClick={toggleSplit}
            >
              {splitLayout ? '⊟ Single' : '◱ Split'}
            </button>

            {splitLayout && (
              <span id="chart-links">
                <label>
                  <input
                    type="checkbox"
                    checked={linkSymbol}
                    onChange={e => {
                      setLinkSymbol(e.target.checked)
                      syncGroupRef.current?.setOptions({ symbol: e.target.checked })
                      saveWorkspace()
                    }}
                  /> Link symbol
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={linkPeriod}
                    onChange={e => {
                      setLinkPeriod(e.target.checked)
                      syncGroupRef.current?.setOptions({ period: e.target.checked })
                      saveWorkspace()
                    }}
                  /> Link interval
                </label>
              </span>
            )}

            <button className="toolbar-btn" type="button" onClick={openWorkspaces}>Workspaces</button>
            <button className="toolbar-btn" type="button" onClick={toggleTheme}>
              {theme === 'dark' ? '☀ Light' : '☾ Dark'}
            </button>
            <a className="toolbar-btn" href="/supercharts.html" title="Open full-width Supercharts workspace">
              ↗ Supercharts
            </a>
          </div>

          <div id="chart" ref={containerRef} className={splitLayout ? 'split' : undefined} />

          <p className="chart-note">
            Live Hyperliquid + Binance through one composite datafeed · press <kbd>/</kbd> (or Ctrl/⌘K)
            to search any symbol across venues · drawings and indicator layouts persist locally per symbol ·
            every control inside the frame is the real library, not a mock.
          </p>
        </div>
      </div>
    </section>
  )
}
