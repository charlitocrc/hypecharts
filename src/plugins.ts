import type { ChartEventListener, ChartEventName } from './events'
import type { ChartContextMenuContext, ChartContextMenuItem, ChartCustomShortcut, ChartHeaderButton, ChartPro } from './types'

export type ChartContextMenuProvider = (ctx: ChartContextMenuContext) => ChartContextMenuItem[] | undefined | void

export interface ChartPluginContext {
  readonly chart: ChartPro
  on<K extends ChartEventName> (event: K, listener: ChartEventListener<K>): () => void
  addHeaderButton (button: ChartHeaderButton): () => void
  addContextMenuProvider (provider: ChartContextMenuProvider): () => void
  registerShortcut (shortcut: ChartCustomShortcut): () => void
}

export interface ChartPlugin {
  /** Unique plugin identifier (prevents duplicate installation and allows `removePlugin(id)`) */
  id: string
  /** Optional human-readable name */
  name?: string
  /** Invoked when installed on a chart; may return a cleanup function */
  setup (ctx: ChartPluginContext): void | (() => void)
}

interface PluginHost {
  readonly chart: ChartPro
  on<K extends ChartEventName> (event: K, listener: ChartEventListener<K>): () => void
  addHeaderButton (button: ChartHeaderButton): () => void
  addContextMenuProvider (provider: ChartContextMenuProvider): () => void
  registerShortcut (shortcut: ChartCustomShortcut): () => void
}

interface InstalledPlugin {
  plugin: ChartPlugin
  cleanups: Array<() => void>
}

/**
 * Manages scoped `ChartPlugin` instances for a single chart, tracking all
 * event listeners, header buttons, context menu providers, and shortcuts so
 * `removePlugin(id)` or `dispose()` tears them down cleanly.
 */
export class ChartPluginManager {
  private _host: PluginHost
  private _installed = new Map<string, InstalledPlugin>()
  private _disposed = false

  constructor (host: PluginHost) {
    this._host = host
  }

  use (plugin: ChartPlugin): () => void {
    if (this._disposed) return () => {}
    const id = plugin?.id?.trim()
    if (!id) throw new Error('ChartPlugin requires a non-empty `id`')
    if (this._installed.has(id)) {
      this.remove(id)
    }

    const cleanups: Array<() => void> = []
    const track = (fn: () => void): (() => void) => {
      let active = true
      const wrapped = () => {
        if (!active) return
        active = false
        try { fn() } catch (e) { console.error(`Plugin '${id}' cleanup failed`, e) }
      }
      cleanups.push(wrapped)
      return wrapped
    }

    const ctx: ChartPluginContext = {
      chart: this._host.chart,
      on: (event, listener) => track(this._host.on(event, listener)),
      addHeaderButton: button => track(this._host.addHeaderButton(button)),
      addContextMenuProvider: provider => track(this._host.addContextMenuProvider(provider)),
      registerShortcut: shortcut => track(this._host.registerShortcut(shortcut))
    }

    const record: InstalledPlugin = { plugin, cleanups }
    this._installed.set(id, record)

    try {
      const teardown = plugin.setup(ctx)
      if (typeof teardown === 'function') {
        cleanups.push(() => {
          try { teardown() } catch (e) { console.error(`Plugin '${id}' teardown failed`, e) }
        })
      }
    } catch (e) {
      this.remove(id)
      console.error(`Plugin '${id}' setup failed`, e)
    }

    return () => { this.remove(id) }
  }

  remove (id: string): boolean {
    const entry = this._installed.get(id)
    if (!entry) return false
    this._installed.delete(id)
    for (let i = entry.cleanups.length - 1; i >= 0; i--) {
      try { entry.cleanups[i]() } catch (e) { console.error(`Plugin '${id}' cleanup failed`, e) }
    }
    entry.cleanups.length = 0
    return true
  }

  list (): string[] {
    return [...this._installed.keys()]
  }

  has (id: string): boolean {
    return this._installed.has(id)
  }

  dispose (): void {
    if (this._disposed) return
    this._disposed = true
    for (const id of [...this._installed.keys()].reverse()) {
      this.remove(id)
    }
  }
}
