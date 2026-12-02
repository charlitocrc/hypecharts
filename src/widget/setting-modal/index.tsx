import { Component, createEffect, For, createSignal } from 'solid-js'
import { Styles, utils, DeepPartial } from 'klinecharts'
import { setByPath } from '../../objectUtils'
import { Modal, Select, Switch, type SelectDataSourceItem } from '../../component'
import i18n from '../../i18n'
import { getOptions } from './data'

export interface SettingModalProps {
  locale: string; currentStyles: Styles; onClose: () => void
  onChange: (style: DeepPartial<Styles>, key: string, value: any) => void
  onRestoreDefault: (options: SelectDataSourceItem[]) => void
}

const SettingModal: Component<SettingModalProps> = props => {
  const [styles, setStyles] = createSignal(props.currentStyles)
  const [options, setOptions] = createSignal(getOptions(props.locale))
  createEffect(() => setOptions(getOptions(props.locale)))

  const update = (option: SelectDataSourceItem, val: any) => {
    const style = {}, ss = utils.clone(styles())
    setByPath(style, option.key, val); setByPath(ss, option.key, val)
    setStyles(ss); setOptions(options().map(op => ({ ...op })))
    props.onChange(style, option.key, val)
  }

  return (
    <Modal title={i18n('setting', props.locale)} width={560} onClose={props.onClose} buttons={[
      { type: 'cancel', children: i18n('restore_default', props.locale), onClick: () => { props.onRestoreDefault(options()); props.onClose() } },
      { type: 'confirm', children: i18n('apply', props.locale), onClick: props.onClose }
    ]}>
      <div class="klinecharts-pro-setting-modal-content">
        <For each={options()}>{option => {
          const val = utils.formatValue(styles(), option.key)
          return <>
            <span>{option.text}</span>
            {option.component === 'select'
              ? <Select style={{ width: '120px' }} value={i18n(val as string, props.locale)} dataSource={option.dataSource} onSelected={d => update(option, (d as SelectDataSourceItem).key)}/>
              : <Switch open={!!val} onChange={() => update(option, !val)}/>}
          </>
        }}</For>
      </div>
    </Modal>
  )
}

export default SettingModal
