import type { ChartGridSizes, ChartWorkspaceState } from '../../../src'
import type { Period, SymbolInfo } from '../../../src/types'

export interface Venue {
  key: 'HYPERLIQUID' | 'BINANCE' | 'BINANCE_FUTURES' | 'BYBIT' | 'OKX' | 'COINBASE' | 'KRAKEN' | 'KUCOIN' | 'DYDX' | 'LIGHTER'
  label: string
  shortLabel: string
  badge: string
  markets: Array<'perp' | 'spot' | 'hip3' | 'outcome'>
  nameFor: (baseTicker: string) => string
  formatPair: (baseTicker: string) => string
}

export const VENUES: Venue[] = [
  {
    key: 'HYPERLIQUID',
    label: 'Hyperliquid',
    shortLabel: 'HL',
    badge: 'PERP',
    markets: ['perp', 'spot', 'hip3', 'outcome'],
    nameFor: base => `HYPERLIQUID:${base}`,
    formatPair: base => `${base}-PERP`
  },
  {
    key: 'BINANCE',
    label: 'Binance Spot',
    shortLabel: 'BINANCE',
    badge: 'SPOT',
    markets: ['spot'],
    nameFor: base => `BINANCE:${base}USDT`,
    formatPair: base => `${base}/USDT`
  },
  {
    key: 'BINANCE_FUTURES',
    label: 'Binance Futures',
    shortLabel: 'BINANCE-F',
    badge: 'PERP',
    markets: ['perp'],
    nameFor: base => `BINANCE_FUTURES:${base}USDT`,
    formatPair: base => `${base}USDT.P`
  },
  {
    key: 'BYBIT',
    label: 'Bybit Perp',
    shortLabel: 'BYBIT',
    badge: 'PERP',
    markets: ['perp'],
    nameFor: base => `BYBIT:${base}USDT`,
    formatPair: base => `${base}USDT.P`
  },
  {
    key: 'OKX',
    label: 'OKX Spot',
    shortLabel: 'OKX',
    badge: 'SPOT',
    markets: ['spot'],
    nameFor: base => `OKX:${base}-USDT`,
    formatPair: base => `${base}/USDT`
  },
  {
    key: 'COINBASE',
    label: 'Coinbase',
    shortLabel: 'COINBASE',
    badge: 'SPOT',
    markets: ['spot'],
    nameFor: base => `COINBASE:${base}-USD`,
    formatPair: base => `${base}/USD`
  },
  {
    key: 'KRAKEN',
    label: 'Kraken',
    shortLabel: 'KRAKEN',
    badge: 'SPOT',
    markets: ['spot'],
    nameFor: base => `KRAKEN:${base}/USD`,
    formatPair: base => `${base}/USD`
  },
  {
    key: 'KUCOIN',
    label: 'KuCoin',
    shortLabel: 'KUCOIN',
    badge: 'SPOT',
    markets: ['spot'],
    nameFor: base => `KUCOIN:${base}-USDT`,
    formatPair: base => `${base}/USDT`
  },
  {
    key: 'DYDX',
    label: 'dYdX v4',
    shortLabel: 'dYdX',
    badge: 'PERP',
    markets: ['perp'],
    nameFor: base => `DYDX:${base}-USD`,
    formatPair: base => `${base}-PERP`
  },
  {
    key: 'LIGHTER',
    label: 'Lighter',
    shortLabel: 'LIGHTER',
    badge: 'PERP',
    markets: ['perp', 'spot'],
    nameFor: base => `LIGHTER:${base}`,
    formatPair: base => `${base}-PERP`
  }
]

export const PERIODS: Period[] = [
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

export interface WatchlistItem {
  /** Qualified symbol name, e.g. HYPERLIQUID:BTC or BINANCE:ETHUSDT */
  id: string
  exchange: Venue['key']
  ticker: string
  base: string
  name: string
}

export const DEFAULT_WATCHLIST: WatchlistItem[] = [
  { id: 'HYPERLIQUID:BTC', exchange: 'HYPERLIQUID', ticker: 'BTC', base: 'BTC', name: 'Bitcoin Perp' },
  { id: 'HYPERLIQUID:ETH', exchange: 'HYPERLIQUID', ticker: 'ETH', base: 'ETH', name: 'Ethereum Perp' },
  { id: 'HYPERLIQUID:SOL', exchange: 'HYPERLIQUID', ticker: 'SOL', base: 'SOL', name: 'Solana Perp' },
  { id: 'HYPERLIQUID:HYPE', exchange: 'HYPERLIQUID', ticker: 'HYPE', base: 'HYPE', name: 'Hyperliquid Perp' },
  { id: 'HYPERLIQUID:ARB', exchange: 'HYPERLIQUID', ticker: 'ARB', base: 'ARB', name: 'Arbitrum Perp' },
  { id: 'HYPERLIQUID:SUI', exchange: 'HYPERLIQUID', ticker: 'SUI', base: 'SUI', name: 'Sui Perp' },
  { id: 'BINANCE:BTCUSDT', exchange: 'BINANCE', ticker: 'BTCUSDT', base: 'BTC', name: 'Bitcoin / USDT' },
  { id: 'BINANCE:ETHUSDT', exchange: 'BINANCE', ticker: 'ETHUSDT', base: 'ETH', name: 'Ethereum / USDT' },
  { id: 'BINANCE:SOLUSDT', exchange: 'BINANCE', ticker: 'SOLUSDT', base: 'SOL', name: 'Solana / USDT' },
  { id: 'BINANCE:DOGEUSDT', exchange: 'BINANCE', ticker: 'DOGEUSDT', base: 'DOGE', name: 'Dogecoin / USDT' },
  { id: 'BINANCE_FUTURES:BTCUSDT', exchange: 'BINANCE_FUTURES', ticker: 'BTCUSDT', base: 'BTC', name: 'BTC USDT-M Perp' },
  { id: 'BINANCE_FUTURES:ETHUSDT', exchange: 'BINANCE_FUTURES', ticker: 'ETHUSDT', base: 'ETH', name: 'ETH USDT-M Perp' },
  { id: 'BINANCE_FUTURES:SOLUSDT', exchange: 'BINANCE_FUTURES', ticker: 'SOLUSDT', base: 'SOL', name: 'SOL USDT-M Perp' },
  { id: 'BINANCE_FUTURES:XRPUSDT', exchange: 'BINANCE_FUTURES', ticker: 'XRPUSDT', base: 'XRP', name: 'XRP USDT-M Perp' }
]

export type LayoutMode = '1x1' | '2x1' | '1x2' | '2x2'

export const LAYOUT_SPECS: Record<LayoutMode, { count: number, columns: number, label: string, title: string }> = {
  '1x1': { count: 1, columns: 1, label: 'Single', title: 'Single chart (1×1)' },
  '2x1': { count: 2, columns: 1, label: '2 Rows', title: 'Horizontal split (2×1)' },
  '1x2': { count: 2, columns: 2, label: '2 Cols', title: 'Vertical split (1×2)' },
  '2x2': { count: 4, columns: 2, label: 'Quad', title: 'Quad grid (2×2)' }
}

export interface QuickRange {
  label: string
  periodText: string
  days: number | 'ytd' | 'all'
}

export const QUICK_RANGES: QuickRange[] = [
  { label: '1D', periodText: '5m', days: 1 },
  { label: '5D', periodText: '15m', days: 5 },
  { label: '1M', periodText: '1h', days: 30 },
  { label: '3M', periodText: '4h', days: 90 },
  { label: '6M', periodText: '1d', days: 180 },
  { label: 'YTD', periodText: '1d', days: 'ytd' },
  { label: '1Y', periodText: '1d', days: 365 },
  { label: 'ALL', periodText: '1w', days: 'all' }
]

export const INITIAL_VENUE = VENUES[0]

export const initialSymbol: SymbolInfo = {
  ticker: 'BTC',
  name: 'Bitcoin',
  shortName: 'BTC-PERP',
  exchange: 'HYPERLIQUID',
  market: 'perp',
  pricePrecision: 1,
  volumePrecision: 2
}

export const WORKSPACE_KEY = 'hypecharts-supercharts:workspace-v1'
export const WATCHLIST_KEY = 'hypecharts-supercharts:watchlist-v1'
export const RECENTS_KEY = 'hypecharts-supercharts:recents-v1'
export const UI_PREFS_KEY = 'hypecharts-supercharts:ui-v1'

export type SuperchartsTheme = string

export interface SavedCell { symbol?: string, period?: string, state?: ChartWorkspaceState }
export interface SavedWorkspace {
  layout: LayoutMode
  theme?: SuperchartsTheme
  cells: SavedCell[]
  sizes?: Partial<ChartGridSizes>
  links?: { symbol: boolean, period: boolean, crosshair?: boolean, drawings?: boolean }
}

export function readWorkspace (): SavedWorkspace | null {
  try {
    const raw = localStorage.getItem(WORKSPACE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SavedWorkspace
    if (!(parsed.layout in LAYOUT_SPECS) || !Array.isArray(parsed.cells)) return null
    return parsed
  } catch {
    return null
  }
}

export function readWatchlist (): WatchlistItem[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY)
    if (!raw) return DEFAULT_WATCHLIST
    const parsed = JSON.parse(raw) as WatchlistItem[]
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_WATCHLIST
    return parsed
  } catch {
    return DEFAULT_WATCHLIST
  }
}

export function saveWatchlist (items: WatchlistItem[]): void {
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(items))
  } catch {}
}

export function readRecents (): WatchlistItem[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as WatchlistItem[]
    return Array.isArray(parsed) ? parsed.slice(0, 8) : []
  } catch {
    return []
  }
}

export function saveRecents (items: WatchlistItem[]): void {
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(items.slice(0, 8)))
  } catch {}
}

export function readUiPrefs (): { watchlistOpen: boolean, clockUtc: boolean } {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY)
    if (!raw) return { watchlistOpen: true, clockUtc: true }
    const parsed = JSON.parse(raw) as Partial<{ watchlistOpen: boolean, clockUtc: boolean }>
    return {
      watchlistOpen: parsed.watchlistOpen !== false,
      clockUtc: parsed.clockUtc !== false
    }
  } catch {
    return { watchlistOpen: true, clockUtc: true }
  }
}

export function saveUiPrefs (prefs: { watchlistOpen: boolean, clockUtc: boolean }): void {
  try {
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs))
  } catch {}
}

export function extractBaseTicker (ticker: string): string {
  return ticker.replace(/-PERP|USDT\.P|\/USDT|USDT$|USD$/i, '').toUpperCase() || ticker.toUpperCase()
}

export function formatPrice (price: number): string {
  if (!Number.isFinite(price)) return '—'
  if (price >= 1000) return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (price >= 1) return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  return price.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })
}
