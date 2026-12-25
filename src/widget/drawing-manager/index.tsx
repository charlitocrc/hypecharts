import { Component, For, Index, Show, createSignal, onMount, onCleanup } from 'solid-js'
import { Button, Modal } from '../../component'
import { TEXT_TOOLS, labelAlignOf, labelBaselineOf, type LabelAlign, type LabelBaseline } from '../../extension/annotation'
import { EXTENDABLE_TOOLS } from '../../extension/lines'
import i18n from '../../i18n'
import type { Period } from '../../types'
import { FIB_LEVEL_DEFAULTS, defaultLevelColor, fibLevels, formatFibLevels, levelStylesOf, parseFibLevels, sanitizeLevelStyles, showBandsOf, type LevelStyle } from '../../extension/fibLevels'
import { POSITION_TOOLS, riskOf } from '../../extension/position'
import { readDrawingPresets, writeDrawingPresets, type StoredDrawingPreset } from '../../persist'
import { drawingGroups } from '../../drawingObjects'
import { DrawingItem, DrawingStyleDraft, LineStyle, drawingLabel, drawingStyleSections, fromUserStyles, parsePoints, pointDrafts, withLevelAwareStyles } from './model'

interface ManagerProps {
  locale: string; drawings: DrawingItem[]; selected: string[]; canPaste: boolean
  onSelect: (id: string, additive: boolean) => void; onSelectGroup: (ids: string[], checked: boolean) => void
  onGroup: (name: string | undefined) => void
  onBulk: (action: 'delete' | 'duplicate' | 'show' | 'hide' | 'lock' | 'unlock') => void
  onReorder: (direction: -1 | 1) => void; onCopy: () => void; onPaste: () => void
  onEdit: (drawing: DrawingItem) => void; onToggle: (id: string, field: 'visible' | 'lock') => void
  onDuplicate: (id: string) => void; onRemove: (id: string) => void; onClose: () => void
}

export const DrawingManager: Component<ManagerProps> = props => {
  const t = (k: string) => i18n(k, props.locale)
  const [groupName, setGroupName] = createSignal('')
  return (
    <aside class="klinecharts-pro-drawing-manager" aria-label={t('drawing_objects')}>
      <div class="manager-heading"><strong>{t('drawing_objects')} ({props.drawings.length})</strong><button type="button" aria-label={t('close')} onClick={props.onClose}>×</button></div>
      <div class="object-toolbar">
        <button type="button" disabled={!props.selected.length} onClick={props.onCopy}>{t('copy_drawings')}</button>
        <button type="button" disabled={!props.canPaste} onClick={props.onPaste}>{t('paste_drawings')}</button>
        <span role="status">{props.selected.length} {t('objects_selected')}</span>
      </div>
      <Show when={props.selected.length > 0}>
        <div class="object-toolbar" aria-label={t('selection_actions')}>
          <For each={['delete', 'duplicate', 'show', 'hide', 'lock', 'unlock'] as const}>{a => <button type="button" onClick={() => props.onBulk(a)}>{t(`objects_${a}`)}</button>}</For>
          <button type="button" onClick={() => props.onReorder(1)}>{t('bring_forward')}</button>
          <button type="button" onClick={() => props.onReorder(-1)}>{t('send_backward')}</button>
          <input aria-label={t('drawing_group_name')} maxLength={80} placeholder={t('drawing_group_name')} value={groupName()} onInput={e => setGroupName(e.currentTarget.value)} />
          <button type="button" disabled={!groupName().trim()} onClick={() => { props.onGroup(groupName().trim()); setGroupName('') }}>{t('assign_group')}</button>
          <button type="button" onClick={() => props.onGroup(undefined)}>{t('ungroup_drawings')}</button>
        </div>
      </Show>
      <p class="layer-caption">{t('layer_order')}</p>
      <Show when={props.drawings.length > 0} fallback={<p>{t('drawing_objects_empty')}</p>}>
        <For each={drawingGroups(props.drawings)}>{group => (
          <section role="group" aria-label={group.name || t('ungrouped_drawings')}>
            <label class="object-group-heading">
              <input type="checkbox" aria-label={`${t('select_group')} ${group.name || t('ungrouped_drawings')}`} checked={group.drawings.every(d => props.selected.includes(d.id))} onChange={e => props.onSelectGroup(group.drawings.map(d => d.id), e.currentTarget.checked)} />
              <strong>{group.name || t('ungrouped_drawings')}</strong>
            </label>
            <ul><For each={group.drawings}>{d => (
              <li classList={{ selected: props.selected.includes(d.id) }} data-drawing-id={d.id}>
                <div class="object-row-heading">
                  <input type="checkbox" aria-label={`${t('select_drawing')} ${drawingLabel(d.name, props.locale)} ${d.id}`} checked={props.selected.includes(d.id)} onChange={() => props.onSelect(d.id, true)} />
                  <button type="button" class="drawing-name" onClick={() => { props.onSelect(d.id, false); props.onEdit(d) }}>
                    {drawingLabel(d.name, props.locale)}
                    <small>{t('object_layer')} {props.drawings.findIndex(x => x.id === d.id) + 1}</small>
                    <Show when={typeof d.extendData?.text === 'string'}><small>{d.extendData.text}</small></Show>
                    <Show when={d.timeframes?.length}><small>{d.timeframes!.join(' ')}</small></Show>
                  </button>
                </div>
                <div class="object-actions">
                  <button type="button" aria-pressed={d.visible !== false} onClick={() => props.onToggle(d.id, 'visible')}>{t(d.visible === false ? 'show_drawing' : 'hide_drawing')}</button>
                  <button type="button" aria-pressed={!!d.lock} onClick={() => props.onToggle(d.id, 'lock')}>{t(d.lock ? 'unlock_drawing' : 'lock_drawing')}</button>
                  <button type="button" onClick={() => props.onDuplicate(d.id)}>{t('duplicate_drawing')}</button>
                  <button type="button" onClick={() => props.onRemove(d.id)}>{t('delete_drawing')}</button>
                </div>
              </li>
            )}</For></ul>
          </section>
        )}</For>
      </Show>
    </aside>
  )
}

export const DrawingEditor: Component<{
  locale: string; drawing: DrawingItem; periods: Period[]; defaultPreset?: string
  onSetDefaultPreset?: (name: string | null) => void; onSave: (drawing: DrawingItem) => void; onClose: () => void
}> = props => {
  const t = (k: string) => i18n(k, props.locale)
  let form: HTMLFormElement | undefined
  const opener = document.activeElement as HTMLElement | null
  onMount(() => form?.querySelector<HTMLElement>('input, textarea, button')?.focus())
  onCleanup(() => { if (opener?.isConnected) opener.focus() })

  const orig = props.drawing, sec = drawingStyleSections(orig.name)
  const hex = (c: unknown) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : '#2962ff'
  const [style, setStyle] = createSignal<DrawingStyleDraft>(fromUserStyles(orig.styles?.user))
  const patchStyle = (p: Partial<DrawingStyleDraft>) => setStyle(c => ({ ...c, ...p }))
  const lineColor = () => hex(style().lineColor ?? orig.styles?.line?.color ?? orig.styles?.polygon?.borderColor)
  const defLevels = () => formatFibLevels(FIB_LEVEL_DEFAULTS[orig.name] ?? [])
  const [levels, setLevels] = createSignal(sec.levels ? formatFibLevels(fibLevels(orig as any, orig.name)) : '')
  const parsedLevels = () => parseFibLevels(levels())
  const [levelStyles, setLevelStyles] = createSignal<Record<string, LevelStyle>>(levelStylesOf(orig as any))
  const [showLabels, setShowLabels] = createSignal(orig.extendData?.showLabels !== false)
  const [showBands, setShowBands] = createSignal(showBandsOf(orig as any))
  const patchLevel = (lv: number, p: Partial<LevelStyle>) => setLevelStyles(c => ({ ...c, [String(lv)]: { ...c[String(lv)], ...p } }))
  const [accountSize, setAccountSize] = createSignal(String(riskOf(orig as any).accountSize ?? ''))
  const [riskPercent, setRiskPercent] = createSignal(String(riskOf(orig as any).riskPercent ?? ''))
  const [extendLeft, setExtendLeft] = createSignal(orig.extendData?.extendLeft === true)
  const [extendRight, setExtendRight] = createSignal(orig.extendData?.extendRight === true)
  const [labelAlign, setLabelAlign] = createSignal<LabelAlign>(labelAlignOf(orig as any))
  const [labelBaseline, setLabelBaseline] = createSignal<LabelBaseline>(labelBaselineOf(orig as any))
  const [presets, setPresets] = createSignal<StoredDrawingPreset[]>(readDrawingPresets())
  const [presetName, setPresetName] = createSignal('')
  const [selectedPreset, setSelectedPreset] = createSignal('')
  const [points, setPoints] = createSignal(pointDrafts(orig.points))
  const [text, setText] = createSignal(orig.extendData?.text ?? '')
  const [locked, setLocked] = createSignal(!!orig.lock)
  const [visible, setVisible] = createSignal(orig.visible !== false)
  const [timeframes, setTimeframes] = createSignal<string[]>(orig.timeframes ?? [])

  const applyPreset = (name: string) => {
    const pr = presets().find(x => x.name === name)
    if (!pr) return
    setStyle(c => ({ ...c, ...pr.draft }))
    const pl = sanitizeLevelStyles((pr.draft as any).levelStyles)
    if (sec.levels && pl) {
      setLevelStyles(pl)
      if (typeof pr.draft.showLabels === 'boolean') setShowLabels(pr.draft.showLabels)
      if (sec.bands && typeof pr.draft.showBands === 'boolean') setShowBands(pr.draft.showBands)
    }
  }
  const savePreset = () => {
    const name = presetName().trim()
    if (!name) return
    const draft: Record<string, unknown> = { ...style() }
    if (sec.levels) {
      draft.levelStyles = sanitizeLevelStyles(levelStyles()) ?? {}
      draft.showLabels = showLabels()
      if (sec.bands) draft.showBands = showBands()
    }
    const next = [...presets().filter(x => x.name !== name), { name, tool: orig.name, draft }]
    setPresets(next); writeDrawingPresets(next); setPresetName('')
  }
  const deletePreset = (name: string) => { const next = presets().filter(x => x.name !== name); setPresets(next); writeDrawingPresets(next) }
  const toggleTf = (txt: string, checked: boolean) => setTimeframes(cur => {
    const base = cur.length === 0 ? props.periods.map(p => p.text) : cur
    return checked ? [...new Set([...base, txt])] : base.filter(x => x !== txt)
  })
  const tfField = () => {
    const s = timeframes()
    return !s.length || s.length === props.periods.length ? undefined : props.periods.filter(p => s.includes(p.text)).map(p => p.text)
  }
  const valid = () => parsePoints(points()) !== null && (!sec.levels || parsedLevels() !== null)
  const buildExtend = () => {
    if (!TEXT_TOOLS.has(orig.name) && !sec.levels && !POSITION_TOOLS.has(orig.name) && !EXTENDABLE_TOOLS.has(orig.name)) return orig.extendData
    const next = { ...(orig.extendData ?? {}) }
    if (TEXT_TOOLS.has(orig.name)) next.text = text()
    if (orig.name === 'text') {
      labelAlign() === 'left' ? delete next.align : (next.align = labelAlign())
      labelBaseline() === 'top' ? delete next.baseline : (next.baseline = labelBaseline())
    }
    if (EXTENDABLE_TOOLS.has(orig.name)) {
      extendLeft() ? (next.extendLeft = true) : delete next.extendLeft
      extendRight() ? (next.extendRight = true) : delete next.extendRight
    }
    if (sec.levels) {
      levels() === defLevels() ? delete next.levels : (next.levels = parsedLevels())
      const clean = sanitizeLevelStyles(levelStyles())
      clean ? (next.levelStyles = clean) : delete next.levelStyles
      showLabels() ? delete next.showLabels : (next.showLabels = false)
      if (sec.bands) showBands() ? delete next.showBands : (next.showBands = false)
    }
    if (POSITION_TOOLS.has(orig.name)) {
      const a = Number(accountSize()), p = Number(riskPercent()), risk: Record<string, number> = {}
      if (Number.isFinite(a) && a > 0) risk.accountSize = a
      if (Number.isFinite(p) && p > 0) risk.riskPercent = p
      Object.keys(risk).length ? (next.risk = risk) : delete next.risk
    }
    return Object.keys(next).length ? next : null
  }

  return (
    <Modal class="klinecharts-pro-drawing-editor" title={drawingLabel(orig.name, props.locale)} width={480} closeOnBackdrop onClose={props.onClose}>
      <form ref={form} onKeyDown={e => {
        if (e.key !== 'Tab') return
        const ctrls = Array.from(form?.querySelectorAll<HTMLElement>('input, textarea, select, button:not(:disabled)') ?? [])
        if (e.shiftKey && document.activeElement === ctrls[0]) { e.preventDefault(); ctrls[ctrls.length - 1]?.focus() }
        if (!e.shiftKey && document.activeElement === ctrls[ctrls.length - 1]) { e.preventDefault(); ctrls[0]?.focus() }
      }} onSubmit={e => {
        e.preventDefault()
        const pts = parsePoints(points())
        if (!valid() || !pts) return
        props.onSave({ ...orig, points: pts, lock: locked(), visible: visible(), styles: withLevelAwareStyles(orig.styles, style(), sec.levels), extendData: buildExtend(), timeframes: tfField() ?? [] })
      }}>
        <Show when={presets().length > 0 || sec.line || sec.fill || sec.text || sec.levels}>
          <fieldset class="style-fields"><legend>{t('drawing_presets')}</legend>
            <Show when={presets().length > 0}>
              <label>{t('preset_apply')}<select value={selectedPreset()} onChange={e => { setSelectedPreset(e.currentTarget.value); if (e.currentTarget.value) applyPreset(e.currentTarget.value) }}>
                <option value="" disabled>—</option><For each={presets()}>{p => <option value={p.name}>{p.name}</option>}</For>
              </select></label>
              <button type="button" disabled={!selectedPreset()} onClick={() => { deletePreset(selectedPreset()); setSelectedPreset('') }}>{t('preset_delete')}</button>
            </Show>
            <label>{t('preset_name')}<input type="text" value={presetName()} onInput={e => setPresetName(e.currentTarget.value)} /></label>
            <button type="button" disabled={!presetName().trim()} onClick={savePreset}>{t('preset_save')}</button>
            <Show when={props.onSetDefaultPreset}>
              <label class="check preset-default"><input type="checkbox" disabled={!selectedPreset()} checked={!!selectedPreset() && props.defaultPreset === selectedPreset()} onChange={e => props.onSetDefaultPreset!(e.currentTarget.checked ? selectedPreset() : null)} />{t('preset_use_for_new')}</label>
            </Show>
          </fieldset>
        </Show>
        <Show when={sec.line}>
          <fieldset class="style-fields"><legend>{t('drawing_line')}</legend>
            <label>{t('drawing_color')}<input type="color" value={lineColor()} onInput={e => patchStyle({ lineColor: e.currentTarget.value })} /></label>
            <label>{t('drawing_width')}<select aria-label={t('drawing_width')} value={String(style().lineWidth ?? orig.styles?.line?.size ?? 1)} onChange={e => patchStyle({ lineWidth: Number(e.currentTarget.value) })}>
              <For each={[1, 2, 3, 4, 5, 6, 8, 10]}>{s => <option value={String(s)}>{s}px</option>}</For>
            </select></label>
            <label>{t('drawing_line_style')}<select aria-label={t('drawing_line_style')} value={style().lineStyle ?? 'solid'} onChange={e => patchStyle({ lineStyle: e.currentTarget.value as LineStyle })}>
              <option value="solid">{t('line_solid')}</option><option value="dashed">{t('line_dashed')}</option><option value="dotted">{t('line_dotted')}</option>
            </select></label>
            <label>{t('drawing_line_opacity')} {style().lineOpacity ?? 100}%<input type="range" aria-label={t('drawing_line_opacity')} min="10" max="100" step="10" value={style().lineOpacity ?? 100} onInput={e => patchStyle({ lineOpacity: Number(e.currentTarget.value) })} /></label>
          </fieldset>
        </Show>
        <Show when={sec.fill}>
          <fieldset class="style-fields"><legend>{t('drawing_fill')}</legend>
            <label>{t('drawing_fill_color')}<input type="color" value={hex(style().fillColor)} onInput={e => patchStyle({ fillColor: e.currentTarget.value })} /></label>
            <label>{t('drawing_opacity')} {style().fillOpacity ?? 20}%<input type="range" aria-label={t('drawing_opacity')} min="0" max="100" step="5" value={style().fillOpacity ?? 20} onInput={e => patchStyle({ fillColor: hex(style().fillColor), fillOpacity: Number(e.currentTarget.value) })} /></label>
          </fieldset>
        </Show>
        <Show when={sec.text}>
          <fieldset class="style-fields"><legend>{t('drawing_text_style')}</legend>
            <label>{t('drawing_text_color')}<input type="color" value={hex(style().textColor ?? orig.styles?.text?.color)} onInput={e => patchStyle({ textColor: e.currentTarget.value })} /></label>
            <label>{t('drawing_text_size')}<select aria-label={t('drawing_text_size')} value={String(style().textSize ?? orig.styles?.text?.size ?? 12)} onChange={e => patchStyle({ textSize: Number(e.currentTarget.value) })}>
              <For each={[10, 11, 12, 14, 16, 18, 20, 24, 28]}>{s => <option value={String(s)}>{s}px</option>}</For>
            </select></label>
            <label class="check"><input type="checkbox" checked={!!style().textBold} onChange={e => patchStyle({ textBold: e.currentTarget.checked })} />{t('drawing_text_bold')}</label>
            <Show when={orig.name === 'text'}>
              <label>{t('drawing_label_align')}<select aria-label={t('drawing_label_align')} value={labelAlign()} onChange={e => setLabelAlign(e.currentTarget.value as LabelAlign)}>
                <option value="left">{t('align_left')}</option><option value="center">{t('align_center')}</option><option value="right">{t('align_right')}</option>
              </select></label>
              <label>{t('drawing_label_valign')}<select aria-label={t('drawing_label_valign')} value={labelBaseline()} onChange={e => setLabelBaseline(e.currentTarget.value as LabelBaseline)}>
                <option value="top">{t('valign_top')}</option><option value="middle">{t('valign_middle')}</option><option value="bottom">{t('valign_bottom')}</option>
              </select></label>
            </Show>
            <label class="check"><input type="checkbox" checked={style().textBackground !== undefined} onChange={e => patchStyle({ textBackground: e.currentTarget.checked ? '#2962ff' : undefined })} />{t('drawing_text_background')}</label>
            <Show when={style().textBackground !== undefined}><label>{t('drawing_text_background')}<input type="color" value={hex(style().textBackground)} onInput={e => patchStyle({ textBackground: e.currentTarget.value })} /></label></Show>
          </fieldset>
        </Show>
        <Show when={sec.levels}>
          <fieldset><legend>{t('fib_levels')}</legend>
            <label>{t('fib_levels_help')}<input type="text" inputmode="decimal" value={levels()} aria-invalid={parsedLevels() === null} onInput={e => setLevels(e.currentTarget.value)} /></label>
            <Index each={parsedLevels() ?? []}>{(lv, i) => <div class="level-fields">
              <span>{lv().toFixed(3).replace(/\.?0+$/, '') || '0'}</span>
              <input type="color" aria-label={`${t('drawing_color')} ${i + 1}`} value={hex(levelStyles()[String(lv())]?.color ?? defaultLevelColor(lv()))} onInput={e => patchLevel(lv(), { color: e.currentTarget.value })} />
              <label class="check"><input type="checkbox" checked={levelStyles()[String(lv())]?.visible !== false} onChange={e => patchLevel(lv(), { visible: e.currentTarget.checked })} />{t('fib_level_visible')}</label>
            </div>}</Index>
            <label class="check"><input type="checkbox" checked={showLabels()} onChange={e => setShowLabels(e.currentTarget.checked)} />{t('fib_show_labels')}</label>
            <Show when={sec.bands}><label class="check"><input type="checkbox" checked={showBands()} onChange={e => setShowBands(e.currentTarget.checked)} />{t('fib_show_bands')}</label></Show>
          </fieldset>
        </Show>
        <Show when={POSITION_TOOLS.has(orig.name)}>
          <fieldset class="style-fields"><legend>{t('position_risk')}</legend>
            <label>{t('position_account_size')}<input type="number" min="0" step="any" value={accountSize()} onInput={e => setAccountSize(e.currentTarget.value)} /></label>
            <label>{t('position_risk_percent')}<input type="number" min="0" max="100" step="any" value={riskPercent()} onInput={e => setRiskPercent(e.currentTarget.value)} /></label>
          </fieldset>
        </Show>
        <Show when={TEXT_TOOLS.has(orig.name)}><label>{t('text')}<textarea rows={3} value={text()} onInput={e => setText(e.currentTarget.value)} /></label></Show>
        <Show when={orig.points.length <= 8} fallback={<p>{t('drawing_edit_on_chart')}</p>}>
          <fieldset><legend>{t('drawing_coordinates')}</legend>
            <Index each={points()}>{(pt, i) => <div class="point-fields">
              <span>{i + 1}</span>
              <Show when={pt().value !== undefined}><label>{t('drawing_price')}<input type="number" step="any" required value={pt().value} onInput={e => setPoints(c => c.map((p, k) => k === i ? { ...p, value: e.currentTarget.value } : p))} /></label></Show>
              <Show when={pt().time !== undefined}><label>{t('drawing_time_utc')}<input type="datetime-local" step="1" required value={pt().time} onInput={e => setPoints(c => c.map((p, k) => k === i ? { ...p, time: e.currentTarget.value } : p))} /></label></Show>
            </div>}</Index>
          </fieldset>
        </Show>
        <Show when={props.periods.length > 1}>
          <fieldset class="style-fields"><legend>{t('drawing_timeframes')}</legend>
            <label class="check"><input type="checkbox" checked={!timeframes().length} onChange={e => setTimeframes(e.currentTarget.checked ? [] : props.periods.map(p => p.text))} />{t('drawing_timeframes_all')}</label>
            <div class="timeframe-choices"><For each={props.periods}>{p => <label class="check"><input type="checkbox" checked={!timeframes().length || timeframes().includes(p.text)} onChange={e => toggleTf(p.text, e.currentTarget.checked)} />{p.text}</label>}</For></div>
          </fieldset>
        </Show>
        <Show when={EXTENDABLE_TOOLS.has(orig.name)}>
          <div class="timeframe-choices">
            <label class="check"><input type="checkbox" checked={extendLeft()} onChange={e => setExtendLeft(e.currentTarget.checked)} />{t('drawing_extend_left')}</label>
            <label class="check"><input type="checkbox" checked={extendRight()} onChange={e => setExtendRight(e.currentTarget.checked)} />{t('drawing_extend_right')}</label>
          </div>
        </Show>
        <div class="timeframe-choices">
          <label class="check"><input type="checkbox" checked={locked()} onChange={e => setLocked(e.currentTarget.checked)} />{t('lock_drawing')}</label>
          <label class="check"><input type="checkbox" checked={visible()} onChange={e => setVisible(e.currentTarget.checked)} />{t('show_drawing')}</label>
        </div>
        <div class="editor-actions">
          <Show when={sec.line || sec.fill || sec.text || sec.levels}>
            <Button type="ghost" align="left" class="reset-style" onClick={() => { setStyle({}); setLevels(defLevels()); setLevelStyles({}); setShowLabels(true); setShowBands(true) }}>{t('drawing_reset_style')}</Button>
          </Show>
          <Button type="cancel" onClick={props.onClose}>{t('cancel')}</Button>
          <Button type="confirm" htmlType="submit" disabled={!valid()}>{t('apply')}</Button>
        </div>
      </form>
    </Modal>
  )
}
