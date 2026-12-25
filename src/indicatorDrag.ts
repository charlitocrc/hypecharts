import { Chart, DomPosition } from 'klinecharts'
import { INDICATOR_MENU_ITEMS } from './widget/indicator-modal/data'
import { indicatorType } from './persist'

const onChartTypes = new Set([...INDICATOR_MENU_ITEMS.filter(i => i.placements.includes('main')).map(i => i.name), 'COMPARE'])
export const canDragIndicatorToMain = (name: string): boolean => onChartTypes.has(indicatorType(name))

export interface IndicatorDragOptions {
  chart: Chart; host: HTMLElement; sources: () => Record<string, string>
  context: () => unknown; blocked: () => boolean
  move: (name: string, fromPaneId: string, targetPaneId: string) => void
  label: string | (() => string)
  paneLabel?: string | (() => string)
}

const inside = (x: number, y: number, r: { left: number, top: number, right: number, bottom: number }) =>
  x >= r.left && x < r.right && y >= r.top && y < r.bottom

const readLabel = (v: string | (() => string) | undefined, fallback: string): string =>
  typeof v === 'function' ? v() : (v ?? fallback)

export function bindIndicatorDrag (options: IndicatorDragOptions): () => void {
  const { chart, host } = options, doc = host.ownerDocument, win = doc.defaultView!
  let active: {
    name: string; pane: string; dom: HTMLElement; id: number
    x: number; y: number; context: unknown; moved: boolean
    targets: Array<{ paneId: string; rect: DOMRect }>
    lastHitKey: string
  } | null = null
  let hint: HTMLDivElement | null = null, target: HTMLDivElement | null = null, prevCursor = ''
  let hover: { dom: HTMLElement, cursor: string } | null = null

  const clearHover = () => { if (hover?.dom.style.cursor === 'grab') hover.dom.style.cursor = hover.cursor; hover = null }

  const candidateTargetsFor = (name: string, fromPane: string, sources: Record<string, string>): Array<{ paneId: string; rect: DOMRect }> => {
    const out: Array<{ paneId: string; rect: DOMRect }> = []
    if (fromPane !== 'candle_pane' && canDragIndicatorToMain(name)) {
      const r = chart.getDom('candle_pane', DomPosition.Main)?.getBoundingClientRect()
      if (r) out.push({ paneId: 'candle_pane', rect: r })
    }
    const seen = new Set<string>([fromPane, 'candle_pane'])
    for (const pane of Object.values(sources)) {
      if (seen.has(pane)) continue
      seen.add(pane)
      const r = chart.getDom(pane, DomPosition.Main)?.getBoundingClientRect()
      if (r) out.push({ paneId: pane, rect: r })
    }
    return out
  }

  const sourceAt = (x: number, y: number) => {
    const sources = options.sources()
    const entries = Object.entries(sources)
    if (!entries.length) return undefined
    let firstSubPane: string | null = null, hasMultipleSubPanes = false
    for (const [, p] of entries) {
      if (p === 'candle_pane') continue
      if (firstSubPane === null) firstSubPane = p
      else if (p !== firstSubPane) { hasMultipleSubPanes = true; break }
    }
    const paneRects = new Map<string, { dom: HTMLElement; rect: DOMRect } | null>()
    for (const [name, pane] of entries) {
      if (pane === 'candle_pane') continue
      if (!hasMultipleSubPanes && !canDragIndicatorToMain(name)) continue
      let info = paneRects.get(pane)
      if (info === undefined) {
        const dom = chart.getDom(pane, DomPosition.Main)
        const rect = dom?.getBoundingClientRect()
        info = dom && rect ? { dom, rect } : null
        paneRects.set(pane, info)
      }
      if (!info || !inside(x, y, info.rect)) continue
      if (chart.getIndicatorTitleBounds(pane).some(b => b.indicatorName === name &&
        inside(x - info!.rect.left, y - info!.rect.top, { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }))) {
        return { name, pane, dom: info.dom }
      }
    }
  }

  const over = (e: MouseEvent) => {
    if (active) return
    clearHover()
    const src = !options.blocked() && sourceAt(e.clientX, e.clientY)
    if (src) { hover = { dom: src.dom, cursor: src.dom.style.cursor }; src.dom.style.cursor = 'grab' }
  }

  const valid = () => active !== null && !options.blocked() && active.context === options.context() &&
    options.sources()[active.name] === active.pane && active.targets.length > 0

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
    const cur = active!
    const hit = cur.targets.find(t => inside(x, y, t.rect)) ?? null
    const shown = hit ?? cur.targets[0]
    if (!shown) return
    if (!hint) {
      hint = doc.createElement('div'); hint.className = 'klinecharts-pro-indicator-drag-hint'
      hint.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:10000;padding:6px 10px;border-radius:4px;background:#1677ff;color:white;font:12px sans-serif;will-change:transform;'
      target = doc.createElement('div'); target.className = 'klinecharts-pro-indicator-drop-target'
      target.style.cssText = 'position:fixed;pointer-events:none;z-index:9999;box-sizing:border-box;border:2px dashed #1677ff;background:rgba(22,119,255,.08);'
      doc.body.append(target, hint)
    }
    hint.style.transform = `translate3d(${x + 12}px, ${y + 12}px, 0)`
    const hitKey = `${shown.paneId}:${hit ? '1' : '0'}`
    if (cur.lastHitKey !== hitKey) {
      cur.lastHitKey = hitKey
      const lbl = shown.paneId === 'candle_pane'
        ? readLabel(options.label, 'On chart')
        : readLabel(options.paneLabel, 'Move to pane')
      hint.textContent = `${indicatorType(cur.name)} · ${lbl}`
      const r = shown.rect
      Object.assign(target!.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, opacity: hit ? '1' : '.45' })
    }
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
    const src = active
    const hit = valid() && src.moved ? src.targets.find(t => inside(e.clientX, e.clientY, t.rect)) ?? null : null
    cancel()
    if (hit) options.move(src.name, src.pane, hit.paneId)
  }

  const down = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary || options.blocked()) return
    cancel()
    const src = sourceAt(e.clientX, e.clientY)
    if (!src) return
    const targets = candidateTargetsFor(src.name, src.pane, options.sources())
    if (!targets.length) return
    e.preventDefault(); e.stopImmediatePropagation(); chart.cancelTimeViewportAnimation(); clearHover()
    prevCursor = src.dom.style.cursor; src.dom.style.cursor = 'grabbing'
    active = { name: src.name, pane: src.pane, dom: src.dom, id: e.pointerId, x: e.clientX, y: e.clientY, context: options.context(), moved: false, targets, lastHitKey: '' }
    toggleDoc(true)
  }
  host.addEventListener('pointerdown', down, { capture: true, passive: false })
  host.addEventListener('mousemove', over); host.addEventListener('mouseleave', clearHover)
  return () => {
    cancel(); clearHover()
    host.removeEventListener('pointerdown', down, true); host.removeEventListener('mousemove', over); host.removeEventListener('mouseleave', clearHover)
  }
}
