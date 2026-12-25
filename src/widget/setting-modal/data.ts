import i18n from '../../i18n'
import type { SelectDataSourceItem } from '../../component'

export type SettingSectionId = 'appearance' | 'price_labels' | 'price_axis'

export interface SettingOptionItem {
  key: string
  text: string
  section: SettingSectionId
  component: 'switch' | 'select'
  dataSource?: SelectDataSourceItem[]
}

const opts = (locale: string, keys: string[]) => keys.map(key => ({ key, text: i18n(key, locale) }))

export const getOptions = (locale: string): SettingOptionItem[] => [
  { key: 'grid.show', text: i18n('grid_show', locale), section: 'appearance', component: 'switch' },
  { key: 'smoothness', text: i18n('smoothness', locale), section: 'appearance', component: 'select', dataSource: opts(locale, ['off', 'low', 'medium', 'high']) },
  { key: 'candle.priceMark.last.show', text: i18n('last_price_show', locale), section: 'price_labels', component: 'switch' },
  { key: 'candle.priceMark.high.show', text: i18n('high_price_show', locale), section: 'price_labels', component: 'switch' },
  { key: 'candle.priceMark.low.show', text: i18n('low_price_show', locale), section: 'price_labels', component: 'switch' },
  { key: 'indicator.lastValueMark.show', text: i18n('indicator_last_value_show', locale), section: 'price_labels', component: 'switch' },
  { key: 'yAxis.type', text: i18n('price_axis_type', locale), section: 'price_axis', component: 'select', dataSource: opts(locale, ['normal', 'percentage', 'log']) },
  { key: 'yAxis.position', text: i18n('price_axis_position', locale), section: 'price_axis', component: 'select', dataSource: opts(locale, ['right', 'left']) },
  { key: 'yAxis.reverse', text: i18n('reverse_coordinate', locale), section: 'price_axis', component: 'switch' }
]

export const SETTING_SECTIONS: Array<{ id: SettingSectionId; titleKey: string }> = [
  { id: 'appearance', titleKey: 'setting_section_appearance' },
  { id: 'price_labels', titleKey: 'setting_section_price_labels' },
  { id: 'price_axis', titleKey: 'setting_section_price_axis' }
]
