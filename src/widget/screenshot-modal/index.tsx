import { Component } from 'solid-js'
import { Modal } from '../../component'
import i18n from '../../i18n'

export interface ScreenshotModalProps { locale: string; url: string; onClose: () => void }

const ScreenshotModal: Component<ScreenshotModalProps> = props => (
  <Modal title={i18n('screenshot', props.locale)} width={560} onClose={props.onClose} buttons={[
    { type: 'cancel', children: i18n('close', props.locale), onClick: props.onClose },
    {
      type: 'confirm', children: i18n('save', props.locale),
      onClick: () => { const a = document.createElement('a'); a.download = 'screenshot'; a.href = props.url; document.body.appendChild(a); a.click(); a.remove() }
    }
  ]}>
    <img style={{ width: '100%', display: 'block', 'border-radius': '6px', border: '1px solid var(--klinecharts-pro-border-color)' }} src={props.url}/>
  </Modal>
)

export default ScreenshotModal
