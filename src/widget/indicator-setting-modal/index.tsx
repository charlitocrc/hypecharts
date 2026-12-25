import { Component, For, Index, Show, createMemo, createSignal } from 'solid-js'
import type { Period } from '../../types'
import { Modal } from '../../component'
import i18n from '../../i18n'
import { indicatorType, PlotStyle } from '../../persist'
import { PRICE_SOURCES } from '../../indicator/timeframe'
import { isStudySource, type StudySourceOption } from '../../indicator/studySource'
import data, { IndicatorParamConfig } from './data'
import {
  GUIDE_LEVEL_DEFAULTS, IndicatorParamError, PlotDraft, applyPlotStyles, createDefaultParamDrafts,
  createParamDrafts, diffPlotStyles, parseGuideLevels, stepParamDraft, validateParamDrafts
} from './model'

export interface IndicatorCalcInputs { source: string; offset: number; timeframe: string }
export interface IndicatorSettingParams {
  indicatorName: string; paneId: string; calcParams: number[]; plots: PlotDraft[]
  plotStyles?: Record<string, PlotStyle>; source?: string; offset?: number; timeframe?: string
}
export interface IndicatorSettingModalProps {
  locale: string; periods?: Period[]; studySources?: StudySourceOption[]; params: IndicatorSettingParams
  onClose: () => void
  onConfirm: (calcParams: number[] | null, plots: Record<string, PlotStyle> | undefined, inputs: IndicatorCalcInputs) => void
  onSaveTemplate?: (name: string, template: { typeId: string; calcParams?: number[]; plots?: Record<string, PlotStyle>; source?: string; offset?: number; timeframe?: string }) => void
  moveTargets?: Array<{ id: string; label: string }>; onMovePane?: (targetPaneId: string) => void
  paneOrder?: { up: boolean; down: boolean }; onReorderPane?: (direction: -1 | 1) => void
  paneMaximized?: boolean; onToggleMaximizePane?: () => void
}

const SIZES = [1, 2, 3, 4]

const IndicatorSettingModal: Component<IndicatorSettingModalProps> = props => {
  const t = (k: string) => i18n(k, props.locale)
  const type = () => indicatorType(props.params.indicatorName)
  const config = (): IndicatorParamConfig[] => data[type()] ?? []
  const [drafts, setDrafts] = createSignal(createParamDrafts(config(), props.params.calcParams))
  const validation = createMemo(() => validateParamDrafts(config(), drafts()))
  const [plots, setPlots] = createSignal(applyPlotStyles(props.params.plots, props.params.plotStyles))
  const initialSource = (): string => {
    const raw = props.params.source ?? ''
    if ((PRICE_SOURCES as readonly string[]).includes(raw)) return raw
    if (isStudySource(raw) && (props.studySources ?? []).some(s => s.value === raw)) return raw
    return 'close'
  }
  const [source, setSource] = createSignal<string>(initialSource())
  const [offset, setOffset] = createSignal(typeof props.params.offset === 'number' && props.params.offset !== 0 ? String(Math.round(props.params.offset)) : '')
  const [timeframe, setTimeframe] = createSignal(props.params.timeframe ?? '')
  const defaultGuides = () => GUIDE_LEVEL_DEFAULTS[type()]
  const [guideText, setGuideText] = createSignal(
    (props.params.plotStyles?.guides?.levels ?? defaultGuides() ?? []).join(', ')
  )
  const [templateName, setTemplateName] = createSignal('')
  const inputs = (): IndicatorCalcInputs => ({ source: source(), offset: offset().trim() === '' ? 0 : (Number(offset()) || 0), timeframe: timeframe() })
  const mergedPlots = (): Record<string, PlotStyle> | undefined => {
    const diff = diffPlotStyles(props.params.plots, plots())
    const def = defaultGuides()
    if (!def) return diff
    const parsed = parseGuideLevels(guideText())
    const same = parsed && parsed.length === def.length && parsed.every((v, i) => v === def[i])
    if (!parsed || same) return diff
    return { ...(diff ?? {}), guides: { ...(diff?.guides ?? {}), levels: parsed } }
  }
  const updatePlot = (i: number, patch: Partial<PlotDraft>) => setPlots(cur => cur.map((p, k) => k === i ? { ...p, ...patch } : p))
  const updateDraft = (i: number, v: string) => setDrafts(cur => cur.map((x, k) => k === i ? v : x))

  const errMsg = (err: IndicatorParamError | undefined, item: IndicatorParamConfig): string => {
    if (err === 'required') return t('indicator_param_required')
    if (err === 'number') return t('indicator_param_number')
    if (err === 'precision') return item.precision === 0 ? t('indicator_param_whole_number') : `${t('indicator_param_decimal_places')} ${item.precision}`
    if (err === 'min') return `${t('indicator_param_minimum')} ${item.min}`
    if (err === 'max') return `${t('indicator_param_maximum')} ${item.max}`
    return err === 'sequence' ? t('indicator_param_sequence') : ''
  }

  const apply = () => {
    const res = validation()
    if (!res.isValid) return
    props.onConfirm(config().length > 0 ? res.values : null, mergedPlots(), inputs())
    props.onClose()
  }

  const saveTemplate = () => {
    const name = templateName().trim()
    if (!name || !props.onSaveTemplate) return
    const res = validation(), pl = mergedPlots(), calc = inputs()
    props.onSaveTemplate(name, {
      typeId: type(),
      ...(config().length > 0 && res.isValid ? { calcParams: res.values } : {}),
      ...(pl ? { plots: pl } : {}),
      ...(calc.source !== 'close' ? { source: calc.source } : {}),
      ...(calc.offset !== 0 ? { offset: calc.offset } : {}),
      ...(calc.timeframe !== '' ? { timeframe: calc.timeframe } : {})
    })
    setTemplateName('')
  }

  return (
    <Modal class="klinecharts-pro-indicator-setting-modal" title={t('indicator_settings')} width={500} closeOnBackdrop onClose={props.onClose}>
      <form class="klinecharts-pro-indicator-setting-modal-form" onSubmit={e => { e.preventDefault(); apply() }}>
        <div class="klinecharts-pro-indicator-setting-summary">
          <span class="indicator-code">{type()}</span>
          <span class="indicator-name">{t(type().toLowerCase())}</span>
          <span class="indicator-placement">{t(props.params.paneId === 'candle_pane' ? 'indicator_on_chart' : 'indicator_new_pane')}</span>
          <Show when={props.paneOrder && props.onReorderPane}>
            <div class="pane-order-controls">
              <button type="button" aria-label={t('indicator_pane_up')} title={t('indicator_pane_up')} disabled={!props.paneOrder?.up} onClick={() => props.onReorderPane?.(-1)}>↑</button>
              <button type="button" aria-label={t('indicator_pane_down')} title={t('indicator_pane_down')} disabled={!props.paneOrder?.down} onClick={() => props.onReorderPane?.(1)}>↓</button>
              <Show when={props.onToggleMaximizePane}>
                <button
                  type="button"
                  aria-label={t(props.paneMaximized ? 'indicator_pane_restore' : 'indicator_pane_maximize')}
                  title={t(props.paneMaximized ? 'indicator_pane_restore' : 'indicator_pane_maximize')}
                  onClick={() => props.onToggleMaximizePane?.()}
                >{props.paneMaximized ? '⤡' : '⤢'}</button>
              </Show>
            </div>
          </Show>
          <Show when={(props.moveTargets?.length ?? 0) > 0 && props.onMovePane}>
            <select class="move-pane-select" aria-label={t('indicator_move_to')} value="" onChange={e => { if (e.currentTarget.value) { props.onMovePane!(e.currentTarget.value); props.onClose() } }}>
              <option value="" disabled>{t('indicator_move_to')}</option>
              <For each={props.moveTargets}>{target => <option value={target.id}>{target.label}</option>}</For>
            </select>
          </Show>
        </div>

        <div class="klinecharts-pro-indicator-setting-body">
          <Show when={config().length === 0 && plots().length === 0}>
            <div class="klinecharts-pro-indicator-setting-empty"><span class="empty-icon">✓</span><span>{t('indicator_no_adjustable_params')}</span></div>
          </Show>
          <Show when={config().length > 0}>
            <div class="klinecharts-pro-indicator-setting-intro"><strong>{t('indicator_parameters')}</strong><span>{t('indicator_parameters_help')}</span></div>
            <div class="klinecharts-pro-indicator-setting-fields">
              <For each={config()}>{(item, index) => {
                const err = () => validation().errors[index()], errId = `indicator-param-${index()}-error`
                return (
                  <div class="parameter-row" classList={{ invalid: err() !== undefined }}>
                    <div class="parameter-copy">
                      <label for={`indicator-param-${index()}`}>{t(item.paramNameKey)}</label>
                      <div class="parameter-meta">
                        <Show when={item.default !== undefined}><span>{t('indicator_param_default')}: {item.default}</span></Show>
                        <Show when={!item.options}><span>{t('indicator_param_min')}: {item.min}</span></Show>
                        <Show when={item.optional}><span class="optional">{t('indicator_param_optional')}</span></Show>
                      </div>
                    </div>
                    <Show when={item.options} fallback={
                      <div class="parameter-control">
                        <button type="button" class="step-button" aria-label={`${t('indicator_param_decrease')} ${t(item.paramNameKey)}`} onClick={() => updateDraft(index(), stepParamDraft(drafts()[index()] ?? '', item, -1))}>−</button>
                        <input id={`indicator-param-${index()}`} type="text" inputmode="decimal" autocomplete="off" value={drafts()[index()] ?? ''} aria-invalid={err() !== undefined} aria-describedby={err() !== undefined ? errId : undefined}
                          onInput={e => updateDraft(index(), e.currentTarget.value)}
                          onKeyDown={e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); updateDraft(index(), stepParamDraft(drafts()[index()] ?? '', item, e.key === 'ArrowUp' ? 1 : -1)) } }} />
                        <button type="button" class="step-button" aria-label={`${t('indicator_param_increase')} ${t(item.paramNameKey)}`} onClick={() => updateDraft(index(), stepParamDraft(drafts()[index()] ?? '', item, 1))}>+</button>
                        <Show when={err() !== undefined}><span id={errId} class="parameter-error">{errMsg(err(), item)}</span></Show>
                      </div>
                    }>
                      <div class="parameter-control select">
                        <select id={`indicator-param-${index()}`} value={drafts()[index()] ?? ''} onChange={e => updateDraft(index(), e.currentTarget.value)}>
                          <For each={item.options}>{(key, oi) => <option value={String(oi())}>{t(key)}</option>}</For>
                        </select>
                      </div>
                    </Show>
                  </div>
                )
              }}</For>
            </div>
          </Show>

          <div class="klinecharts-pro-indicator-setting-intro"><strong>{t('indicator_calculation')}</strong><span>{t('indicator_calculation_help')}</span></div>
          <div class="klinecharts-pro-indicator-setting-fields">
            <div class="parameter-row">
              <div class="parameter-copy"><label for="indicator-input-source">{t('indicator_source')}</label><div class="parameter-meta"><span>{t('indicator_param_default')}: {t('indicator_source_close')}</span></div></div>
              <div class="parameter-control select">
                <select id="indicator-input-source" value={source()} onChange={e => setSource(e.currentTarget.value)}>
                  <For each={[...PRICE_SOURCES]}>{o => <option value={o}>{t(`indicator_source_${o}`)}</option>}</For>
                  <Show when={(props.studySources?.length ?? 0) > 0}>
                    <optgroup label={t('indicator')}>
                      <For each={props.studySources ?? []}>{s => <option value={s.value}>{s.label}</option>}</For>
                    </optgroup>
                  </Show>
                </select>
              </div>
            </div>
            <Show when={(props.periods?.length ?? 0) > 0}>
              <div class="parameter-row">
                <div class="parameter-copy"><label for="indicator-input-timeframe">{t('indicator_timeframe')}</label><div class="parameter-meta"><span>{t('indicator_param_default')}: {t('indicator_timeframe_chart')}</span></div></div>
                <div class="parameter-control select">
                  <select id="indicator-input-timeframe" value={timeframe()} onChange={e => setTimeframe(e.currentTarget.value)}>
                    <option value="">{t('indicator_timeframe_chart')}</option>
                    <For each={props.periods ?? []}>{p => <option value={p.text}>{p.text}</option>}</For>
                  </select>
                </div>
              </div>
            </Show>
            <div class="parameter-row">
              <div class="parameter-copy"><label for="indicator-input-offset">{t('indicator_offset')}</label><div class="parameter-meta"><span>{t('indicator_param_default')}: 0</span></div></div>
              <div class="parameter-control"><input id="indicator-input-offset" type="text" inputmode="numeric" autocomplete="off" value={offset()} onInput={e => setOffset(e.currentTarget.value)} /></div>
            </div>
          </div>

          <Show when={plots().length > 0}>
            <div class="klinecharts-pro-indicator-setting-intro"><strong>{t('indicator_style')}</strong><span>{t('indicator_style_help')}</span></div>
            <div class="klinecharts-pro-indicator-setting-plots">
              <Index each={plots()}>{(plot, i) => (
                <div class="plot-row" classList={{ muted: !plot().visible }}>
                  <label class="plot-visible"><input type="checkbox" checked={plot().visible} onChange={e => updatePlot(i, { visible: e.currentTarget.checked })} /><span>{plot().title}</span></label>
                  <Show when={plot().bar} fallback={<input type="color" aria-label={`${t('indicator_plot_color')} ${plot().title}`} value={plot().color} onInput={e => updatePlot(i, { color: e.currentTarget.value })} />}>
                    <input type="color" aria-label={`${t('indicator_plot_color')} ${plot().title}`} title={t('indicator_plot_single_color')} value={plot().color || plot().upColor} onInput={e => updatePlot(i, { color: e.currentTarget.value, upColor: '', downColor: '' })} />
                    <input type="color" aria-label={`${t('indicator_plot_up_color')} ${plot().title}`} title={t('indicator_plot_up_color')} value={plot().upColor} onInput={e => updatePlot(i, { upColor: e.currentTarget.value, color: '' })} />
                    <input type="color" aria-label={`${t('indicator_plot_down_color')} ${plot().title}`} title={t('indicator_plot_down_color')} value={plot().downColor} onInput={e => updatePlot(i, { downColor: e.currentTarget.value, color: '' })} />
                  </Show>
                  <Show when={plot().line}>
                    <select aria-label={`${t('indicator_plot_width')} ${plot().title}`} value={String(plot().size)} onChange={e => updatePlot(i, { size: Number(e.currentTarget.value) })}>
                      <For each={[...new Set([...SIZES, plot().size])].sort((a, b) => a - b)}>{s => <option value={String(s)}>{s}px</option>}</For>
                    </select>
                    <select aria-label={`${t('indicator_plot_line_style')} ${plot().title}`} value={plot().style} onChange={e => updatePlot(i, { style: e.currentTarget.value === 'dashed' ? 'dashed' : 'solid' })}>
                      <option value="solid">{t('line_solid')}</option><option value="dashed">{t('line_dashed')}</option>
                    </select>
                  </Show>
                  <span class="plot-opacity">
                    <input type="range" aria-label={`${t('indicator_plot_opacity')} ${plot().title}`} min="10" max="100" step="10" value={plot().opacity} onInput={e => updatePlot(i, { opacity: Number(e.currentTarget.value) })} />
                    {plot().opacity}%
                  </span>
                </div>
              )}</Index>
              <Show when={defaultGuides()}>
                <div class="parameter-row">
                  <div class="parameter-copy">
                    <label for="indicator-guide-levels">{t('indicator_guide_levels')}</label>
                    <div class="parameter-meta"><span>{t('indicator_param_default')}: {defaultGuides()!.join(', ')}</span></div>
                  </div>
                  <div class="parameter-control">
                    <input id="indicator-guide-levels" type="text" autocomplete="off" value={guideText()} onInput={e => setGuideText(e.currentTarget.value)} />
                  </div>
                </div>
              </Show>
            </div>
          </Show>
        </div>

        <div class="klinecharts-pro-indicator-setting-actions">
          <button type="button" class="reset-button" onClick={() => { setDrafts(createDefaultParamDrafts(config())); setPlots(props.params.plots); setGuideText((defaultGuides() ?? []).join(', ')); setSource('close'); setOffset(''); setTimeframe('') }}>{t('restore_default')}</button>
          <div class="primary-actions">
            <button type="button" class="cancel-button" onClick={props.onClose}>{t('cancel')}</button>
            <button type="submit" class="apply-button" disabled={!validation().isValid}>{t('apply')}</button>
          </div>
        </div>
        <Show when={props.onSaveTemplate}>
          <div class="klinecharts-pro-indicator-setting-template">
            <input type="text" value={templateName()} placeholder={t('indicator_template_name')} aria-label={t('indicator_template_name')} onInput={e => setTemplateName(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveTemplate() } }} />
            <button type="button" class="template-save-button" disabled={!templateName().trim()} onClick={saveTemplate}>{t('indicator_template_save')}</button>
          </div>
        </Show>
      </form>
    </Modal>
  )
}

export default IndicatorSettingModal
