import { Period } from './types'

const DRAW_KEYS: Record<string, string> = {
  h: 'horizontalStraightLine',
  j: 'horizontalRayLine',
  t: 'segment',
  f: 'fibonacciLine',
  v: 'verticalStraightLine',
  c: 'crossLine'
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
}

const isTyping = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  return ['input', 'textarea', 'select'].includes(el.tagName.toLowerCase()) || el.isContentEditable
}

export function bindShortcuts (h: ShortcutHandlers): () => void {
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
    if (key === 'Escape') { clearBuf(); if (h.onEscape()) e.preventDefault(); return }
    if (isTyping(e.target)) return
    if (e.ctrlKey || e.metaKey) {
      if (h.isBlocked() || e.altKey) return
      const lo = key.toLowerCase()
      if (lo === 'c' || lo === 'v') { if (lo === 'c' ? h.onCopy?.() : h.onPaste?.()) { e.preventDefault(); clearBuf() } return }
      const act = lo === 'z' ? (e.shiftKey ? h.onRedo : h.onUndo) : lo === 'y' ? h.onRedo : lo === 'k' ? h.onSearch : undefined
      if (act) { e.preventDefault(); clearBuf(); act() }
      return
    }
    if (h.isBlocked()) return
    if (key === '/' && h.onSearch) { e.preventDefault(); clearBuf(); h.onSearch(); return }
    if (e.altKey) {
      const lo = key.toLowerCase()
      const name = e.shiftKey ? (lo === 'r' ? 'rect' : undefined) : DRAW_KEYS[lo]
      if (name) { e.preventDefault(); clearBuf(); h.onDraw(name) }
      return
    }
    if (key === 'Delete' || key === 'Backspace') { e.preventDefault(); clearBuf(); h.onDelete(); return }
    if (key === 'ArrowLeft' || key === 'ArrowRight') { e.preventDefault(); h.onScroll(key === 'ArrowLeft' ? 1 : -1); return }
    if ('+=-_'.includes(key)) { e.preventDefault(); h.onZoom(key === '-' || key === '_' ? -1 : 1); return }
    if (key.length !== 1 || !/[0-9a-z]/i.test(key)) return
    if (!buf) {
      const lo = key.toLowerCase()
      if (lo === 'f') { e.preventDefault(); h.onFullScreen(); return }
      if (lo === 'r') { e.preventDefault(); h.onReset(); return }
    }
    pushBuf(key)
  }

  document.addEventListener('keydown', onKeyDown)
  return () => { if (timer) window.clearTimeout(timer); document.removeEventListener('keydown', onKeyDown) }
}
