import { Chart, DomPosition } from 'klinecharts'
import { INDICATOR_MENU_ITEMS } from './widget/indicator-modal/data'
import { indicatorType } from './persist'

const onChartTypes = new Set([...INDICATOR_MENU_ITEMS.filter(i => i.placements.includes('main')).map(i => i.name), 'COMPARE'])
export const canDragIndicatorToMain = (name: string): boolean => onChartTypes.has(indicatorType(name))

export interface IndicatorDragOptions {
  chart: Chart; host: HTMLElement; sources: () => Record<string, string>
  context: () => unknown; blocked: () => boolean; move: (name: string, paneId: string) => void; label: string
}

const inside = (x: number, y: number, r: { left: number, top: number, right: number, bottom: number }) =>
  x >= r.left && x < r.right && y >= r.top && y < r.bottom

export function bindIndicatorDrag (options: IndicatorDragOptions): () => void {
  const { chart, host } = options, doc = host.ownerDocument, win = doc.defaultView!
  let active: { name: string, pane: string, dom: HTMLElement, id: number, x: number, y: number, context: unknown, moved: boolean } | null = null
  let hint: HTMLDivElement | null = null, target: HTMLDivElement | null = null, prevCursor = ''
  let hover: { dom: HTMLElement, cursor: string } | null = null

  const clearHover = () => { if (hover?.dom.style.cursor === 'grab') hover.dom.style.cursor = hover.cursor; hover = null }
  const sourceAt = (x: number, y: number) => {
    for (const [name, pane] of Object.entries(options.sources())) {
      if (pane === 'candle_pane' || !canDragIndicatorToMain(name)) continue
      const dom = chart.getDom(pane, DomPosition.Main), rect = dom?.getBoundingClientRect()
      if (!dom || !rect || !inside(x, y, rect)) continue
      if (chart.getIndicatorTitleBounds(pane).some(b => b.indicatorName === name &&
        inside(x - rect.left, y - rect.top, { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }))) return { name, pane, dom }
    }
  }
  const over = (e: MouseEvent) => {
    if (active) return
    clearHover()
    const src = !options.blocked() && sourceAt(e.clientX, e.clientY)
    if (src) { hover = { dom: src.dom, cursor: src.dom.style.cursor }; src.dom.style.cursor = 'grab' }
  }
  const valid = () => active !== null && !options.blocked() && active.context === options.context() &&
    options.sources()[active.name] === active.pane && canDragIndicatorToMain(active.name)
  const targetRect = () => chart.getDom('candle_pane', DomPosition.Main)?.getBoundingClientRect()
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel() } }
  const toggleDoc = (on: boolean) => {
    const fn = on ? 'addEventListener' : 'removeEventListener'
    doc[fn]('pointermove', move as EventListener, on ? { capture: true, passive: false } : true)
    doc[fn]('pointerup', up as EventListener, true); doc[fn]('pointercancel', cancel, true); doc[fn]('keydown', key as EventListener, true)
    win[fn]('blur', cancel)
  }
  const cancel = () => {
    if (active) active.dom.style.cursor = prevCursor
    active = null; hint?.remove(); hint = null; target?.remove(); target = null
    toggleDoc(false)
  }
  const feedback = (x: number, y: number) => {
    const rect = targetRect()
    if (!rect) return
    if (!hint) {
      hint = doc.createElement('div'); hint.className = 'klinecharts-pro-indicator-drag-hint'
      hint.textContent = `${indicatorType(active!.name)} · ${options.label}`
      hint.style.cssText = 'position:fixed;pointer-events:none;z-index:10000;padding:6px 10px;border-radius:4px;background:#1677ff;color:white;font:12px sans-serif;'
      target = doc.createElement('div'); target.className = 'klinecharts-pro-indicator-drop-target'
      target.style.cssText = 'position:fixed;pointer-events:none;z-index:9999;box-sizing:border-box;border:2px dashed #1677ff;background:rgba(22,119,255,.08);'
      doc.body.append(target, hint)
    }
    Object.assign(hint.style, { left: `${x + 12}px`, top: `${y + 12}px` })
    Object.assign(target!.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, opacity: inside(x, y, rect) ? '1' : '.45' })
  }
  const move = (e: PointerEvent) => {
    if (!active || e.pointerId !== active.id) return
    if (!valid() || e.buttons === 0) { cancel(); return }
    e.preventDefault(); e.stopImmediatePropagation()
    if (Math.hypot(e.clientX - active.x, e.clientY - active.y) >= 6) active.moved = true
    if (active.moved) feedback(e.clientX, e.clientY)
  }
  const up = (e: PointerEvent) => {
    if (!active || e.pointerId !== active.id) return
    e.preventDefault(); e.stopImmediatePropagation()
    const src = active, rect = targetRect(), commit = valid() && src.moved && rect && inside(e.clientX, e.clientY, rect)
    cancel()
    if (commit) options.move(src.name, src.pane)
  }
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary || options.blocked()) return
    cancel()
    const src = sourceAt(e.clientX, e.clientY)
    if (!src) return
    e.preventDefault(); e.stopImmediatePropagation(); chart.cancelTimeViewportAnimation(); clearHover()
    prevCursor = src.dom.style.cursor; src.dom.style.cursor = 'grabbing'
    active = { name: src.name, pane: src.pane, dom: src.dom, id: e.pointerId, x: e.clientX, y: e.clientY, context: options.context(), moved: false }
    toggleDoc(true)
  }
  host.addEventListener('pointerdown', down, { capture: true, passive: false })
  host.addEventListener('mousemove', over); host.addEventListener('mouseleave', clearHover)
  return () => {
    cancel(); clearHover()
    host.removeEventListener('pointerdown', down, true); host.removeEventListener('mousemove', over); host.removeEventListener('mouseleave', clearHover)
  }
}
