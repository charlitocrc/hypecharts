import { Component, createSignal, Show } from 'solid-js'
import { Modal } from '../../component'
import i18n from '../../i18n'
import { periodText } from '../../aggregate'
import type { Period } from '../../types'

export interface IntervalBuilderModalProps { locale: string; onClose: () => void; onConfirm: (period: Period) => void }

const UNITS: Array<Period['timespan']> = ['second', 'minute', 'hour', 'day', 'week', 'month']

const IntervalBuilderModal: Component<IntervalBuilderModalProps> = props => {
  const t = (k: string) => i18n(k, props.locale)
  const [value, setValue] = createSignal('15')
  const [unit, setUnit] = createSignal<Period['timespan']>('minute')
  const mult = () => Number(value())
  const valid = () => Number.isInteger(mult()) && mult() >= 1 && mult() <= 999
  const confirm = () => { if (!valid()) return; props.onConfirm({ multiplier: mult(), timespan: unit(), text: periodText(mult(), unit()) }); props.onClose() }

  return (
    <Modal class="klinecharts-pro-interval-builder-modal" title={t('interval_builder_title')} width={400} closeOnBackdrop onClose={props.onClose}
      buttons={[
        { type: 'cancel', children: t('cancel'), onClick: props.onClose },
        { type: 'confirm', children: t('interval_builder_apply'), disabled: !valid(), onClick: confirm }
      ]}>
      <div class="interval-builder-fields">
        <label class="interval-builder-field">
          <span>{t('interval_builder_value')}</span>
          <input type="number" min="1" max="999" step="1" aria-invalid={!valid()} value={value()}
            onKeyDown={e => { if (e.key === 'Enter') confirm() }} onInput={e => setValue(e.currentTarget.value)}/>
        </label>
        <label class="interval-builder-field">
          <span>{t('interval_builder_unit')}</span>
          <select value={unit()} onChange={e => setUnit(e.currentTarget.value as Period['timespan'])}>
            {UNITS.map(u => <option value={u}>{t(`unit_${u}`)}</option>)}
          </select>
        </label>
      </div>
      <p class="interval-builder-preview">{t('interval_builder_preview')}: <strong>{valid() ? periodText(mult(), unit()) : '—'}</strong></p>
      <Show when={!valid()}><p class="interval-builder-help">{t('interval_builder_invalid')}</p></Show>
    </Modal>
  )
}

export default IntervalBuilderModal
