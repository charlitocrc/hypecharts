import { IndicatorSeries, YAxisType, type IndicatorCreateTooltipDataSourceParams, type IndicatorTemplate } from 'klinecharts'
import type { SymbolInfo } from '../types'

export function compareTooltipValues ({ kLineDataList, indicator, visibleRange, crosshair, yAxis }: IndicatorCreateTooltipDataSourceParams): { title: string, value: string }[] | undefined {
  if (yAxis.getType() !== YAxisType.Percentage) return undefined
  const base = kLineDataList[visibleRange.from]?.close
  const val = indicator.result?.[crosshair.dataIndex ?? -1]?.compare as unknown
  if (base === undefined || !Number.isFinite(val as number)) return undefined
  const pct = ((val as number) - base) / base * 100
  return [{ title: 'Compare: ', value: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%` }]
}

const compareIndicator: IndicatorTemplate = {
  name: 'COMPARE', shortName: 'COMPARE', series: IndicatorSeries.Price,
  figures: [{ key: 'compare', title: 'Compare: ', type: 'line' }],
  calc: (dataList, indicator) => {
    const values = (indicator.extendData as { values?: number[] } | null)?.values
    let last = Number.NaN
    return dataList.map((_, i) => {
      const v = values?.[i]
      if (Number.isFinite(v)) last = v as number
      return { compare: Number.isFinite(last) ? last : Number.NaN }
    })
  },
  createTooltipDataSource: params => ({ values: compareTooltipValues(params) })
}

export default compareIndicator

export interface CompareExtendData {
  symbol: Pick<SymbolInfo, 'exchange' | 'market' | 'ticker' | 'shortName' | 'name'>
  values: number[]; mode: 'pinned' | 'raw'
}
