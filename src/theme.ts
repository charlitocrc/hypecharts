import type { DeepPartial, Styles } from 'klinecharts'

export type BaseTheme = 'dark' | 'light'

export interface ThemeColors {
  background?: string
  popoverBackground?: string
  tooltipBackground?: string
  border?: string
  primary?: string
  hoverBackground?: string
  text?: string
  textSecondary?: string
  grid?: string
  up?: string
  down?: string
  axisLine?: string
  axisText?: string
  crosshair?: string
}

export type ThemeDensity = 'compact' | 'comfortable'

export interface ThemeTypography {
  fontFamily?: string
  monoFontFamily?: string
  fontSize?: number
}

export interface ThemeRadius {
  sm?: number | string
  md?: number | string
  lg?: number | string
}

export interface ThemeDefinition {
  /** Human-readable name displayed in Settings and theme pickers */
  label?: string
  /** Underlying light/dark base ('dark' by default) */
  base?: BaseTheme
  /** Semantic color tokens mapped to both UI chrome and chart canvas */
  colors?: ThemeColors
  /** Typography tokens applied to UI chrome and chart canvas axes/tooltips */
  typography?: ThemeTypography
  /** Border-radius tokens for UI controls and popovers */
  radius?: ThemeRadius
  /** UI spacing density (`'comfortable'` by default) */
  density?: ThemeDensity
  /** Optional raw KLineChart canvas style overrides merged on top of colors */
  styles?: DeepPartial<Styles>
}

export interface RegisteredTheme extends ThemeDefinition {
  name: string
  label: string
  base: BaseTheme
  colors: ThemeColors
}

const BUILTIN_THEMES: Array<[string, ThemeDefinition]> = [
  ['dark', {
    label: 'Dark',
    base: 'dark',
    colors: {
      background: '#1d1e20',
      popoverBackground: '#2a282c',
      tooltipBackground: '#1c1c1f',
      border: '#3a373c',
      primary: '#bfb48f',
      hoverBackground: 'rgba(191, 180, 143, 0.14)',
      text: '#f2efe9',
      textSecondary: '#a7a19a',
      grid: '#2e2f33',
      up: '#2dc08e',
      down: '#f92855',
      axisLine: '#3a373c',
      axisText: '#a7a19a',
      crosshair: '#bfb48f'
    }
  }],
  ['black', {
    label: 'Pitch Black',
    base: 'dark',
    colors: {
      background: '#000000',
      popoverBackground: '#0e1014',
      tooltipBackground: '#0e1014',
      border: '#1a1d24',
      primary: '#e2e6ed',
      hoverBackground: 'rgba(226, 230, 237, 0.12)',
      text: '#f2f4f8',
      textSecondary: '#7f8796',
      grid: '#131519',
      up: '#26a69a',
      down: '#ef5350',
      axisLine: '#1d2026',
      axisText: '#8c94a3',
      crosshair: '#7b8394'
    }
  }],
  ['graphite', {
    label: 'Graphite',
    base: 'dark',
    colors: {
      background: '#2c3036',
      popoverBackground: '#393e46',
      tooltipBackground: '#393e46',
      border: '#434954',
      primary: '#9eb4cc',
      hoverBackground: 'rgba(158, 180, 204, 0.14)',
      text: '#e8ecf1',
      textSecondary: '#a4adb9',
      grid: '#3b4049',
      up: '#52c79a',
      down: '#e26a74',
      axisLine: '#474e59',
      axisText: '#b4bcc8',
      crosshair: '#9eb4cc'
    }
  }],
  ['matrix', {
    label: 'Matrix',
    base: 'dark',
    colors: {
      background: '#030a05',
      popoverBackground: '#0a1f10',
      tooltipBackground: '#0a1f10',
      border: '#123c1f',
      primary: '#00ff66',
      hoverBackground: 'rgba(0, 255, 102, 0.14)',
      text: '#c8f9d4',
      textSecondary: '#52b872',
      grid: '#0c2414',
      up: '#00ff66',
      down: '#ff3b5c',
      axisLine: '#133d21',
      axisText: '#48c774',
      crosshair: '#00ff66'
    }
  }],
  ['light', {
    label: 'Light',
    base: 'light',
    colors: {
      background: '#f2efe9',
      popoverBackground: '#e8e3da',
      tooltipBackground: '#ffffff',
      border: '#d6cfc3',
      primary: '#904e55',
      hoverBackground: 'rgba(144, 78, 85, 0.12)',
      text: '#252627',
      textSecondary: '#564e58',
      grid: '#e2dbd0',
      up: '#15805b',
      down: '#c9414f',
      axisLine: '#d6cfc3',
      axisText: '#564e58',
      crosshair: '#904e55'
    }
  }]
]

const registry = new Map<string, RegisteredTheme>()
const listeners = new Set<() => void>()

const normalize = (name: string, def: ThemeDefinition): RegisteredTheme => ({
  name,
  label: def.label?.trim() || name.charAt(0).toUpperCase() + name.slice(1),
  base: def.base === 'light' ? 'light' : 'dark',
  colors: { ...(def.colors ?? {}) },
  typography: def.typography ? { ...def.typography } : undefined,
  radius: def.radius ? { ...def.radius } : undefined,
  density: def.density,
  styles: def.styles
})

for (const [name, def] of BUILTIN_THEMES) {
  registry.set(name, normalize(name, def))
}

const notify = () => { listeners.forEach(fn => { try { fn() } catch {} }) }

export function registerTheme (name: string, definition: ThemeDefinition): RegisteredTheme {
  const key = name.trim()
  if (!key) throw new Error('Theme name must be a non-empty string')
  const entry = normalize(key, definition)
  registry.set(key, entry)
  notify()
  return entry
}

export function unregisterTheme (name: string): boolean {
  if (name === 'dark' || name === 'light') return false
  const deleted = registry.delete(name)
  if (deleted) notify()
  return deleted
}

export function getTheme (name: string): RegisteredTheme | undefined {
  return registry.get(name)
}

export function getThemes (): RegisteredTheme[] {
  return [...registry.values()]
}

export function subscribeThemes (listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function resolveTheme (theme?: string | ThemeDefinition): RegisteredTheme {
  if (!theme) return registry.get('dark')!
  if (typeof theme === 'string') {
    return registry.get(theme) ?? (theme === 'light' ? registry.get('light')! : registry.get('dark')!)
  }
  return normalize(theme.label ?? 'custom', theme)
}

const CSS_VAR_MAP: Array<[keyof ThemeColors, string]> = [
  ['background', '--klinecharts-pro-background-color'],
  ['popoverBackground', '--klinecharts-pro-popover-background-color'],
  ['tooltipBackground', '--klinecharts-pro-tooltip-background-color'],
  ['border', '--klinecharts-pro-border-color'],
  ['primary', '--klinecharts-pro-primary-color'],
  ['hoverBackground', '--klinecharts-pro-hover-background-color'],
  ['text', '--klinecharts-pro-text-color'],
  ['textSecondary', '--klinecharts-pro-text-second-color']
]

const EXTRA_CSS_VARS = [
  '--klinecharts-pro-primary-contrast',
  '--klinecharts-pro-font-family',
  '--klinecharts-pro-mono-font-family',
  '--klinecharts-pro-font-size',
  '--klinecharts-pro-radius-sm',
  '--klinecharts-pro-radius-md',
  '--klinecharts-pro-radius-lg'
] as const

const toPx = (v?: number | string): string | undefined =>
  v === undefined ? undefined : typeof v === 'number' ? `${v}px` : v

export function themeToCssVars (theme: RegisteredTheme): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const [token, cssVar] of CSS_VAR_MAP) {
    const value = theme.colors[token]
    if (value) vars[cssVar] = value
  }
  if (theme.colors.primary) {
    vars['--klinecharts-pro-primary-contrast'] = contrastColor(theme.colors.primary)
  }
  if (theme.typography?.fontFamily) {
    vars['--klinecharts-pro-font-family'] = theme.typography.fontFamily
  }
  if (theme.typography?.monoFontFamily) {
    vars['--klinecharts-pro-mono-font-family'] = theme.typography.monoFontFamily
  }
  if (typeof theme.typography?.fontSize === 'number' && Number.isFinite(theme.typography.fontSize)) {
    vars['--klinecharts-pro-font-size'] = `${theme.typography.fontSize}px`
  }
  const rSm = toPx(theme.radius?.sm)
  const rMd = toPx(theme.radius?.md)
  const rLg = toPx(theme.radius?.lg)
  if (rSm) vars['--klinecharts-pro-radius-sm'] = rSm
  if (rMd) vars['--klinecharts-pro-radius-md'] = rMd
  if (rLg) vars['--klinecharts-pro-radius-lg'] = rLg
  return vars
}

function contrastColor (color: string): string {
  const hex = color.trim().replace(/^#/, '')
  let r = 0, g = 0, b = 0
  if (hex.length === 3) {
    r = parseInt(hex[0] + hex[0], 16)
    g = parseInt(hex[1] + hex[1], 16)
    b = parseInt(hex[2] + hex[2], 16)
  } else if (hex.length === 6) {
    r = parseInt(hex.slice(0, 2), 16)
    g = parseInt(hex.slice(2, 4), 16)
    b = parseInt(hex.slice(4, 6), 16)
  } else {
    return '#ffffff'
  }
  if ([r, g, b].some(Number.isNaN)) return '#ffffff'
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.58 ? '#111317' : '#ffffff'
}

export function applyThemeCssVars (el: HTMLElement | null | undefined, theme: RegisteredTheme): void {
  if (!el) return
  el.setAttribute('data-theme', theme.base)
  el.setAttribute('data-theme-name', theme.name)
  if (theme.density) el.setAttribute('data-density', theme.density)
  else el.removeAttribute('data-density')
  const vars = themeToCssVars(theme)
  for (const [, cssVar] of CSS_VAR_MAP) {
    if (vars[cssVar]) el.style.setProperty(cssVar, vars[cssVar])
    else el.style.removeProperty(cssVar)
  }
  for (const cssVar of EXTRA_CSS_VARS) {
    if (vars[cssVar]) el.style.setProperty(cssVar, vars[cssVar])
    else el.style.removeProperty(cssVar)
  }
}

const mergeDeep = (target: Record<string, any>, source?: Record<string, any>): Record<string, any> => {
  if (!source) return target
  for (const [k, v] of Object.entries(source)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      target[k] = mergeDeep({ ...(target[k] ?? {}) }, v)
    } else if (v !== undefined) {
      target[k] = v
    }
  }
  return target
}

export function themeToCanvasStyles (theme: RegisteredTheme): DeepPartial<Styles> {
  const c = theme.colors
  const out: Record<string, any> = {}
  if (c.grid) {
    out.grid = { horizontal: { color: c.grid }, vertical: { color: c.grid } }
  }
  if (c.up || c.down) {
    const bar: Record<string, string> = {}
    if (c.up) { bar.upColor = c.up; bar.upBorderColor = c.up; bar.upWickColor = c.up }
    if (c.down) { bar.downColor = c.down; bar.downBorderColor = c.down; bar.downWickColor = c.down }
    out.candle = { bar }
  }
  if (c.axisLine || c.axisText || theme.typography?.monoFontFamily || theme.typography?.fontFamily || theme.typography?.fontSize) {
    const axis: Record<string, any> = {}
    if (c.axisLine) axis.axisLine = { color: c.axisLine }
    const tickText: Record<string, any> = {}
    if (c.axisText) tickText.color = c.axisText
    const axisFont = theme.typography?.monoFontFamily ?? theme.typography?.fontFamily
    if (axisFont) tickText.family = axisFont
    if (typeof theme.typography?.fontSize === 'number') tickText.size = theme.typography.fontSize
    if (Object.keys(tickText).length) axis.tickText = tickText
    out.xAxis = { ...axis }
    out.yAxis = { ...axis }
  }
  if (theme.typography?.fontFamily || typeof theme.typography?.fontSize === 'number') {
    const text: Record<string, any> = {}
    if (theme.typography.fontFamily) text.family = theme.typography.fontFamily
    if (typeof theme.typography.fontSize === 'number') text.size = theme.typography.fontSize
    out.candle = { ...(out.candle ?? {}), tooltip: { text } }
    out.indicator = { tooltip: { text } }
  }
  if (c.crosshair) {
    out.crosshair = { horizontal: { line: { color: c.crosshair } }, vertical: { line: { color: c.crosshair } } }
  }
  return mergeDeep(out, theme.styles as Record<string, any> | undefined) as DeepPartial<Styles>
}
