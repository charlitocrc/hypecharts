import { Component, createSignal } from 'solid-js'
import { Modal } from '../../component'
import i18n from '../../i18n'

export interface GoToDateModalProps { locale: string; onClose: () => void; onConfirm: (timestamp: number) => void }

const GoToDateModal: Component<GoToDateModalProps> = props => {
  const t = (k: string) => i18n(k, props.locale)
  const [value, setValue] = createSignal('')
  const parsed = () => Date.parse(`${value()}Z`)
  const confirm = () => { if (value() === '' || !Number.isFinite(parsed())) return; props.onConfirm(parsed()); props.onClose() }

  return (
    <Modal class="klinecharts-pro-go-to-date-modal" title={t('go_to_date')} width={400} closeOnBackdrop onClose={props.onClose}
      buttons={[
        { type: 'cancel', children: t('cancel'), onClick: props.onClose },
        { type: 'confirm', children: t('confirm'), disabled: value() === '' || !Number.isFinite(parsed()), onClick: confirm }
      ]}>
      <label class="go-to-date-field">
        <span>{t('go_to_date_field')}</span>
        <input type="datetime-local" step="1" value={value()} onKeyDown={e => { if (e.key === 'Enter') confirm() }} onInput={e => setValue(e.currentTarget.value)}/>
      </label>
      <p class="go-to-date-help">{t('go_to_date_help')}</p>
    </Modal>
  )
}

export default GoToDateModal
