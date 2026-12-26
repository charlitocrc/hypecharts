import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createChartGrid, createWorkspaceStore, getThemes, KLineChartPro, resolveTheme, subscribeThemes } from '../../../src'
import type { ChartGrid, ChartSyncGroup, ChartWorkspaceState, NamedWorkspace, RegisteredTheme } from '../../../src'
import type { Datafeed, SymbolInfo } from '../../../src/types'
import { createSuperchartsFeed } from '../datafeed'
import { openWorkspaceModal } from './WorkspaceModalHost'
import { SymbolSearchModal } from './SymbolSearchModal'
import { WatchlistPanel } from './WatchlistPanel'
import { PineEditorPanel } from './PineEditorPanel'
import { decodePineShare } from './pine-ide/catalog'
import { useWatchlistPrices } from './useWatchlistPrices'
import {
  DEFAULT_WATCHLIST,
  extractBaseTicker,
  formatPrice,
  INITIAL_VENUE,
  initialSymbol,
  LAYOUT_SPECS,
  PERIODS,
  QUICK_RANGES,
  readRecents,
  readUiPrefs,
  readWatchlist,
  readWorkspace,
  saveRecents,
  saveUiPrefs,
  saveWatchlist,
  VENUES,
  WORKSPACE_KEY,
  type LayoutMode,
  type QuickRange,
  type SavedWorkspace,
  type SuperchartsTheme,
  type Venue,
  type WatchlistItem
} from './superchartsConfig'

function LayoutIcon ({ mode }: { mode: LayoutMode }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {(mode === '2x1' || mode === '2x2') && (
        <line x1="2" y1="8" x2="14" y2="8" stroke="currentColor" strokeWidth="1.5" />
      )}
      {(mode === '1x2' || mode === '2x2') && (
        <line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" strokeWidth="1.5" />
      )}
    </svg>
  )
}

function formatClock (date: Date, utc: boolean): string {
  const h = String(utc ? date.getUTCHours() : date.getHours()).padStart(2, '0')
  const m = String(utc ? date.getUTCMinutes() : date.getMinutes()).padStart(2, '0')
  const s = String(utc ? date.getUTCSeconds() : date.getSeconds()).padStart(2, '0')
  return `${h}:${m}:${s} ${utc ? 'UTC' : 'LOCAL'}`
}

export function SuperchartsPage () {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const layoutMenuRef = useRef<HTMLDivElement | null>(null)
  const themeMenuRef = useRef<HTMLDivElement | null>(null)
  const chartsRef = useRef<KLineChartPro[]>([])
  const gridRef = useRef<ChartGrid | null>(null)
  const syncGroupRef = useRef<ChartSyncGroup | null>(null)
  const feedRef = useRef<Datafeed | null>(null)
  const lastSavedRef = useRef('')
  const restoringRef = useRef(false)
  const mountEpochRef = useRef(0)
  const namedStoreRef = useRef(createWorkspaceStore('hypecharts-supercharts:named-workspaces:v1'))

  const initialSaved = useMemo(() => readWorkspace(), [])
  const initialUi = useMemo(() => readUiPrefs(), [])

  const [liveVenues, setLiveVenues] = useState<string[]>([])
  const [discovering, setDiscovering] = useState(true)
  const [activePane, setActivePane] = useState(0)
  const [activeVenue, setActiveVenue] = useState<Venue>(INITIAL_VENUE)
  const [activeBase, setActiveBase] = useState('BTC')
  const [activeLabel, setActiveLabel] = useState('BTC-PERP')
  const [activeSymbolId, setActiveSymbolId] = useState('HYPERLIQUID:BTC')
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(initialSaved?.layout ?? '1x1')
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false)
  const [themeMenuOpen, setThemeMenuOpen] = useState(false)
  const [linkSymbol, setLinkSymbol] = useState(initialSaved?.links?.symbol ?? false)
  const [linkPeriod, setLinkPeriod] = useState(initialSaved?.links?.period ?? false)
  const [linkCrosshair, setLinkCrosshair] = useState(initialSaved?.links?.crosshair !== false)
  const [linkDrawings, setLinkDrawings] = useState(initialSaved?.links?.drawings === true)
  const [theme, setTheme] = useState<SuperchartsTheme>(() => resolveTheme(initialSaved?.theme ?? 'dark').name)
  const [availableThemes, setAvailableThemes] = useState<RegisteredTheme[]>(() => getThemes())
  const [watchlistOpen, setWatchlistOpen] = useState(initialUi.watchlistOpen)
  const [clockUtc, setClockUtc] = useState(initialUi.clockUtc)
  const [clockText, setClockText] = useState(() => formatClock(new Date(), initialUi.clockUtc))
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(() => readWatchlist())
  const [recents, setRecents] = useState<WatchlistItem[]>(() => readRecents())
  const [searchModal, setSearchModal] = useState<{ open: boolean, mode: 'switch' | 'add-watchlist', initialQuery?: string }>({ open: false, mode: 'switch' })
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const initialSharedPine = useMemo(() => {
    if (typeof window === 'undefined') return null
    const m = window.location.hash.match(/pine=([A-Za-z0-9_-]+)/)
    return m ? decodePineShare(m[1]) : null
  }, [])
  const [pineEditorOpen, setPineEditorOpen] = useState(() => Boolean(initialSharedPine))
  const [pineDock, setPineDock] = useState<'bottom' | 'right'>('bottom')
  const [activeRange, setActiveRange] = useState<string | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [status, setStatus] = useState<{ text: string, kind: 'live' | 'simulated' | 'error' }>({
    text: 'Connecting…',
    kind: 'live'
  })
  const [browserOnline, setBrowserOnline] = useState<boolean>(() => typeof navigator === 'undefined' ? true : navigator.onLine)

  const liveVenuesRef = useRef(new Set<string>())
  const activePaneRef = useRef(activePane)
  activePaneRef.current = activePane
  const activeVenueRef = useRef(activeVenue)
  activeVenueRef.current = activeVenue
  const activeBaseRef = useRef(activeBase)
  activeBaseRef.current = activeBase
  const layoutModeRef = useRef(layoutMode)
  layoutModeRef.current = layoutMode
  const themeRef = useRef(theme)
  themeRef.current = theme

  const watchlistRef = useRef(watchlist)
  watchlistRef.current = watchlist
  const activeSymbolIdRef = useRef(activeSymbolId)
  activeSymbolIdRef.current = activeSymbolId

  const quotes = useWatchlistPrices(watchlist, liveVenues)
  const watchlistIds = useMemo(() => new Set(watchlist.map(i => i.id)), [watchlist])

  useEffect(() => {
    document.body.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    saveUiPrefs({ watchlistOpen, clockUtc })
  }, [watchlistOpen, clockUtc])

  // Live bottom-bar clock
  useEffect(() => {
    setClockText(formatClock(new Date(), clockUtc))
    const timer = setInterval(() => {
      if (!document.hidden) setClockText(formatClock(new Date(), clockUtc))
    }, 1000)
    return () => clearInterval(timer)
  }, [clockUtc])

  // Fullscreen state sync
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true)
    const onOffline = () => setBrowserOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  // Close layout popover on outside click
  useEffect(() => {
    if (!layoutMenuOpen) return
    const onClick = (e: MouseEvent) => {
      if (layoutMenuRef.current && !layoutMenuRef.current.contains(e.target as Node)) {
        setLayoutMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [layoutMenuOpen])

  useEffect(() => subscribeThemes(() => setAvailableThemes(getThemes())), [])

  // Close theme popover on outside click
  useEffect(() => {
    if (!themeMenuOpen) return
    const onClick = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [themeMenuOpen])

  // Global keyboard shortcuts (TradingView-style)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchModal({ open: true, mode: 'switch' })
        return
      }
      if (e.key === 'Escape') {
        setLayoutMenuOpen(false)
        setThemeMenuOpen(false)
        setShortcutsOpen(false)
        return
      }
      if (inInput) return
      if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault()
        const reachable = watchlistRef.current.filter(i => liveVenuesRef.current.size === 0 || liveVenuesRef.current.has(i.exchange))
        if (reachable.length > 0) {
          const curIdx = reachable.findIndex(i => i.id.toUpperCase() === activeSymbolIdRef.current.toUpperCase())
          const delta = e.key === 'ArrowDown' ? 1 : -1
          const next = reachable[(curIdx < 0 ? 0 : curIdx + delta + reachable.length) % reachable.length]
          const target = chartsRef.current[activePaneRef.current] ?? chartsRef.current[0]
          if (target && next) {
            target.setSymbol(next.id)
            const v = VENUES.find(x => x.key === next.exchange)
            if (v) setActiveVenue(v)
            setActiveBase(next.base)
            setActiveSymbolId(next.id.toUpperCase())
          }
        }
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return

      if (e.key.toLowerCase() === 'w') {
        e.preventDefault()
        setWatchlistOpen(v => !v)
      } else if (e.key === '?') {
        e.preventDefault()
        setShortcutsOpen(v => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const saveWorkspace = useCallback(() => {
    if (restoringRef.current) return
    try {
      const workspace: SavedWorkspace = {
        layout: layoutModeRef.current,
        theme: themeRef.current,
        sizes: gridRef.current?.getSizes(),
        links: {
          symbol: syncGroupRef.current?.getOptions().symbol ?? false,
          period: syncGroupRef.current?.getOptions().period ?? false,
          crosshair: syncGroupRef.current?.getOptions().crosshair ?? true,
          drawings: syncGroupRef.current?.getOptions().drawings ?? false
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

  const syncHeaderFromPane = useCallback((paneIndex: number) => {
    const chart = chartsRef.current[paneIndex] ?? chartsRef.current[0]
    if (!chart || !chart.getChart()) return
    const resolved = chart.resolvedSymbol()
    if (!resolved?.exchange) return
    const ex = resolved.exchange.toUpperCase()
    const venue = VENUES.find(v => v.key === ex)
    const label = resolved.shortName ?? resolved.name ?? resolved.ticker
    const base = extractBaseTicker(label)
    const symId = `${ex}:${resolved.ticker}`
    if (venue && venue.key !== activeVenueRef.current.key) setActiveVenue(venue)
    if (base !== activeBaseRef.current) setActiveBase(base)
    setActiveLabel(prev => (prev === label ? prev : label))
    setActiveSymbolId(prev => (prev === symId ? prev : symId))
  }, [])

  // Highlight active pane in multi-chart grid
  const highlightActivePane = useCallback((paneIndex: number) => {
    const container = containerRef.current
    if (!container) return
    const cells = container.querySelectorAll<HTMLElement>(':scope > div')
    cells.forEach((cell, idx) => {
      cell.classList.toggle('sc-cell-active', cells.length > 1 && idx === paneIndex)
    })
  }, [])

  useEffect(() => {
    highlightActivePane(activePane)
    syncHeaderFromPane(activePane)
  }, [activePane, highlightActivePane, syncHeaderFromPane])

  const mountCharts = useCallback(async (nextLayout: LayoutMode, named?: NamedWorkspace): Promise<void> => {
    const container = containerRef.current
    const datafeed = feedRef.current
    if (!container || !datafeed) return

    if (chartsRef.current.some(c => c.getChart() !== null)) saveWorkspace()
    const previous = chartsRef.current[0]?.getChart() ? chartsRef.current[0].resolvedSymbol() : undefined
    gridRef.current?.destroy()
    gridRef.current = null
    chartsRef.current = []

    const saved: SavedWorkspace | null = named ? {
      layout: named.charts.length >= 4 ? '2x2' : named.charts.length === 2 ? (named.grid.columns === 2 ? '1x2' : '2x1') : '1x1',
      cells: named.charts.map(state => ({
        symbol: `${state.symbol.exchange}:${state.symbol.ticker}`,
        period: state.period.text,
        state
      })),
      sizes: named.grid.sizes,
      links: named.grid.links
    } : readWorkspace()

    const epoch = ++mountEpochRef.current
    const spec = LAYOUT_SPECS[nextLayout]
    const states = saved?.cells.map(cell => cell.state) ?? []
    const restoring = states.some(Boolean)

    const reachable = VENUES.filter(v => liveVenuesRef.current.has(v.key))
    const pool = reachable.length > 0 ? reachable : [INITIAL_VENUE]
    const primary = pool.find(v => v.key === previous?.exchange?.toUpperCase()) ??
      (liveVenuesRef.current.has(activeVenueRef.current.key) ? activeVenueRef.current : pool[0])

    const defaultBases = [activeBaseRef.current, 'ETH', 'SOL', 'ARB']
    const defaultSpecFor = (index: number): SymbolInfo | string => {
      if (index === 0) {
        return previous ?? (primary.key === INITIAL_VENUE.key ? initialSymbol : primary.nameFor(activeBaseRef.current))
      }
      const venue = pool[index % pool.length]
      const base = index < pool.length ? activeBaseRef.current : defaultBases[index % defaultBases.length]
      return venue.nameFor(base)
    }

    const createChart = (cell: HTMLElement, symbol: SymbolInfo, periodText?: string, timeAxisVisible = true): KLineChartPro => {
      const instance = new KLineChartPro({
        container: cell,
        theme: themeRef.current,
        locale: 'en-US',
        timezone: 'UTC',
        styles: {
          smoothness: 'medium',
          xAxis: { show: timeAxisVisible, ...(timeAxisVisible ? {} : { size: 0 }) }
        },
        symbol,
        period: PERIODS.find(p => p.text === periodText) ?? PERIODS.find(p => p.text === '15m') ?? PERIODS[0],
        periods: PERIODS,
        quickPeriods: ['1s', '1m', '5m', '15m', '1h', '4h', '1d'],
        mainIndicators: ['MA'],
        subIndicators: ['VOL'],
        onSymbolResolveError: error => {
          console.warn('symbol resolve failed:', error)
          setStatus({ text: `${error.name} unavailable`, kind: 'error' })
        },
        datafeed
      })
      instance.subscribeThemeChange(next => {
        if (next === themeRef.current) return
        setTheme(next)
        themeRef.current = next
        document.body.dataset.theme = next
        chartsRef.current.forEach(other => {
          if (other !== instance && other.getTheme() !== next) other.setTheme(next)
        })
        saveWorkspace()
      })
      return instance
    }

    const grid = createChartGrid({
      container,
      columns: named?.grid.columns ?? spec.columns,
      gap: 2,
      sync: {
        symbol: !restoring && saved?.links?.symbol === true,
        period: !restoring && saved?.links?.period === true,
        range: !restoring,
        crosshair: !restoring && saved?.links?.crosshair !== false,
        drawings: !restoring && saved?.links?.drawings === true
      },
      resizable: true,
      sizes: saved?.sizes,
      onResize: () => saveWorkspace(),
      sharedTimeAxis: spec.columns === 1 && spec.count > 1,
      createChart: (cell, index, { timeAxisVisible }) => {
        cell.addEventListener('pointerdown', () => {
          setActivePane(index)
        }, true)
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

    grid.setLayout(named?.charts.length ?? spec.count, named?.grid.columns ?? spec.columns)
    gridRef.current = grid
    chartsRef.current = grid.charts
    syncGroupRef.current = grid.syncGroup
    setActivePane(0)
    setLinkSymbol(grid.syncGroup?.getOptions().symbol ?? false)
    setLinkPeriod(grid.syncGroup?.getOptions().period ?? false)
    setLinkCrosshair(grid.syncGroup?.getOptions().crosshair !== false)
    highlightActivePane(0)
    ;(window as unknown as { __hypecharts: KLineChartPro[] }).__hypecharts = grid.charts

    const restoringCharts = grid.charts.slice()
    await Promise.all(restoringCharts.map(async (chart, index) => {
      if (states[index]) {
        try { await chart.applyWorkspace(states[index]!) } catch (err) { console.warn('workspace restore skipped:', err) }
      }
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
    setLinkCrosshair(grid.syncGroup?.getOptions().crosshair !== false)
    restoringRef.current = false
    saveWorkspace()
  }, [highlightActivePane, saveWorkspace])

  useEffect(() => {
    let cancelled = false
    const savedOnMount = readWorkspace()
    const startLayout = savedOnMount?.layout ?? '1x1'
    const savedVenues = savedOnMount?.cells
      .map(cell => cell.symbol?.split(':')[0])
      .filter((v): v is string => !!v)
    const requiredVenues = savedVenues?.length ? savedVenues : ['HYPERLIQUID']

    void createSuperchartsFeed(requiredVenues).then(async feed => {
      if (cancelled) return
      feedRef.current = feed.datafeed
      ;(window as unknown as { __superchartsFeed: typeof feed.datafeed }).__superchartsFeed = feed.datafeed
      liveVenuesRef.current = new Set(feed.venues)
      setLiveVenues(feed.venues)
      setStatus({
        text: feed.venues.length ? 'Online' : 'Offline',
        kind: feed.venues.length > 0 ? 'live' : 'simulated'
      })

      void feed.discoveryComplete.then(finalStatus => {
        if (cancelled) return
        setDiscovering(false)
        liveVenuesRef.current = new Set(finalStatus.venues)
        setLiveVenues(finalStatus.venues)
        setStatus(prev => prev.kind === 'error'
          ? prev
          : {
            text: finalStatus.venues.length ? 'Online' : 'Offline',
            kind: finalStatus.venues.length > 0 ? 'live' : 'simulated'
          })
      })

      await mountCharts(startLayout)
    }).catch(error => {
      console.error(error)
      if (!cancelled) setStatus({ text: 'Failed to start', kind: 'error' })
    })

    const timer = setInterval(() => {
      syncHeaderFromPane(activePaneRef.current)
      saveWorkspace()
    }, 1000)

    return () => {
      cancelled = true
      clearInterval(timer)
      gridRef.current?.destroy()
      gridRef.current = null
      chartsRef.current = []
    }
  }, [mountCharts, saveWorkspace, syncHeaderFromPane])

  const getTargetChart = (): KLineChartPro | undefined =>
    chartsRef.current[activePaneRef.current] ?? chartsRef.current[0]

  const recordRecent = (item: WatchlistItem) => {
    setRecents(prev => {
      const next = [item, ...prev.filter(x => x.id.toUpperCase() !== item.id.toUpperCase())].slice(0, 8)
      saveRecents(next)
      return next
    })
  }

  const applyQualifiedSymbol = (qualified: string, recentItem?: WatchlistItem) => {
    const target = getTargetChart()
    if (!target) return
    target.setSymbol(qualified)
    const sep = qualified.indexOf(':')
    const ex = sep > 0 ? qualified.slice(0, sep) : 'HYPERLIQUID'
    const rawTicker = sep > 0 ? qualified.slice(sep + 1) : qualified
    const exUpper = ex.toUpperCase() as Venue['key']
    const venue = VENUES.find(v => v.key === exUpper)
    const base = recentItem?.base ?? extractBaseTicker(rawTicker)
    if (venue) setActiveVenue(venue)
    setActiveBase(base)
    setActiveLabel(recentItem?.name && (rawTicker.startsWith('#') || rawTicker.startsWith('@')) ? recentItem.base : (rawTicker.includes(':') || rawTicker.includes('/') ? rawTicker : (venue ? venue.formatPair(base) : rawTicker)))
    setActiveSymbolId(qualified.toUpperCase())
    recordRecent(recentItem ?? {
      id: `${exUpper}:${rawTicker}`,
      exchange: exUpper,
      ticker: rawTicker,
      base,
      name: venue ? `${base} (${venue.label})` : rawTicker
    })
    saveWorkspace()
  }

  const selectVenue = async (venue: Venue) => {
    if (!liveVenuesRef.current.has(venue.key) && liveVenuesRef.current.size > 0) return
    if (venue.key === activeVenue.key) return
    const feed = feedRef.current
    if (feed?.searchSymbols) {
      try {
        const matches = await feed.searchSymbols(activeBase, { exchange: venue.key })
        const exact = matches.find(m => m.ticker.toUpperCase() === `${activeBase}USDT` || m.ticker.toUpperCase() === activeBase)
          ?? matches.find(m => m.ticker.toUpperCase() === `${activeBase}USDC`)
          ?? matches.find(m => extractBaseTicker(m.ticker).replace(/^1000|^K/, '') === activeBase.replace(/^1000|^K/, '') && m.ticker.toUpperCase().endsWith('USDT'))
          ?? matches.find(m => extractBaseTicker(m.symbol ?? m.ticker) === activeBase)
        if (exact) {
          applyQualifiedSymbol(`${venue.key}:${exact.ticker}`, {
            id: `${venue.key}:${exact.ticker}`,
            exchange: venue.key,
            ticker: exact.ticker,
            base: extractBaseTicker(exact.symbol ?? exact.ticker),
            name: exact.description ?? exact.symbol ?? exact.ticker
          })
          return
        }
        setStatus({ text: `${activeBase} not listed on ${venue.label} — ⌘K to search`, kind: 'error' })
        setTimeout(() => {
          setStatus(prev => prev.kind === 'error'
            ? {
              text: liveVenuesRef.current.size ? 'Online' : 'Offline',
              kind: liveVenuesRef.current.size > 0 ? 'live' : 'simulated'
            }
            : prev)
        }, 3200)
        return
      } catch {}
    }
    applyQualifiedSymbol(venue.nameFor(activeBase))
  }

  const selectLayout = (next: LayoutMode) => {
    setLayoutMenuOpen(false)
    if (next === layoutMode) return
    setLayoutMode(next)
    layoutModeRef.current = next
    void mountCharts(next).catch(error => {
      restoringRef.current = false
      setStatus({ text: String(error), kind: 'error' })
    })
  }

  const applyQuickRange = (range: QuickRange) => {
    const target = getTargetChart()
    if (!target) return
    const period = PERIODS.find(p => p.text === range.periodText)
    if (period) target.setPeriod(period)
    setActiveRange(range.label)
    setTimeout(() => {
      const core = target.getChart()
      core?.scrollToRealTime()
    }, 250)
  }

  const applyTheme = (next: SuperchartsTheme) => {
    const resolved = resolveTheme(next)
    setTheme(resolved.name)
    themeRef.current = resolved.name
    document.body.dataset.theme = resolved.name
    chartsRef.current.forEach(instance => {
      instance.setTheme(resolved.name)
    })
    setThemeMenuOpen(false)
    saveWorkspace()
  }

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {})
    } else {
      void document.exitFullscreen?.().catch(() => {})
    }
  }

  const toggleWatchlistItem = (item: WatchlistItem) => {
    setWatchlist(prev => {
      const exists = prev.some(x => x.id === item.id)
      const next = exists ? prev.filter(x => x.id !== item.id) : [item, ...prev]
      saveWatchlist(next)
      return next
    })
  }

  const removeWatchlistItem = (id: string) => {
    setWatchlist(prev => {
      const next = prev.filter(x => x.id !== id)
      saveWatchlist(next)
      return next
    })
  }

  const reorderWatchlistItem = (fromId: string, toId: string) => {
    setWatchlist(prev => {
      const fromIdx = prev.findIndex(x => x.id === fromId)
      const toIdx = prev.findIndex(x => x.id === toId)
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev
      const next = prev.slice()
      const [moved] = next.splice(fromIdx, 1)
      next.splice(toIdx, 0, moved)
      saveWatchlist(next)
      return next
    })
  }

  const resetWatchlist = () => {
    setWatchlist(DEFAULT_WATCHLIST)
    saveWatchlist(DEFAULT_WATCHLIST)
  }

  const toggleActiveInWatchlist = () => {
    const sep = activeSymbolId.indexOf(':')
    const rawTicker = sep > 0 ? activeSymbolId.slice(sep + 1) : activeBase
    toggleWatchlistItem({
      id: activeSymbolId,
      exchange: activeVenue.key,
      ticker: rawTicker,
      base: activeLabel,
      name: `${activeLabel} (${activeVenue.label})`
    })
  }

  const openWorkspaces = () => {
    openWorkspaceModal({
      theme: resolveTheme(theme).base,
      store: namedStoreRef.current,
      charts: () => chartsRef.current,
      grid: () => gridRef.current,
      syncGroup: () => syncGroupRef.current,
      columns: () => LAYOUT_SPECS[layoutMode].columns,
      onLoad: async workspace => {
        saveWorkspace()
        restoringRef.current = true
        const nextLayout: LayoutMode = workspace.charts.length >= 4
          ? '2x2'
          : workspace.charts.length === 2
            ? (workspace.grid.columns === 2 ? '1x2' : '2x1')
            : '1x1'
        setLayoutMode(nextLayout)
        layoutModeRef.current = nextLayout
        try {
          await mountCharts(nextLayout, workspace)
          const loadedTheme = resolveTheme(workspace.charts[0].theme).name
          setTheme(loadedTheme)
          themeRef.current = loadedTheme
          document.body.dataset.theme = loadedTheme
        } finally {
          restoringRef.current = false
        }
      }
    })
  }

  const paneCount = LAYOUT_SPECS[layoutMode].count

  return (
    <div className="sc-shell">
      {/* Top TradingView-style Command Bar */}
      <header className="sc-bar" role="banner">
        <div className="sc-bar-left">
          <a href="/" className="sc-brand" title="Back to HypeCharts home">
            <span className="sc-brand-symbol" aria-hidden="true" />
            <span className="sc-brand-tag">SUPERCHARTS</span>
          </a>

          <span className="sc-sep" aria-hidden="true" />

          {/* Unified Symbol Search Trigger + Active Quote + Watchlist Star */}
          <div className="sc-symbol-cluster">
            <button
              type="button"
              className="sc-symbol-trigger"
              onClick={() => setSearchModal({ open: true, mode: 'switch' })}
              title="Search symbols across all exchanges (Ctrl/⌘K)"
            >
              <svg className="sc-trigger-ico" viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <line x1="10.6" y1="10.6" x2="14" y2="14" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              <span className="sc-trigger-pair">{activeLabel}</span>
              <span className="sc-trigger-venue">{activeVenue.shortLabel}</span>
              {quotes[activeSymbolId] && (
                <span className="sc-trigger-quote">
                  <span className="sc-trigger-px">{formatPrice(quotes[activeSymbolId].price)}</span>
                  <span className={`sc-trigger-chg ${quotes[activeSymbolId].changePct >= 0 ? 'up' : 'down'}`}>
                    {quotes[activeSymbolId].changePct >= 0 ? '+' : ''}{quotes[activeSymbolId].changePct.toFixed(2)}%
                  </span>
                </span>
              )}
              <kbd className="sc-trigger-kbd">⌘K</kbd>
            </button>
            <button
              type="button"
              className={`sc-trigger-star${watchlistIds.has(activeSymbolId) ? ' active' : ''}`}
              aria-pressed={watchlistIds.has(activeSymbolId)}
              aria-label={watchlistIds.has(activeSymbolId) ? 'Remove active symbol from watchlist' : 'Add active symbol to watchlist'}
              title={watchlistIds.has(activeSymbolId) ? 'In watchlist (click to remove)' : 'Add current symbol to watchlist'}
              onClick={toggleActiveInWatchlist}
            >
              {watchlistIds.has(activeSymbolId) ? '★' : '☆'}
            </button>
          </div>
        </div>

        <div className="sc-bar-right">
          {/* Layout & Sync Popover */}
          <div className="sc-popover-anchor" ref={layoutMenuRef}>
            <button
              type="button"
              className={`sc-btn sc-btn-ghost${layoutMenuOpen ? ' active' : ''}`}
              onClick={() => setLayoutMenuOpen(v => !v)}
              aria-expanded={layoutMenuOpen}
              title="Chart layout & multi-pane sync"
            >
              <span className="sc-btn-svg"><LayoutIcon mode={layoutMode} /></span>
              <span>{LAYOUT_SPECS[layoutMode].label}</span>
              <span className="sc-caret" aria-hidden="true">▾</span>
            </button>

            {layoutMenuOpen && (
              <div className="sc-popover" role="menu">
                <div className="sc-popover-label">Layout</div>
                <div className="sc-popover-grid">
                  {(Object.keys(LAYOUT_SPECS) as LayoutMode[]).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      className={`sc-popover-layout${layoutMode === mode ? ' active' : ''}`}
                      onClick={() => selectLayout(mode)}
                    >
                      <LayoutIcon mode={mode} />
                      <span>{LAYOUT_SPECS[mode].label}</span>
                    </button>
                  ))}
                </div>
                {paneCount > 1 && (
                  <>
                    <div className="sc-popover-divider" />
                    <div className="sc-popover-label">Sync Across Panes</div>
                    <label className="sc-popover-check">
                      <input
                        type="checkbox"
                        checked={linkSymbol}
                        onChange={e => {
                          setLinkSymbol(e.target.checked)
                          syncGroupRef.current?.setOptions({ symbol: e.target.checked })
                          saveWorkspace()
                        }}
                      />
                      <span>Symbol</span>
                    </label>
                    <label className="sc-popover-check">
                      <input
                        type="checkbox"
                        checked={linkPeriod}
                        onChange={e => {
                          setLinkPeriod(e.target.checked)
                          syncGroupRef.current?.setOptions({ period: e.target.checked })
                          saveWorkspace()
                        }}
                      />
                      <span>Interval</span>
                    </label>
                    <label className="sc-popover-check">
                      <input
                        type="checkbox"
                        checked={linkCrosshair}
                        onChange={e => {
                          setLinkCrosshair(e.target.checked)
                          syncGroupRef.current?.setOptions({ crosshair: e.target.checked })
                          saveWorkspace()
                        }}
                      />
                      <span>Crosshair</span>
                    </label>
                    <label className="sc-popover-check">
                      <input
                        type="checkbox"
                        checked={linkDrawings}
                        onChange={e => {
                          setLinkDrawings(e.target.checked)
                          syncGroupRef.current?.setOptions({ drawings: e.target.checked })
                          saveWorkspace()
                        }}
                      />
                      <span>Drawings</span>
                    </label>
                  </>
                )}
              </div>
            )}
          </div>

          <button className="sc-btn sc-btn-plum" type="button" onClick={openWorkspaces}>Workspaces</button>

          <div className="sc-popover-anchor" ref={themeMenuRef}>
            <button
              className={`sc-icon-tool sc-theme-trigger${themeMenuOpen ? ' active' : ''}`}
              type="button"
              onClick={() => setThemeMenuOpen(v => !v)}
              title={`Theme: ${resolveTheme(theme).label}`}
              aria-label="Select theme"
              aria-expanded={themeMenuOpen}
            >
              <span
                className="sc-theme-swatch"
                style={{
                  background: resolveTheme(theme).colors.background ?? '#252627',
                  borderColor: resolveTheme(theme).colors.primary ?? '#bfb48f'
                }}
                aria-hidden="true"
              />
              <span>{resolveTheme(theme).label}</span>
            </button>

            {themeMenuOpen && (
              <div className="sc-popover" role="menu" aria-label="Color theme">
                <div className="sc-popover-label">Color Theme</div>
                <div className="sc-theme-list">
                  {availableThemes.map(item => (
                    <button
                      key={item.name}
                      type="button"
                      role="menuitemradio"
                      aria-checked={theme === item.name}
                      className={`sc-popover-layout sc-theme-option${theme === item.name ? ' active' : ''}`}
                      onClick={() => applyTheme(item.name)}
                    >
                      <span
                        className="sc-theme-swatch"
                        style={{
                          background: item.colors.background ?? '#252627',
                          borderColor: item.colors.primary ?? '#bfb48f'
                        }}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            className={`sc-icon-tool${isFullscreen ? ' active' : ''}`}
            type="button"
            onClick={toggleFullscreen}
            title="Toggle fullscreen"
            aria-label="Toggle fullscreen"
          >
            ⛶
          </button>

          <button
            className={`sc-icon-tool${watchlistOpen ? ' active' : ''}`}
            type="button"
            onClick={() => setWatchlistOpen(v => !v)}
            title="Toggle Watchlist (W)"
            aria-label="Toggle Watchlist"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <rect x="1.5" y="2.5" width="13" height="11" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <line x1="10" y1="2.5" x2="10" y2="13.5" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </button>
        </div>
      </header>

      {/* Main Workspace: Full-Width Chart Stage + Collapsible Watchlist */}
      <div className="sc-body-main">
        <main className={`sc-stage${pineEditorOpen && pineDock === 'right' ? ' sc-stage-row' : ''}`} aria-label="Supercharts workspace">
          <div id="sc-chart" ref={containerRef} className="sc-chart" />
          {pineEditorOpen && (
            <PineEditorPanel
              getActiveChart={() => chartsRef.current[activePaneRef.current] ?? chartsRef.current[0]}
              dock={pineDock}
              onToggleDock={() => setPineDock(d => d === 'bottom' ? 'right' : 'bottom')}
              onClose={() => setPineEditorOpen(false)}
              initialSharedCode={initialSharedPine}
            />
          )}
        </main>

        {watchlistOpen && (
          <WatchlistPanel
            items={watchlist}
            quotes={quotes}
            activeSymbolId={activeSymbolId}
            liveVenues={liveVenues}
            onSelect={item => applyQualifiedSymbol(item.id, item)}
            onRemove={removeWatchlistItem}
            onReorder={reorderWatchlistItem}
            onReset={resetWatchlist}
            onOpenAdd={initialQuery => setSearchModal({ open: true, mode: 'add-watchlist', initialQuery })}
            onClose={() => setWatchlistOpen(false)}
          />
        )}
      </div>

      {/* Bottom TradingView-style Quick-Range & Status Footer */}
      <footer className="sc-footer" role="contentinfo">
        <div className="sc-footer-left">
          <div className="sc-ranges" role="group" aria-label="Quick date range">
            {QUICK_RANGES.map(r => (
              <button
                key={r.label}
                type="button"
                className={`sc-range-btn${activeRange === r.label ? ' active' : ''}`}
                onClick={() => applyQuickRange(r)}
                title={`Jump to ${r.label} (${r.periodText} bars)`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <span className="sc-sep-sm" aria-hidden="true" />
          <button
            type="button"
            className={`sc-range-btn sc-pine-toggle${pineEditorOpen ? ' active' : ''}`}
            onClick={() => setPineEditorOpen(v => !v)}
            title="Toggle Pine Editor & Strategy Tester"
          >
            Pine Editor
          </button>
        </div>

        <div className="sc-footer-right">
          {paneCount > 1 && (
            <span className="sc-pane-badge">Pane {activePane + 1} / {paneCount}</span>
          )}

          <button
            type="button"
            className="sc-clock-btn"
            onClick={() => setClockUtc(v => !v)}
            title="Click to toggle UTC / Local time"
          >
            {clockText}
          </button>

          <span className="sc-sep-sm" aria-hidden="true" />

          {(() => {
            const isOnline = browserOnline && status.kind === 'live'
            const label = !browserOnline ? 'Offline' : status.text
            const title = isOnline && liveVenues.length
              ? `Online · ${liveVenues.length} ${liveVenues.length === 1 ? 'exchange' : 'exchanges'} connected`
              : label
            return (
              <span className={`sc-status-inline ${isOnline ? 'live' : 'error'}`} title={title} aria-live="polite">
                <svg className="sc-status-wifi" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M2.2 6.4a8.2 8.2 0 0 1 11.6 0M4.5 9a5 5 0 0 1 7 0M6.8 11.5a1.8 1.8 0 0 1 2.4 0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  <circle cx="8" cy="13.4" r="1" fill="currentColor" />
                  {!isOnline && <line x1="2.5" y1="2.5" x2="13.5" y2="13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />}
                </svg>
                <span>{label}</span>
              </span>
            )
          })()}

          <span className="sc-sep-sm" aria-hidden="true" />

          <button
            type="button"
            className="sc-help-btn"
            onClick={() => setShortcutsOpen(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            ?
          </button>
        </div>
      </footer>

      {/* Unified All-Exchange Symbol Search Modal */}
      <SymbolSearchModal
        open={searchModal.open}
        mode={searchModal.mode}
        initialQuery={searchModal.initialQuery}
        feed={feedRef.current}
        liveVenues={liveVenues}
        watchlistIds={watchlistIds}
        recents={recents}
        quotes={quotes}
        onClose={() => setSearchModal(s => ({ ...s, open: false, initialQuery: undefined }))}
        onSelectSymbol={applyQualifiedSymbol}
        onToggleWatchlist={toggleWatchlistItem}
      />

      {/* Keyboard Shortcuts Modal */}
      {shortcutsOpen && (
        <div className="sc-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShortcutsOpen(false) }}>
          <div className="sc-modal sc-modal-sm" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
            <div className="sc-modal-head">
              <span className="sc-modal-title">Keyboard Shortcuts</span>
              <button type="button" className="sc-modal-close" onClick={() => setShortcutsOpen(false)} aria-label="Close">✕</button>
            </div>
            <div className="sc-shortcuts-list">
              <div className="sc-shortcut-row"><span>Symbol Search (all exchanges)</span><span><kbd>Ctrl/⌘</kbd> <kbd>K</kbd></span></div>
              <div className="sc-shortcut-row"><span>Chart Quick Search</span><span><kbd>/</kbd></span></div>
              <div className="sc-shortcut-row"><span>Next / Prev watchlist symbol</span><span><kbd>Alt</kbd> <kbd>↑</kbd>/<kbd>↓</kbd></span></div>
              <div className="sc-shortcut-row"><span>Toggle Watchlist sidebar</span><span><kbd>W</kbd></span></div>
              <div className="sc-shortcut-row"><span>Undo / Redo drawings &amp; layout</span><span><kbd>Ctrl/⌘</kbd> <kbd>Z</kbd></span></div>
              <div className="sc-shortcut-row"><span>Delete selected drawing</span><span><kbd>Del</kbd> / <kbd>⌫</kbd></span></div>
              <div className="sc-shortcut-row"><span>Keyboard shortcuts help</span><span><kbd>?</kbd></span></div>
              <div className="sc-shortcut-row"><span>Close dialog / cancel tool</span><span><kbd>Esc</kbd></span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
