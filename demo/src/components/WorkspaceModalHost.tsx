import { render } from 'solid-js/web'
import { createComponent } from 'solid-js'
import WorkspaceModal from '../../../src/widget/workspace-modal'
import type { ChartGrid, ChartSyncGroup, ChartWorkspaceState, KLineChartPro, NamedWorkspace } from '../../../src'
import type { createWorkspaceStore } from '../../../src/workspace'

export type DemoWorkspaceStore = ReturnType<typeof createWorkspaceStore>

export interface OpenWorkspaceModalOptions {
  theme: 'dark' | 'light'
  store: DemoWorkspaceStore
  charts: () => KLineChartPro[]
  grid: () => ChartGrid | null
  syncGroup: () => ChartSyncGroup | null
  columns: () => number
  onLoad: (workspace: NamedWorkspace) => Promise<void>
}

/** Mounts the library's SolidJS WorkspaceModal cleanly from React event handlers. */
export function openWorkspaceModal (options: OpenWorkspaceModalOptions): void {
  const host = document.createElement('div')
  host.className = 'klinecharts-pro'
  host.dataset.theme = options.theme
  host.style.cssText = 'position:fixed;inset:0;z-index:1000;'
  document.body.appendChild(host)
  let dispose: (() => void) | undefined
  const close = (): void => {
    dispose?.()
    host.remove()
  }
  dispose = render(() => createComponent(WorkspaceModal as any, {
    locale: 'en-US',
    store: options.store,
    capture: (): ChartWorkspaceState[] => options.charts().map(chart => chart.getWorkspace()),
    grid: () => {
      const sync = options.syncGroup()
      return {
        columns: options.columns(),
        sizes: options.grid()?.getSizes(),
        links: {
          symbol: sync?.getOptions().symbol ?? false,
          period: sync?.getOptions().period ?? false,
          range: sync?.getOptions().range ?? true,
          crosshair: sync?.getOptions().crosshair ?? true
        }
      }
    },
    load: options.onLoad,
    onClose: close
  }), host)
}
