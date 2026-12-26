import { Component, For, Show, createMemo, createSignal } from 'solid-js'
import { OverlayCreate, OverlayMode } from 'klinecharts'
import { List } from '../../component'
import i18n from '../../i18n'
import { resolveDrawingGroupTools, type ChartCatalogFilter, type CustomDrawingEntry } from '../../catalog'
import {
  createSingleLineOptions, createMoreLineOptions, createPolygonOptions, createFibonacciOptions,
  createWaveOptions, createForecastOptions, createAnnotationOptions, createBrushOptions,
  createMagnetOptions, Icon
} from './icons'

export interface DrawingBarProps {
  locale: string; activeName: string; cursorMode: CursorMode; continuous: boolean; favorites: string[]
  catalog?: ChartCatalogFilter<CustomDrawingEntry>
  onToggleFavorite: (name: string) => void; onDrawingItemClick: (overlay: OverlayCreate) => void
  onCursorModeChange: (mode: CursorMode) => void; onModeChange: (mode: string) => void
  onLockChange: (lock: boolean) => void; onVisibleChange: (visible: boolean) => void
  onContinuousChange: (continuous: boolean) => void; onRemoveClick: (groupId: string) => void
}

export const DRAWING_GROUP_ID = 'drawing_tools'
export type CursorMode = 'arrow' | 'crosshair'

const optLabel = (t: unknown, fb: string) => typeof t === 'string' ? t : fb
const pressKey = (e: KeyboardEvent & { currentTarget: HTMLElement }) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click() }
}
const PopoverArrow: Component<{ open: boolean }> = p => (
  <svg class={p.open ? 'rotate' : ''} viewBox="0 0 4 6">
    <path d="M1.07.16c-.25-.21-.64-.21-.89 0-.25.21-.25.56 0 .77L2.61 3.03.26 5.07c-.25.21-.25.56 0 .77.25.21.64.21.89 0L3.82 3.53c.2-.18.24-.44.11-.65.01-.15-.05-.3-.19-.41L1.07.16Z" stroke="none" stroke-opacity="0" />
  </svg>
)

const GROUPS = [
  ['singleLine', 'segment', createSingleLineOptions],
  ['moreLine', 'parallelChannel', createMoreLineOptions],
  ['polygon', 'circle', createPolygonOptions],
  ['fibonacci', 'fibonacciLine', createFibonacciOptions],
  ['wave', 'xabcd', createWaveOptions],
  ['forecast', 'longPosition', createForecastOptions],
  ['annotation', 'text', createAnnotationOptions],
  ['brush', 'brush', createBrushOptions]
] as const

const DrawingBar: Component<DrawingBarProps> = props => {
  const t = (k: string) => i18n(k, props.locale)
  const [groupIcons, setGroupIcons] = createSignal<Record<string, string>>(Object.fromEntries(GROUPS.map(([k, d]) => [k, d])))
  const [modeIcon, setModeIcon] = createSignal('weak_magnet')
  const [mode, setMode] = createSignal('normal')
  const [lock, setLock] = createSignal(false)
  const [visible, setVisible] = createSignal(true)
  const [popoverKey, setPopoverKey] = createSignal('')

  const togglePop = (k: string) => setPopoverKey(cur => cur === k ? '' : k)
  const startDraw = (name: string) => props.onDrawingItemClick({ groupId: DRAWING_GROUP_ID, name, visible: visible(), lock: lock(), mode: mode() as OverlayMode })

  const cursorOptions = createMemo(() => [
    { key: 'arrow' as CursorMode, icon: 'cursorArrow', text: t('cursor_arrow') },
    { key: 'crosshair' as CursorMode, icon: 'crosshair', text: t('cursor_crosshair') }
  ])
  const currentCursor = createMemo(() => cursorOptions().find(o => o.key === props.cursorMode) ?? cursorOptions()[1])

  const overlays = createMemo(() => GROUPS.map(([key, , makeList]) => {
    const rawList = makeList(props.locale)
    const list = resolveDrawingGroupTools(key, rawList, props.catalog)
    const savedIcon = groupIcons()[key]
    const icon = list.some(d => d.key === savedIcon) ? savedIcon : (list[0]?.key ?? savedIcon)
    return {
      key, icon, list,
      setter: (v: string) => setGroupIcons(cur => ({ ...cur, [key]: v })),
      label: optLabel(list.find(d => d.key === icon)?.text, icon)
    }
  }).filter(g => g.list.length > 0))

  const toolLookup = createMemo(() => {
    const map = new Map<string, { text: string; activate: () => void }>()
    for (const g of overlays()) {
      for (const d of g.list) map.set(d.key, { text: optLabel(d.text, d.key), activate: () => { g.setter(d.key); startDraw(d.key) } })
    }
    return map
  })

  const favoriteTools = createMemo(() => props.favorites
    .filter(k => toolLookup().has(k))
    .map(key => ({ key, ...toolLookup().get(key)! })))

  const modes = createMemo(() => createMagnetOptions(props.locale))
  const modeLabel = createMemo(() => optLabel(modes().find(d => d.key === modeIcon())?.text, modeIcon()))

  return (
    <div class="klinecharts-pro-drawing-bar">
      <div class="item" classList={{ 'popover-open': popoverKey() === 'cursor' }} tabIndex={0} onBlur={() => setPopoverKey('')}>
        <span role="button" tabIndex={0} aria-label={currentCursor().text} aria-haspopup="menu" aria-expanded={popoverKey() === 'cursor'} data-tooltip={currentCursor().text} class="tool-button is-active" onKeyDown={pressKey} onClick={() => togglePop('cursor')}>
          <Icon name={currentCursor().icon} />
        </span>
        <div class="icon-arrow" aria-hidden="true" onClick={() => togglePop('cursor')}><PopoverArrow open={popoverKey() === 'cursor'} /></div>
        <Show when={popoverKey() === 'cursor'}>
          <List class="list cursor-list">
            {cursorOptions().map(o => (
              <li classList={{ 'is-selected': props.cursorMode === o.key }} role="menuitemradio" aria-checked={props.cursorMode === o.key} onClick={() => { props.onCursorModeChange(o.key); setPopoverKey('') }}>
                <Icon name={o.icon} /><span style="padding-left:8px">{o.text}</span>
              </li>
            ))}
          </List>
        </Show>
      </div>
      <span class="split-line" />
      <Show when={favoriteTools().length > 0}>
        <div class="item favorites-group">
          <For each={favoriteTools()}>{tool => (
            <span role="button" tabIndex={0} aria-label={tool.text} aria-pressed={props.activeName === tool.key} data-tooltip={tool.text} class="tool-button" classList={{ 'is-active': props.activeName === tool.key }} onKeyDown={pressKey} onClick={() => tool.activate()}>
              <Icon name={tool.key} />
            </span>
          )}</For>
        </div>
        <span class="split-line" />
      </Show>
      {overlays().map(item => (
        <div class="item" classList={{ 'popover-open': item.key === popoverKey() }} tabIndex={0} onBlur={() => setPopoverKey('')}>
          <span role="button" tabIndex={0} aria-label={item.label} aria-pressed={props.activeName === item.icon} data-tooltip={item.label} class="tool-button" classList={{ 'is-active': props.activeName === item.icon }} onKeyDown={pressKey} onClick={() => startDraw(item.icon)}>
            <Icon name={item.icon} />
          </span>
          <div class="icon-arrow" onClick={() => togglePop(item.key)}><PopoverArrow open={item.key === popoverKey()} /></div>
          <Show when={item.key === popoverKey()}>
            <List class="list">
              {item.list.map(d => (
                <li onClick={() => { item.setter(d.key); startDraw(d.key); setPopoverKey('') }}>
                  <Icon name={d.key} /><span style="padding-left:8px">{d.text}</span>
                  <button type="button" class="row-star" aria-pressed={props.favorites.includes(d.key)} aria-label={`${t('favorite_tool')}: ${d.text}`} onClick={e => { e.stopPropagation(); props.onToggleFavorite(d.key) }}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.5l6.1-.7z" /></svg>
                  </button>
                </li>
              ))}
            </List>
          </Show>
        </div>
      ))}
      <span class="split-line" />
      <div class="item" classList={{ 'popover-open': popoverKey() === 'mode' }} tabIndex={0} onBlur={() => setPopoverKey('')}>
        <span role="button" tabIndex={0} aria-label={modeLabel()} aria-pressed={mode() !== 'normal'} data-tooltip={modeLabel()} class="tool-button" classList={{ 'is-active': mode() !== 'normal' }} onKeyDown={pressKey}
          onClick={() => { const next = mode() !== 'normal' ? 'normal' : modeIcon(); setMode(next); props.onModeChange(next) }}>
          <Icon name={modeIcon()} class={mode() === modeIcon() ? 'selected' : undefined} />
        </span>
        <div class="icon-arrow" onClick={() => togglePop('mode')}><PopoverArrow open={popoverKey() === 'mode'} /></div>
        <Show when={popoverKey() === 'mode'}>
          <List class="list">
            {modes().map(d => (
              <li onClick={() => { setModeIcon(d.key); setMode(d.key); props.onModeChange(d.key); setPopoverKey('') }}>
                <Icon name={d.key} /><span style="padding-left:8px">{d.text}</span>
              </li>
            ))}
          </List>
        </Show>
      </div>
      <div class="item">
        <span role="button" tabIndex={0} aria-label={t(lock() ? 'unlock_drawings' : 'lock_drawings')} aria-pressed={lock()} data-tooltip={t(lock() ? 'unlock_drawings' : 'lock_drawings')} class="tool-button" classList={{ 'is-active': lock() }} onKeyDown={pressKey}
          onClick={() => { const next = !lock(); setLock(next); props.onLockChange(next) }}>
          <Icon name={lock() ? 'lock' : 'unlock'} />
        </span>
      </div>
      <div class="item">
        <span role="button" tabIndex={0} aria-label={t(visible() ? 'hide_drawings' : 'show_drawings')} aria-pressed={visible()} data-tooltip={t(visible() ? 'hide_drawings' : 'show_drawings')} class="tool-button" onKeyDown={pressKey}
          onClick={() => { const next = !visible(); setVisible(next); props.onVisibleChange(next) }}>
          <Icon name={visible() ? 'visible' : 'invisible'} />
        </span>
      </div>
      <div class="item">
        <span role="button" tabIndex={0} aria-label={t('continuous_drawing')} aria-pressed={props.continuous} data-tooltip={t('continuous_drawing')} class="tool-button" classList={{ 'is-active': props.continuous }} onKeyDown={pressKey}
          onClick={() => props.onContinuousChange(!props.continuous)}>
          <Icon name="continuous" />
        </span>
      </div>
      <span class="split-line" />
      <div class="item">
        <span role="button" tabIndex={0} aria-label={t('remove_drawings')} data-tooltip={t('remove_drawings')} class="tool-button" onKeyDown={pressKey} onClick={() => props.onRemoveClick(DRAWING_GROUP_ID)}>
          <Icon name="remove" />
        </span>
      </div>
    </div>
  )
}

export default DrawingBar
