import { describe, expect, it, vi } from 'vitest'
import { ChartPluginManager, type ChartPlugin } from './plugins'

describe('ChartPluginManager', () => {
  it('installs plugins, tracks scoped registrations, and cleans up on remove/dispose', () => {
    const cleanups: string[] = []
    const mgr = new ChartPluginManager({
      chart: {} as any,
      on: () => () => { cleanups.push('event') },
      addHeaderButton: () => () => { cleanups.push('button') },
      addContextMenuProvider: () => () => { cleanups.push('menu') },
      registerShortcut: () => () => { cleanups.push('shortcut') }
    })

    const plugin: ChartPlugin = {
      id: 'demo-plugin',
      setup (ctx) {
        ctx.on('theme', () => {})
        ctx.addHeaderButton({ id: 'btn', text: 'Demo', onClick: () => {} })
        ctx.addContextMenuProvider(() => [])
        ctx.registerShortcut({ combo: 'Alt+D', handler: () => {} })
        return () => { cleanups.push('teardown') }
      }
    }

    const uninstall = mgr.use(plugin)
    expect(mgr.list()).toEqual(['demo-plugin'])
    expect(mgr.has('demo-plugin')).toBe(true)

    uninstall()
    expect(mgr.list()).toEqual([])
    expect(cleanups).toEqual(['teardown', 'shortcut', 'menu', 'button', 'event'])
  })

  it('replaces existing plugin with the same id and isolates setup errors', () => {
    const tornDown: string[] = []
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const mgr = new ChartPluginManager({
      chart: {} as any,
      on: () => () => {},
      addHeaderButton: () => () => {},
      addContextMenuProvider: () => () => {},
      registerShortcut: () => () => {}
    })

    mgr.use({ id: 'p1', setup: () => () => { tornDown.push('v1') } })
    mgr.use({ id: 'p1', setup: () => () => { tornDown.push('v2') } })
    expect(tornDown).toEqual(['v1'])
    expect(mgr.list()).toEqual(['p1'])

    mgr.use({
      id: 'broken',
      setup () { throw new Error('boom') }
    })
    expect(mgr.has('broken')).toBe(false)

    mgr.dispose()
    expect(tornDown).toEqual(['v1', 'v2'])
    expect(mgr.list()).toEqual([])
    errSpy.mockRestore()
  })
})
