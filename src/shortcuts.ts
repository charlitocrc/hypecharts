import type { Period, ChartCustomShortcut, ChartShortcutsConfig, ShortcutAction } from './types'

const DRAW_ACTIONS: Array<[ShortcutAction, string, string]> = [
  ['drawHorizontalLine', 'Alt+H', 'horizontalStraightLine'],
  ['drawHorizontalRay', 'Alt+J', 'horizontalRayLine'],
  ['drawTrendLine', 'Alt+T', 'segment'],
  ['drawFib', 'Alt+F', 'fibonacciLine'],
  ['drawVerticalLine', 'Alt+V', 'verticalStraightLine'],
  ['drawCrossLine', 'Alt+C', 'crossLine'],
  ['drawRect', 'Alt+Shift+R', 'rect']
]

export const DEFAULT_SHORTCUT_BINDINGS: Record<ShortcutAction, string> = {
  escape: 'Escape',
  delete: 'Delete',
  undo: 'Mod+Z',
  redo: 'Mod+Shift+Z',
  search: 'Mod+K',
  copy: 'Mod+C',
  paste: 'Mod+V',
  fullscreen: 'f',
  reset: 'r',
  scrollLeft: 'ArrowLeft',
  scrollRight: 'ArrowRight',
  zoomIn: '+',
  zoomOut: '-',
  periodInput: '0-9',
  drawHorizontalLine: 'Alt+H',
  drawHorizontalRay: 'Alt+J',
  drawTrendLine: 'Alt+T',
  drawFib: 'Alt+F',
  drawVerticalLine: 'Alt+V',
  drawCrossLine: 'Alt+C',
  drawRect: 'Alt+Shift+R'
}

/**
 * Matches a `KeyboardEvent` against a combo string like `'Mod+K'`, `'Alt+Shift+R'`, `'Escape'`, `'/'`, or `'f'`.
 * `'Mod'` matches `Ctrl` or `Meta` (Cmd on macOS).
 */
export function matchesCombo (e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>, combo: string): boolean {
  const parts = combo.split('+').map(p => p.trim()).filter(Boolean)
  if (!parts.length) return false
  let needMod = false
  let needCtrl = false
  let needMeta = false
  let needAlt = false
  let needShift = false
  let keyPart = ''

  for (const raw of parts) {
    const lo = raw.toLowerCase()
    if (lo === 'mod') needMod = true
    else if (lo === 'ctrl' || lo === 'control') needCtrl = true
    else if (lo === 'meta' || lo === 'cmd' || lo === 'command') needMeta = true
    else if (lo === 'alt' || lo === 'option') needAlt = true
    else if (lo === 'shift') needShift = true
    else keyPart = raw
  }

  if (needMod) {
    if (!(e.ctrlKey || e.metaKey)) return false
  } else {
    if (needCtrl !== !!e.ctrlKey) return false
    if (needMeta !== !!e.metaKey) return false
  }
  if (needAlt !== !!e.altKey) return false
  if (needShift !== !!e.shiftKey) return false

  if (!keyPart) return false
  return e.key.toLowerCase() === keyPart.toLowerCase()
}

export const matchPeriod = (buf: string, periods: Period[]): Period | null =>
  !buf ? null : periods.find(p => p.text === buf) ?? periods.find(p => p.text.toLowerCase() === buf.toLowerCase()) ?? null

export const isPeriodPrefix = (buf: string, periods: Period[]): boolean =>
  !!buf && periods.some(p => p.text.toLowerCase().startsWith(buf.toLowerCase()))

export const isFullScreen = (): boolean => {
  const d = document as any
  return !!(d.fullscreenElement ?? d.webkitFullscreenElement ?? d.mozFullScreenElement ?? d.msFullscreenElement)
}

export function toggleFullScreen (el?: HTMLElement | null): void {
  const d = document as any
  if (isFullScreen()) { (d.exitFullscreen ?? d.msExitFullscreen ?? d.mozCancelFullScreen ?? d.webkitExitFullscreen)?.call(d); return }
  const t = el as any
  if (t) (t.requestFullscreen ?? t.webkitRequestFullscreen ?? t.mozRequestFullScreen ?? t.msRequestFullscreen)?.call(t)
}

export interface ShortcutHandlers {
  periods: () => Period[]; isBlocked: () => boolean; isActive?: () => boolean
  onPeriod: (period: Period) => void; onBufferChange: (buffer: string) => void
  onEscape: () => boolean; onDelete: () => void; onUndo?: () => void; onRedo?: () => void
  onDraw: (name: string) => void; onFullScreen: () => void; onReset: () => void
  onScroll: (direction: number) => void; onZoom: (direction: number) => void
  onSearch?: () => void; onCopy?: () => boolean; onPaste?: () => boolean
  getCustomShortcuts?: () => ChartCustomShortcut[]
}

const isTyping = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  return ['input', 'textarea', 'select'].includes(el.tagName.toLowerCase()) || el.isContentEditable
}

export function bindShortcuts (
  h: ShortcutHandlers,
  config?: ChartShortcutsConfig,
  container?: HTMLElement | null
): () => void {
  if (config === false || (typeof config === 'object' && config?.enabled === false)) {
    return () => {}
  }

  const cfg = typeof config === 'object' && config !== null ? config : {}
  const bindings = cfg.bindings ?? {}
  const staticCustom = cfg.custom ?? []

  const isDisabled = (action: ShortcutAction): boolean => bindings[action] === false
  const customBinding = (action: ShortcutAction): string | null => {
    const b = bindings[action]
    return typeof b === 'string' && b.trim() ? b.trim() : null
  }

  let buf = '', timer = 0
  const setBuf = (next: string) => { buf = next; h.onBufferChange(next) }
  const clearBuf = () => { if (timer) { window.clearTimeout(timer); timer = 0 } if (buf) setBuf('') }
  const pushBuf = (ch: string) => {
    const ps = h.periods(), ext = buf + ch
    const next = isPeriodPrefix(ext, ps) ? ext : (isPeriodPrefix(ch, ps) ? ch : '')
    if (timer) { window.clearTimeout(timer); timer = 0 }
    setBuf(next)
    if (!next) return
    const m = matchPeriod(next, ps)
    if (m) { clearBuf(); h.onPeriod(m); return }
    timer = window.setTimeout(clearBuf, 300)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (h.isActive && !h.isActive()) return
    const key = e.key

    // Custom shortcuts run first (when not typing in an input)
    if (!isTyping(e.target) && !h.isBlocked()) {
      const allCustom = [...(h.getCustomShortcuts?.() ?? []), ...staticCustom]
      for (const sc of allCustom) {
        if (!sc.combo || (sc.when && !sc.when())) continue
        if (matchesCombo(e, sc.combo)) {
          const handled = sc.handler(e)
          if (handled !== false) {
            e.preventDefault()
            clearBuf()
          }
          return
        }
      }
    }

    if (!isDisabled('escape')) {
      const escCombo = customBinding('escape')
      if (escCombo ? matchesCombo(e, escCombo) : key === 'Escape') {
        clearBuf()
        if (h.onEscape()) e.preventDefault()
        return
      }
    }
    if (isTyping(e.target)) return

    // Check explicit custom remappings for standard actions
    if (!h.isBlocked()) {
      const remappedActions: Array<[ShortcutAction, () => boolean | void]> = [
        ['undo', () => { h.onUndo?.() }],
        ['redo', () => { h.onRedo?.() }],
        ['search', () => { h.onSearch?.() }],
        ['copy', () => h.onCopy?.()],
        ['paste', () => h.onPaste?.()],
        ['delete', () => { h.onDelete() }],
        ['fullscreen', () => { h.onFullScreen() }],
        ['reset', () => { h.onReset() }],
        ['scrollLeft', () => { h.onScroll(1) }],
        ['scrollRight', () => { h.onScroll(-1) }],
        ['zoomIn', () => { h.onZoom(1) }],
        ['zoomOut', () => { h.onZoom(-1) }]
      ]
      for (const [action, fn] of remappedActions) {
        const combo = customBinding(action)
        if (combo && matchesCombo(e, combo)) {
          const res = fn()
          if (res !== false) { e.preventDefault(); clearBuf() }
          return
        }
      }
      for (const [action, , drawName] of DRAW_ACTIONS) {
        const combo = customBinding(action)
        if (combo && matchesCombo(e, combo)) {
          e.preventDefault(); clearBuf(); h.onDraw(drawName); return
        }
      }
    }

    if (e.ctrlKey || e.metaKey) {
      if (h.isBlocked() || e.altKey) return
      const lo = key.toLowerCase()
      if (lo === 'c' && !isDisabled('copy') && !customBinding('copy')) {
        if (h.onCopy?.()) { e.preventDefault(); clearBuf() }
        return
      }
      if (lo === 'v' && !isDisabled('paste') && !customBinding('paste')) {
        if (h.onPaste?.()) { e.preventDefault(); clearBuf() }
        return
      }
      if (lo === 'z') {
        if (e.shiftKey) {
          if (!isDisabled('redo') && !customBinding('redo') && h.onRedo) { e.preventDefault(); clearBuf(); h.onRedo() }
        } else {
          if (!isDisabled('undo') && !customBinding('undo') && h.onUndo) { e.preventDefault(); clearBuf(); h.onUndo() }
        }
        return
      }
      if (lo === 'y' && !isDisabled('redo') && !customBinding('redo') && h.onRedo) {
        e.preventDefault(); clearBuf(); h.onRedo(); return
      }
      if (lo === 'k' && !isDisabled('search') && !customBinding('search') && h.onSearch) {
        e.preventDefault(); clearBuf(); h.onSearch(); return
      }
      return
    }
    if (h.isBlocked()) return
    if (key === '/' && !isDisabled('search') && !customBinding('search') && h.onSearch) {
      e.preventDefault(); clearBuf(); h.onSearch(); return
    }
    if (e.altKey) {
      for (const [action, defaultCombo, drawName] of DRAW_ACTIONS) {
        if (isDisabled(action) || customBinding(action)) continue
        if (matchesCombo(e, defaultCombo)) {
          e.preventDefault(); clearBuf(); h.onDraw(drawName); return
        }
      }
      return
    }
    if ((key === 'Delete' || key === 'Backspace') && !isDisabled('delete') && !customBinding('delete')) {
      e.preventDefault(); clearBuf(); h.onDelete(); return
    }
    if (key === 'ArrowLeft' && !isDisabled('scrollLeft') && !customBinding('scrollLeft')) {
      e.preventDefault(); h.onScroll(1); return
    }
    if (key === 'ArrowRight' && !isDisabled('scrollRight') && !customBinding('scrollRight')) {
      e.preventDefault(); h.onScroll(-1); return
    }
    if ((key === '+' || key === '=') && !isDisabled('zoomIn') && !customBinding('zoomIn')) {
      e.preventDefault(); h.onZoom(1); return
    }
    if ((key === '-' || key === '_') && !isDisabled('zoomOut') && !customBinding('zoomOut')) {
      e.preventDefault(); h.onZoom(-1); return
    }
    if (key.length !== 1 || !/[0-9a-z]/i.test(key)) return
    if (!buf) {
      const lo = key.toLowerCase()
      if (lo === 'f' && !isDisabled('fullscreen') && !customBinding('fullscreen')) { e.preventDefault(); h.onFullScreen(); return }
      if (lo === 'r' && !isDisabled('reset') && !customBinding('reset')) { e.preventDefault(); h.onReset(); return }
    }
    if (!isDisabled('periodInput')) {
      pushBuf(key)
    }
  }

  const target: EventTarget = cfg.scope === 'container' && container ? container : document
  if (cfg.scope === 'container' && container && !container.hasAttribute('tabindex')) {
    container.setAttribute('tabindex', '-1')
  }
  target.addEventListener('keydown', onKeyDown as EventListener)
  return () => { if (timer) window.clearTimeout(timer); target.removeEventListener('keydown', onKeyDown as EventListener) }
}
