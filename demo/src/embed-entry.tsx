import { HypeChart, type BuiltinExchange, type ChartFeatures } from '../../src'

const VALID_EXCHANGES = new Set<BuiltinExchange>([
  'binance', 'hyperliquid', 'bybit', 'okx', 'coinbase', 'kraken', 'kucoin', 'dydx', 'lighter'
])

const params = new URLSearchParams(window.location.search)
const boolParam = (key: string): boolean | undefined => {
  const v = params.get(key)
  if (v === null) return undefined
  if (v === '1' || v === 'true') return true
  if (v === '0' || v === 'false') return false
  return undefined
}
const listParam = (key: string): string[] | undefined => {
  const v = params.get(key)
  if (v === null) return undefined
  return v.trim() === '' ? [] : v.split(',').map(s => s.trim()).filter(Boolean)
}

const rawEx = (params.get('exchange') ?? 'binance').toLowerCase() as BuiltinExchange
const exchange: BuiltinExchange = VALID_EXCHANGES.has(rawEx) ? rawEx : 'binance'

const features: ChartFeatures = {
  header: boolParam('header'),
  symbolSearch: boolParam('symbolSearch'),
  compare: boolParam('compare'),
  timeframes: boolParam('timeframes'),
  indicators: boolParam('indicators'),
  replay: boolParam('replay'),
  chartType: boolParam('chartType'),
  settings: boolParam('settings'),
  fullscreen: boolParam('fullscreen'),
  screenshot: boolParam('screenshot'),
  undoRedo: boolParam('undoRedo'),
  workspaces: boolParam('workspaces'),
  objectTree: boolParam('objectTree'),
  drawingBar: boolParam('drawingBar'),
  contextMenu: boolParam('contextMenu')
}

const container = document.getElementById('root')!
new HypeChart({
  container,
  exchange,
  symbol: params.get('symbol') ?? 'BTCUSDT',
  period: params.get('period') ?? '1h',
  theme: params.get('theme') ?? 'dark',
  locale: params.get('locale') ?? 'en-US',
  timezone: params.get('timezone') ?? 'Etc/UTC',
  mainIndicators: listParam('mainIndicators'),
  subIndicators: listParam('subIndicators'),
  drawingBarVisible: features.drawingBar ?? true,
  features
})
