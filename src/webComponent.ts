import type { BuiltinExchange, ChartFeatures, ChartPro } from './types'

const VALID_EXCHANGES = new Set<BuiltinExchange>([
  'binance', 'hyperliquid', 'bybit', 'okx', 'coinbase', 'kraken', 'kucoin', 'dydx', 'lighter'
])

const parseBoolAttr = (el: HTMLElement, name: string): boolean | undefined => {
  if (!el.hasAttribute(name)) return undefined
  const raw = (el.getAttribute(name) ?? '').trim().toLowerCase()
  if (raw === '' || raw === 'true' || raw === '1' || raw === 'yes') return true
  if (raw === 'false' || raw === '0' || raw === 'no') return false
  return undefined
}

const parseListAttr = (el: HTMLElement, name: string): string[] | undefined => {
  if (!el.hasAttribute(name)) return undefined
  const raw = (el.getAttribute(name) ?? '').trim()
  if (!raw) return []
  return raw.split(',').map(s => s.trim()).filter(Boolean)
}

export function parseElementFeatures (el: HTMLElement): ChartFeatures {
  const features: ChartFeatures = {}
  const map: Array<[string, keyof ChartFeatures]> = [
    ['header', 'header'],
    ['symbol-search', 'symbolSearch'],
    ['compare', 'compare'],
    ['timeframes', 'timeframes'],
    ['indicators', 'indicators'],
    ['replay', 'replay'],
    ['chart-type', 'chartType'],
    ['settings', 'settings'],
    ['fullscreen', 'fullscreen'],
    ['screenshot', 'screenshot'],
    ['undo-redo', 'undoRedo'],
    ['workspaces', 'workspaces'],
    ['object-tree', 'objectTree'],
    ['drawing-bar', 'drawingBar'],
    ['context-menu', 'contextMenu']
  ]
  for (const [attr, key] of map) {
    const val = parseBoolAttr(el, attr)
    if (val !== undefined) features[key] = val
  }
  return features
}

export interface HypeChartElementInstance extends HTMLElement {
  readonly chart: ChartPro | null
}

/**
 * Registers the `<hype-chart>` Custom Element for zero-bundler HTML embedding.
 * Safe to call multiple times or in SSR environments (no-ops when `customElements` is absent).
 */
export function defineHypeChartElement (tagName = 'hype-chart'): void {
  if (typeof window === 'undefined' || typeof customElements === 'undefined' || typeof HTMLElement === 'undefined') return
  if (customElements.get(tagName)) return

  class HypeChartElement extends HTMLElement implements HypeChartElementInstance {
    static observedAttributes = ['symbol', 'period', 'theme', 'locale', 'timezone', 'watermark', 'price-axis-position']
    private _chart: ChartPro | null = null
    private _host: HTMLDivElement | null = null
    private _unsubs: Array<() => void> = []
    private _connected = false

    get chart (): ChartPro | null {
      return this._chart
    }

    connectedCallback (): void {
      if (this._connected) return
      this._connected = true
      if (!this.style.display) this.style.display = 'block'
      if (!this.style.width) this.style.width = '100%'
      if (!this.style.height) this.style.height = '500px'

      const host = document.createElement('div')
      host.style.width = '100%'
      host.style.height = '100%'
      this.replaceChildren(host)
      this._host = host

      const exAttr = (this.getAttribute('exchange') ?? 'binance').trim().toLowerCase() as BuiltinExchange
      const exchange: BuiltinExchange = VALID_EXCHANGES.has(exAttr) ? exAttr : 'binance'
      const features = parseElementFeatures(this)

      void import('./KLineChartPro').then(({ default: KLineChartPro }) => {
        if (!this._connected || this._host !== host) return
        const axisAttr = this.getAttribute('price-axis-position')
        const priceAxisPosition = axisAttr === 'left' || axisAttr === 'right' ? axisAttr : undefined
        const watermarkAttr = this.getAttribute('watermark')
        const watermark = watermarkAttr === null ? undefined : watermarkAttr === 'false' ? false : watermarkAttr === 'true' || watermarkAttr === '' ? true : watermarkAttr
        const shortcutsAttr = parseBoolAttr(this, 'shortcuts')
        const chart = new KLineChartPro({
          container: host,
          exchange,
          symbol: this.getAttribute('symbol') ?? 'BTCUSDT',
          period: this.getAttribute('period') ?? '1h',
          theme: this.getAttribute('theme') ?? 'dark',
          locale: this.getAttribute('locale') ?? 'en-US',
          timezone: this.getAttribute('timezone') ?? 'Etc/UTC',
          watermark,
          priceAxisPosition,
          shortcuts: shortcutsAttr,
          storageKeyPrefix: this.getAttribute('storage-prefix') ?? undefined,
          mainIndicators: parseListAttr(this, 'main-indicators'),
          subIndicators: parseListAttr(this, 'sub-indicators'),
          drawingBarVisible: features.drawingBar ?? true,
          features
        })
        this._chart = chart
        const forward = <K extends import('./events').ChartEventName>(event: K, domEvent: string) => {
          this._unsubs.push(chart.on(event, detail => {
            this.dispatchEvent(new CustomEvent(domEvent, { detail, bubbles: true, composed: true }))
          }))
        }
        forward('selection', 'hypechart:selection')
        forward('theme', 'hypechart:theme')
        forward('crosshair', 'hypechart:crosshair')
        forward('visibleRange', 'hypechart:visible-range')
        forward('click', 'hypechart:click')
        forward('orderMove', 'hypechart:order-move')
        forward('orderCancel', 'hypechart:order-cancel')
        forward('alertMove', 'hypechart:alert-move')
        forward('alertDelete', 'hypechart:alert-delete')
        forward('dispose', 'hypechart:dispose')
        this.dispatchEvent(new CustomEvent('hypechart:ready', { detail: { chart } }))
      })
    }

    attributeChangedCallback (name: string, oldValue: string | null, newValue: string | null): void {
      if (!this._chart || oldValue === newValue || newValue === null) return
      if (name === 'symbol') void this._chart.setSelection({ symbol: newValue }).catch(() => {})
      else if (name === 'period') void this._chart.setSelection({ period: newValue }).catch(() => {})
      else if (name === 'theme') this._chart.setTheme(newValue)
      else if (name === 'locale') this._chart.setLocale(newValue)
      else if (name === 'timezone') this._chart.setTimezone(newValue)
      else if (name === 'watermark') this._chart.setWatermark(newValue === 'false' ? false : newValue === 'true' || newValue === '' ? true : newValue)
      else if (name === 'price-axis-position' && (newValue === 'left' || newValue === 'right')) this._chart.setPriceAxisPosition(newValue)
    }

    disconnectedCallback (): void {
      this._connected = false
      for (const fn of this._unsubs) fn()
      this._unsubs = []
      this._chart?.dispose()
      this._chart = null
      this._host?.remove()
      this._host = null
    }
  }

  customElements.define(tagName, HypeChartElement)
}
