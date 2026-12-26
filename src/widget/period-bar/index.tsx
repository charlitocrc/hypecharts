import { Component, Show, For, createEffect, createSignal, onMount, onCleanup } from 'solid-js'
import { CandleType } from 'klinecharts'
import { Period, type ChartFeatures, type ChartHeaderButton, type ChartSlotRenderer, type ChartPro } from '../../types'
import type { ChartType } from '../../chartType'
import i18n from '../../i18n'
import { toggleFullScreen, isFullScreen } from '../../shortcuts'

export interface PeriodBarProps {
  locale: string; period: Period; periods: Period[]; quickPeriods: string[]; candleType: ChartType
  features?: ChartFeatures
  headerButtons?: ChartHeaderButton[]
  headerLeftSlot?: ChartSlotRenderer<ChartPro>
  headerRightSlot?: ChartSlotRenderer<ChartPro>
  getChartInstance?: () => ChartPro | null
  allowSecondCandles?: boolean
  symbolLabel: string; onSymbolClick: () => void; compareEnabled: boolean; onCompareClick: () => void
  onPeriodChange: (period: Period) => void; onIntervalBuilderClick?: () => void
  onCandleTypeChange: (type: ChartType) => void; onIndicatorClick: () => void; onSettingClick: () => void
  onReplayClick?: () => void; replayActive?: boolean
  onScreenshotClick: () => void; canUndo: boolean; canRedo: boolean; undoTitle: string; redoTitle: string
  onUndo: () => void; onRedo: () => void; onWorkspaces: () => void; onObjects: () => void; objectsVisible: boolean
}

const actKey = (e: KeyboardEvent & { currentTarget: HTMLElement }) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click() }
}
const FS_EVENTS = ['fullscreenchange', 'mozfullscreenchange', 'webkitfullscreenchange', 'msfullscreenchange']

const CandleTypeIcon: Component<{ type: ChartType }> = props => (
  <svg class="candle-type-icon" viewBox="0 0 20 20" aria-hidden="true">
    <Show when={props.type === CandleType.CandleSolid}><path d="M5 2v3m0 8v5m10-16v5m0 7v4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" /><path d="M2.5 5h5v8h-5V5Zm10 2h5v7h-5V7Z" fill="currentColor" stroke="currentColor" stroke-width="1.2" /></Show>
    <Show when={props.type === CandleType.CandleStroke}><path d="M5 2v3m0 8v5m10-16v5m0 7v4M2.5 5h5v8h-5V5Zm10 2h5v7h-5V7Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /></Show>
    <Show when={props.type === CandleType.CandleUpStroke}><path d="M5 2v3m0 8v5m10-16v5m0 7v4M2.5 5h5v8h-5V5Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /><path d="M12.5 7h5v7h-5V7Z" fill="currentColor" stroke="currentColor" stroke-width="1.2" /></Show>
    <Show when={props.type === CandleType.CandleDownStroke}><path d="M5 2v3m0 8v5m10-16v5m0 7v4M12.5 7h5v7h-5V7Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /><path d="M2.5 5h5v8h-5V5Z" fill="currentColor" stroke="currentColor" stroke-width="1.2" /></Show>
    <Show when={props.type === CandleType.Ohlc}><path d="M5 2v16M2 7h3m0 6h3m7-11v16m-3-5h3m0-6h3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></Show>
    <Show when={props.type === CandleType.Area}><path d="M2 16.5 6 12l3 2 4-7 5 4.5v5H2Z" fill="currentColor" fill-opacity=".22" stroke="none" /><path d="m2 16.5 4-4.5 3 2 4-7 5 4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></Show>
    <Show when={props.type === CandleType.Line}><path d="m2 15 4-5 3.5 2L14 6l4 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></Show>
    <Show when={props.type === CandleType.StepLine}><path d="M2 15h4v-4h4V7h4V4h4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></Show>
    <Show when={props.type === CandleType.Baseline}><path d="M2 10.5h16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 2" /><path d="m2 8 4-3 3.5 3.5L14 4l4 2.5V10.5h-16Z" fill="currentColor" fill-opacity=".25" stroke="none" /><path d="M2 13l4 3 3.5-2.5L14 16l4-2v3.5H2Z" fill="currentColor" fill-opacity=".35" stroke="none" /></Show>
    <Show when={props.type === CandleType.HlcArea}><path d="M2 13.5 6 8l3 2.5L14 4l4 3v9H2Z" fill="currentColor" fill-opacity=".25" stroke="none" /><path d="m2 13.5 4-5.5 3 2.5L14 4l4 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /><path d="m2 16.5 4-3.5 3 1.5 5-5 4 2" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-dasharray="2.5 2" /></Show>
    <Show when={props.type === 'heikin_ashi'}><path d="M5 3v14m10-14v14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" /><path d="M2.5 6h5v6h-5V6Zm10 2h5v6h-5V8Z" fill="currentColor" fill-opacity=".45" stroke="currentColor" stroke-width="1.2" /></Show>
    <Show when={props.type === 'renko'}><path d="M2 13h4v4H2v-4Zm4-4h4v4H6V9Zm4-4h4v4h-4V5Zm4 4h4v4h-4V9Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" /></Show>
    <Show when={props.type === 'line_break'}><path d="M2 11h4v6H2v-6Zm5-5h4v5H7V6Zm5-3h4v3h-4V3Z" fill="currentColor" fill-opacity=".3" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" /></Show>
  </svg>
)

const HeaderSlot: Component<{ renderer?: ChartSlotRenderer<ChartPro>; getChart?: () => ChartPro | null; className: string }> = props => {
  let host: HTMLDivElement | undefined
  createEffect(() => {
    const fn = props.renderer
    const el = host
    const chart = props.getChart?.()
    if (!fn || !el || !chart) return
    el.innerHTML = ''
    let cleanup: void | (() => void)
    try { cleanup = fn(el, chart) } catch (e) { console.error('Header slot render failed', e) }
    onCleanup(() => {
      try { if (typeof cleanup === 'function') cleanup() } catch (e) { console.error('Header slot cleanup failed', e) }
      el.innerHTML = ''
    })
  })
  return <div ref={el => { host = el }} class={props.className} />
}

const PeriodBar: Component<PeriodBarProps> = props => {
  let ref: HTMLElement
  const t = (k: string) => i18n(k, props.locale)
  const [fullScreen, setFullScreen] = createSignal(false)
  const [menuOpen, setMenuOpen] = createSignal(false)
  const [candleTypeMenuOpen, setCandleTypeMenuOpen] = createSignal(false)

  const candleTypes = (): Array<{ key: ChartType; text: string }> => [
    { key: CandleType.CandleSolid, text: i18n('candle_solid', props.locale) },
    { key: CandleType.CandleStroke, text: i18n('candle_stroke', props.locale) },
    { key: CandleType.CandleUpStroke, text: i18n('candle_up_stroke', props.locale) },
    { key: CandleType.CandleDownStroke, text: i18n('candle_down_stroke', props.locale) },
    { key: CandleType.Ohlc, text: i18n('ohlc', props.locale) },
    { key: CandleType.Area, text: i18n('area', props.locale) },
    { key: CandleType.Line, text: i18n('candle_line', props.locale) },
    { key: CandleType.StepLine, text: i18n('candle_step_line', props.locale) },
    { key: CandleType.Baseline, text: i18n('candle_baseline', props.locale) },
    { key: CandleType.HlcArea, text: i18n('candle_hlc_area', props.locale) },
    { key: 'heikin_ashi', text: i18n('heikin_ashi', props.locale) },
    { key: 'renko', text: i18n('renko', props.locale) },
    { key: 'line_break', text: i18n('line_break', props.locale) }
  ]

  const quickPeriods = () => {
    const pinned = props.periods.filter(p => props.quickPeriods.includes(p.text))
    return props.period && !props.quickPeriods.includes(props.period.text) ? [...pinned, props.period] : pinned
  }
  const fullScreenChange = () => setFullScreen(isFullScreen())
  const closeMenu = (e: MouseEvent) => {
    const el = e.target as HTMLElement | null
    if (!el?.closest('.period-more-wrapper')) setMenuOpen(false)
    if (!el?.closest('.candle-type-wrapper')) setCandleTypeMenuOpen(false)
  }

  onMount(() => { FS_EVENTS.forEach(ev => document.addEventListener(ev, fullScreenChange)); document.addEventListener('click', closeMenu) })
  onCleanup(() => { FS_EVENTS.forEach(ev => document.removeEventListener(ev, fullScreenChange)); document.removeEventListener('click', closeMenu) })

  return (
    <div ref={el => { ref = el }} class="klinecharts-pro-period-bar">
      <Show when={props.features?.symbolSearch !== false && props.symbolLabel !== ''}>
        <div class="item symbol" role="button" tabIndex={0} aria-label={`${t('symbol_search_open')}: ${props.symbolLabel}`} title={t('symbol_search_open')} onKeyDown={actKey} onClick={props.onSymbolClick}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
          <span class="symbol-label">{props.symbolLabel}</span>
        </div>
      </Show>
      <Show when={props.features?.compare !== false && props.compareEnabled}>
        <div class="item compare" role="button" tabIndex={0} aria-label={t('compare')} title={t('compare')} onKeyDown={actKey} onClick={props.onCompareClick}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v14M3 10h14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
        </div>
        <span class="split-line" aria-hidden="true" />
      </Show>
      <Show when={props.features?.timeframes !== false}>
        <For each={quickPeriods()}>{p => (
          <span class={`item period ${p.text === props.period.text ? 'selected' : ''}`} role="button" tabIndex={0} aria-pressed={p.text === props.period.text} onKeyDown={actKey} onClick={() => props.onPeriodChange(p)}>{p.text}</span>
        )}</For>
        <div class="period-more-wrapper">
          <span class={`item period-more ${menuOpen() ? 'active' : ''}`} role="button" tabIndex={0} aria-label={t('period')} aria-expanded={menuOpen()} onKeyDown={actKey}
            onClick={() => { setMenuOpen(o => !o); setCandleTypeMenuOpen(false) }}>
            <svg viewBox="0 0 10 6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </span>
          <Show when={menuOpen()}>
            <div class="period-menu">
              <For each={props.periods}>{p => <span class={`period-menu-item ${p.text === props.period.text ? 'selected' : ''}`} onClick={() => { props.onPeriodChange(p); setMenuOpen(false) }}>{p.text}</span>}</For>
              <Show when={props.onIntervalBuilderClick}><span class="period-menu-item period-menu-builder" onClick={() => { setMenuOpen(false); props.onIntervalBuilderClick?.() }}>{t('interval_builder')}</span></Show>
            </div>
          </Show>
        </div>
      </Show>
      <Show when={props.features?.indicators !== false}>
        <div class="item tools" role="button" tabIndex={0} aria-label={t('indicator')} onKeyDown={actKey} onClick={props.onIndicatorClick}>
          <svg viewBox="0 0 20 20"><path d="M15.87 20H3.65C1.59 20 0 18.39 0 16.29V3.71C0 1.61 1.59 0 3.65 0H15.87C17.94 0 19.52 1.61 19.52 3.71c0 .65-.32.81-.95.81s-.95-.32-.95-.81c0-.97-.79-1.77-1.75-1.77H3.65c-.95 0-1.75.81-1.75 1.77V16.29c0 .97.79 1.77 1.75 1.77H15.87c.95 0 1.75-.81 1.75-1.77 0-.48.48-.97.95-.97s.95.48.95.97c0 1.94-1.59 3.71-3.65 3.71zm-.95-7.1c-.16 0-.48 0-.63-.16L11.27 9.35c-.32-.32-.32-.81 0-1.13s.79-.32 1.11 0l3.02 3.39c.32.32.32.81 0 1.13 0 .16-.16.16-.48.16zm-3.49.32c-.16 0-.32 0-.48-.16-.32-.32-.32-.65 0-.97l4.13-4.35c.32-.32.63-.32.95 0s.32.65 0 .97l-4.13 4.35c-.16.16-.32.16-.48.16zm-1.11-9.52c.32 0 1.11.16 1.11.97 0 .65-.95.48-1.27.48-1.43 0-1.9.81-2.06 1.45l-.32 1.94h1.59c.32 0 .63.32.63.65s-.32.65-.63.65H7.62L6.51 14.84Q6.35 16.29 5.4 16.29 4.44 16.29 4.92 14.84L6.03 10H4.6c-.32 0-.63-.32-.63-.65 0-.65.32-.81.63-.81h1.75l.48-2.1C7.14 3.71 9.52 3.55 10.32 3.71zm8.1 2.9c.16-.48.48-.65.95-.65.48.16.63.48.63.97l-1.59 6.45c-.16.48-.48.65-.95.65-.48-.16-.63-.48-.63-.97l1.59-6.45z" /></svg>
          <span>{t('indicator')}</span>
        </div>
      </Show>
      <Show when={props.features?.replay !== false && props.onReplayClick}>
        <div class={`item tools ${props.replayActive ? 'selected' : ''}`} role="button" tabIndex={0} aria-label={t('bar_replay')} aria-pressed={!!props.replayActive} title={t('bar_replay')} onKeyDown={actKey} onClick={props.onReplayClick}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M9.5 4.5 3.5 10l6 5.5v-11Zm7 0-6 5.5 6 5.5v-11Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /></svg>
          <span>{t('bar_replay')}</span>
        </div>
      </Show>
      <Show when={props.features?.chartType !== false && (props.allowSecondCandles || props.period.timespan !== 'second')}>
        <div class="candle-type-wrapper">
          <div class={`item tools candle-type ${candleTypeMenuOpen() ? 'active' : ''}`} role="button" tabIndex={0} aria-label={t('candle_type')} aria-haspopup="menu" aria-expanded={candleTypeMenuOpen()} title={t('candle_type')} onKeyDown={actKey}
            onClick={() => { setCandleTypeMenuOpen(o => !o); setMenuOpen(false) }}>
            <CandleTypeIcon type={props.candleType} />
          </div>
          <Show when={candleTypeMenuOpen()}>
            <div class="candle-type-menu" role="menu">
              <For each={candleTypes()}>{o => (
                <span class={`candle-type-menu-item ${o.key === props.candleType ? 'selected' : ''}`} role="menuitemradio" aria-checked={o.key === props.candleType}
                  onClick={() => { props.onCandleTypeChange(o.key); setCandleTypeMenuOpen(false) }}>
                  <span class="selection-mark" aria-hidden="true">{o.key === props.candleType ? '✓' : ''}</span>
                  <CandleTypeIcon type={o.key} /><span>{o.text}</span>
                </span>
              )}</For>
            </div>
          </Show>
        </div>
      </Show>
      <Show when={props.features?.settings !== false}>
        <div class="item tools" role="button" tabIndex={0} aria-label={t('setting')} title={t('setting')} onKeyDown={actKey} onClick={props.onSettingClick}>
          <svg viewBox="0 0 20 20"><path d="M19.74 12.54l-1.54-1.25c.07-.42.11-.86.11-1.29s-.04-.87-.11-1.29l1.54-1.25c.24-.19.33-.5.22-.79l-.02-.06c-.43-1.13-1.06-2.16-1.88-3.08l-.04-.05c-.2-.23-.53-.31-.83-.21l-1.92.65a7.3 7.3 0 0 0-2.35-1.29L12.55.74c-.06-.29-.3-.52-.61-.57L11.87.16a11.3 11.3 0 0 0-3.75 0l-.06.01c-.31.05-.55.28-.61.57l-.37 1.91a7.3 7.3 0 0 0-2.33 1.28l-1.93-.65c-.29-.1-.62-.02-.83.21l-.04.05c-.82.92-1.45 1.95-1.88 3.08l-.02.06c-.11.28-.02.59.22.79l1.56 1.26c-.07.42-.11.85-.11 1.27s.04.86.11 1.27L.26 12.54c-.24.19-.33.5-.22.79l.02.06c.43 1.13 1.06 2.16 1.88 3.08l.04.05c.2.23.53.31.83.21l1.93-.65c.7.55 1.49.98 2.33 1.28l.37 1.91c.06.29.3.52.61.57l.06.01a11.3 11.3 0 0 0 3.75 0l.06-.01c.31-.05.55-.28.61-.57l.37-1.9a7.3 7.3 0 0 0 2.35-1.29l1.92.65c.29.1.62.02.83-.21l.04-.05c.82-.92 1.45-1.95 1.88-3.08l.02-.06c.11-.27.02-.59-.22-.78zm-3.22-3.57c.06.34.09.68.09 1.03s-.03.69-.09 1.03l-.16.9 1.76 1.43c-.27.58-.6 1.13-1 1.64l-2.19-.73-.74.58a6 6 0 0 1-1.87 1.02l-.9.32-.42 2.17a9.7 9.7 0 0 1-2 0l-.42-2.17-.89-.32a6 6 0 0 1-1.86-1.02l-.74-.58-2.2.74c-.4-.51-.74-1.06-1-1.64l1.78-1.44-.15-.89a6.4 6.4 0 0 1 0-2.03l.15-.89-1.78-1.44c.27-.58.6-1.13 1-1.64l2.2.74.74-.58a6 6 0 0 1 1.86-1.02l.89-.32.42-2.17a9.7 9.7 0 0 1 2 0l.42 2.17.9.32a6 6 0 0 1 1.87 1.02l.74.58 2.19-.73c.4.51.74 1.06 1 1.64l-1.76 1.43.15.89zM10 5.85c-2.29 0-4.15 1.76-4.15 3.93S7.71 13.71 10 13.71s4.15-1.76 4.15-3.93S12.29 5.85 10 5.85zm1.87 5.7c-.5.47-1.16.73-1.87.73s-1.37-.26-1.87-.73a2.45 2.45 0 0 1 0-3.54c.5-.47 1.16-.73 1.87-.73s1.37.26 1.87.73a2.45 2.45 0 0 1 0 3.54z" /></svg>
        </div>
      </Show>
      <Show when={props.features?.fullscreen !== false}>
        <div class="item tools" role="button" tabIndex={0} aria-label={t(fullScreen() ? 'exit_full_screen' : 'full_screen')} title={t(fullScreen() ? 'exit_full_screen' : 'full_screen')} onKeyDown={actKey} onClick={() => toggleFullScreen(ref?.parentElement)}>
          <svg viewBox="0 0 20 20"><path d={fullScreen() ? 'M1.08 0 0 1.08 4.19 5.28 2.55 6.92h4.36V2.56L5.29 4.18 1.08 0zm14.73 5.28L20 1.08 18.92 0 14.71 4.18 13.09 2.56v4.35h4.36l-1.64-1.64zM4.17 14.7.08 18.81 1.16 20l4.11-4.2 1.64 1.64v-4.35H2.55l1.62 1.62zm13.28-1.62h-4.36v4.35l1.64-1.64 4.11 4.2 1.08-1.19-4.09-4.1 1.62-1.62z' : 'M2.93 1.77 7.58 6.41 6.39 7.6 1.77 2.93 0 4.7V0h4.7L2.93 1.77zm3.48 10.63L1.77 17.04 0 15.28v4.7h4.7l-1.77-1.77 4.64-4.64-1.17-1.17zM15.28 0l1.77 1.77-4.64 4.64 1.19 1.19 4.64-4.64L20 4.72V0h-4.72zm-1.71 12.4-1.19 1.19 4.64 4.64-1.77 1.77h4.72v-4.72l-1.77 1.77-4.64-4.64z'} /></svg>
        </div>
      </Show>
      <Show when={props.features?.screenshot !== false}>
        <div class="item tools" role="button" tabIndex={0} aria-label={t('screenshot')} title={t('screenshot')} onKeyDown={actKey} onClick={props.onScreenshotClick}>
          <svg viewBox="0 0 20 20"><path d="M6.51 1h6.98c.15 0 .28.11.31.26l.23 1.26c.11.61.63 1.05 1.23 1.05H17.5C18.88 3.57 20 4.72 20 6.14v10.29C20 17.85 18.88 19 17.5 19H2.5C1.12 19 0 17.85 0 16.43V6.14c0-1.42 1.12-2.57 2.5-2.57h2.24c.6 0 1.12-.44 1.23-1.05L6.2 1.26c.03-.15.16-.26.31-.26zm8.75 3.86c-1.2 0-2.23-.88-2.46-2.1l-.09-.47H7.29l-.09.47c-.22 1.22-1.25 2.1-2.46 2.1H2.5c-.69 0-1.25.58-1.25 1.29v10.29c0 .71.56 1.29 1.25 1.29h15c.69 0 1.25-.58 1.25-1.29V6.14c0-.71-.56-1.29-1.25-1.29h-2.24zM4.38 6.79H3.13c-.35 0-.63-.29-.63-.64s.28-.64.63-.64h1.25c.35 0 .63.29.63.64s-.28.64-.63.64zM10 6.14c-2.93 0-5.31 2.45-5.31 5.46S7.07 17.07 10 17.07s5.31-2.45 5.31-5.46S12.93 6.14 10 6.14zm0 1.29c2.24 0 4.06 1.87 4.06 4.18S12.24 15.79 10 15.79s-4.06-1.87-4.06-4.18S7.76 7.43 10 7.43zm0 2.25c-1.04 0-1.88.86-1.88 1.93s.84 1.93 1.88 1.93 1.88-.86 1.88-1.93-.84-1.93-1.88-1.93zm0 1.29c.34 0 .63.29.63.64s-.28.64-.63.64-.63-.29-.63-.64.28-.64.63-.64z" /></svg>
        </div>
      </Show>
      <For each={(props.headerButtons ?? []).filter(b => b.align !== 'right')}>{btn => (
        <div class={`item tools custom-header-btn ${btn.active ? 'selected' : ''}`} role="button" tabIndex={0} title={btn.title ?? btn.text} aria-label={btn.title ?? btn.text} onKeyDown={actKey} onClick={btn.onClick}>
          <span>{btn.text}</span>
        </div>
      )}</For>
      <Show when={props.headerLeftSlot}>
        <HeaderSlot renderer={props.headerLeftSlot} getChart={props.getChartInstance} className="klinecharts-pro-slot-header-left" />
      </Show>
      <div class="klinecharts-pro-drawing-actions">
        <Show when={props.headerRightSlot}>
          <HeaderSlot renderer={props.headerRightSlot} getChart={props.getChartInstance} className="klinecharts-pro-slot-header-right" />
        </Show>
        <For each={(props.headerButtons ?? []).filter(b => b.align === 'right')}>{btn => (
          <button type="button" class={`custom-header-action ${btn.active ? 'active' : ''}`} title={btn.title ?? btn.text} aria-label={btn.title ?? btn.text} onClick={btn.onClick}>
            {btn.text}
          </button>
        )}</For>
        <Show when={props.features?.undoRedo !== false}>
          <button type="button" aria-label={props.undoTitle} title={props.undoTitle} disabled={!props.canUndo} onClick={props.onUndo}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 3.5 3.5 7.5l4 4M3.5 7.5h8.5a4.5 4.5 0 0 1 0 9H8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
          <button type="button" aria-label={props.redoTitle} title={props.redoTitle} disabled={!props.canRedo} onClick={props.onRedo}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12.5 3.5 4 4-4 4M16.5 7.5H8a4.5 4.5 0 0 0 0 9h4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
        </Show>
        <Show when={props.features?.workspaces !== false}>
          <button type="button" class="layers-button" aria-label={t('workspaces')} title={t('workspaces')} onClick={props.onWorkspaces}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 4h6l2 2h8v11H2Z" fill="none" stroke="currentColor" stroke-width="1.4" /></svg>
          </button>
        </Show>
        <Show when={props.features?.objectTree !== false}>
          <button type="button" class="layers-button" aria-label={t('layers')} title={t('layers')} aria-expanded={props.objectsVisible} onClick={props.onObjects}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5 2 6.5l8 4 8-4-8-4Zm-8 8 8 4 8-4m-16 4 8 4 8-4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
        </Show>
      </div>
    </div>
  )
}

export default PeriodBar
