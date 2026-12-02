import i18n from '../../i18n'
import type { SelectDataSourceItem } from '../../component'

const TIMEZONES: Array<[string, string]> = [
  ['Etc/UTC', 'utc'], ['Pacific/Honolulu', 'honolulu'], ['America/Juneau', 'juneau'], ['America/Los_Angeles', 'los_angeles'],
  ['America/Chicago', 'chicago'], ['America/Toronto', 'toronto'], ['America/Sao_Paulo', 'sao_paulo'], ['Europe/London', 'london'],
  ['Europe/Berlin', 'berlin'], ['Asia/Bahrain', 'bahrain'], ['Asia/Dubai', 'dubai'], ['Asia/Ashkhabad', 'ashkhabad'],
  ['Asia/Almaty', 'almaty'], ['Asia/Bangkok', 'bangkok'], ['Asia/Shanghai', 'shanghai'], ['Asia/Tokyo', 'tokyo'],
  ['Australia/Sydney', 'sydney'], ['Pacific/Norfolk', 'norfolk']
]
const TZ_MAP = new Map(TIMEZONES)

export const translateTimezone = (timezone: string, locale: string): string => {
  const key = TZ_MAP.get(timezone)
  return key ? i18n(key, locale) : timezone
}

export const createTimezoneSelectOptions = (locale: string): SelectDataSourceItem[] =>
  TIMEZONES.map(([key, label]) => ({ key, text: i18n(label, locale) }))
