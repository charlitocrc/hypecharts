import { Component, createSignal, createMemo } from 'solid-js'
import { Modal, Select, type SelectDataSourceItem } from '../../component'
import i18n from '../../i18n'
import { createTimezoneSelectOptions } from './data'

export interface TimezoneModalProps {
  locale: string; timezone: SelectDataSourceItem; onClose: () => void; onConfirm: (timezone: SelectDataSourceItem) => void
}

const TimezoneModal: Component<TimezoneModalProps> = props => {
  const [inner, setInner] = createSignal(props.timezone)
  const options = createMemo(() => createTimezoneSelectOptions(props.locale))
  return (
    <Modal title={i18n('timezone', props.locale)} width={380} onClose={props.onClose}
      buttons={[
        { type: 'cancel', children: i18n('cancel', props.locale), onClick: props.onClose },
        { type: 'confirm', children: i18n('confirm', props.locale), onClick: () => { props.onConfirm(inner()); props.onClose() } }
      ]}>
      <Select style={{ width: '100%' }} value={inner().text} onSelected={tz => setInner(tz as SelectDataSourceItem)} dataSource={options()}/>
    </Modal>
  )
}

export default TimezoneModal
