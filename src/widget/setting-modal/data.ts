import i18n from '../../i18n'

const opts = (locale: string, keys: string[]) => keys.map(key => ({ key, text: i18n(key, locale) }))

export const getOptions = (locale: string) => [
  { key: 'candle.priceMark.last.show', text: i18n('last_price_show', locale), component: 'switch' },
  { key: 'candle.priceMark.high.show', text: i18n('high_price_show', locale), component: 'switch' },
  { key: 'candle.priceMark.low.show', text: i18n('low_price_show', locale), component: 'switch' },
  { key: 'indicator.lastValueMark.show', text: i18n('indicator_last_value_show', locale), component: 'switch' },
  { key: 'smoothness', text: i18n('smoothness', locale), component: 'select', dataSource: opts(locale, ['off', 'low', 'medium', 'high']) },
  { key: 'yAxis.type', text: i18n('price_axis_type', locale), component: 'select', dataSource: opts(locale, ['normal', 'percentage', 'log']) },
  { key: 'yAxis.reverse', text: i18n('reverse_coordinate', locale), component: 'switch' },
  { key: 'grid.show', text: i18n('grid_show', locale), component: 'switch' }
]
