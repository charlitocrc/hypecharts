import { describe, expect, it, vi } from 'vitest'
import {
  getTheme,
  getThemes,
  registerTheme,
  resolveTheme,
  subscribeThemes,
  themeToCanvasStyles,
  themeToCssVars,
  unregisterTheme
} from './theme'

describe('theme API', () => {
  it('exposes the 5 built-in themes (dark, black, graphite, matrix, light)', () => {
    const names = getThemes().map(t => t.name)
    expect(names).toEqual(expect.arrayContaining(['dark', 'black', 'graphite', 'matrix', 'light']))
    expect(getTheme('matrix')?.colors.primary).toBe('#00ff66')
    expect(getTheme('black')?.colors.background).toBe('#000000')
    expect(getTheme('graphite')?.colors.background).toBe('#2c3036')
  })

  it('registers, resolves, notifies subscribers, and unregisters custom themes', () => {
    const listener = vi.fn()
    const unsub = subscribeThemes(listener)

    const registered = registerTheme('cyberpunk', {
      label: 'Cyberpunk',
      base: 'dark',
      colors: {
        background: '#0b0014',
        primary: '#ff2a85',
        up: '#00f5d4',
        down: '#ff2a85',
        grid: '#1d0a2e'
      },
      styles: {
        grid: { show: true }
      }
    })

    expect(listener).toHaveBeenCalledTimes(1)
    expect(registered.name).toBe('cyberpunk')
    expect(resolveTheme('cyberpunk').colors.primary).toBe('#ff2a85')

    const vars = themeToCssVars(registered)
    expect(vars['--klinecharts-pro-background-color']).toBe('#0b0014')
    expect(vars['--klinecharts-pro-primary-color']).toBe('#ff2a85')

    const canvas = themeToCanvasStyles(registered) as any
    expect(canvas.grid.horizontal.color).toBe('#1d0a2e')
    expect(canvas.grid.show).toBe(true)
    expect(canvas.candle.bar.upColor).toBe('#00f5d4')
    expect(canvas.candle.bar.downColor).toBe('#ff2a85')

    expect(unregisterTheme('cyberpunk')).toBe(true)
    expect(unregisterTheme('dark')).toBe(false)
    expect(getTheme('cyberpunk')).toBeUndefined()
    unsub()
  })

  it('resolves inline ThemeDefinition objects without registering them', () => {
    const inline = resolveTheme({
      label: 'Midnight Blue',
      base: 'dark',
      colors: { background: '#071226', primary: '#38bdf8' }
    })
    expect(inline.name).toBe('Midnight Blue')
    expect(inline.base).toBe('dark')
    expect(themeToCssVars(inline)['--klinecharts-pro-background-color']).toBe('#071226')
    expect(getTheme('Midnight Blue')).toBeUndefined()
  })
})
