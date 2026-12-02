import { Component, onMount } from 'solid-js'
import { Modal } from '../../component'
import i18n from '../../i18n'

export interface TextEditorModalProps { locale: string; text: string; onConfirm: (text: string) => void; onClose: () => void }

const TextEditorModal: Component<TextEditorModalProps> = props => {
  let ref: HTMLTextAreaElement | undefined
  const confirm = () => props.onConfirm(ref?.value ?? '')
  onMount(() => { ref?.focus(); ref?.select() })

  return (
    <Modal title={i18n('edit_text', props.locale)} width={380} onClose={props.onClose}
      buttons={[{ type: 'cancel', children: i18n('cancel', props.locale), onClick: props.onClose }, { type: 'confirm', children: i18n('confirm', props.locale), onClick: confirm }]}>
      <textarea ref={ref} class="klinecharts-pro-text-editor" rows={4} maxLength={500} value={props.text}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); confirm() }
          else if (e.key === 'Escape') { e.preventDefault(); props.onClose() }
        }}/>
      <p class="klinecharts-pro-text-editor-hint">{i18n('text_editor_hint', props.locale)}</p>
    </Modal>
  )
}

export default TextEditorModal
