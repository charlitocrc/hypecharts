import { describe, expect, it } from 'vitest'
import { resolveDrawingGroupTools, resolveIndicatorCatalog } from './catalog'
import type { IndicatorMenuItem } from './widget/indicator-modal/data'

const SAMPLE_INDICATORS: IndicatorMenuItem[] = [
  { name: 'MA', category: 'moving_average', placements: ['main'] },
  { name: 'EMA', category: 'moving_average', placements: ['main'] },
  { name: 'RSI', category: 'momentum', placements: ['sub'] },
  { name: 'MACD', category: 'momentum', placements: ['sub'] }
]

describe('catalog curation', () => {
  it('filters indicators by include/exclude and appends custom entries with titles', () => {
    const res = resolveIndicatorCatalog(SAMPLE_INDICATORS, {
      include: ['MA', 'RSI', 'MACD'],
      exclude: ['MACD'],
      custom: [
        { name: 'MY_ALPHA', title: 'My Alpha Signal', category: 'trend', placements: ['main', 'sub'], keywords: ['alpha', 'signal'] }
      ]
    })

    expect(res.items.map(i => i.name)).toEqual(['MA', 'RSI', 'MY_ALPHA'])
    expect(res.customTitles.get('MY_ALPHA')).toBe('My Alpha Signal')
    expect(res.items[2].keywords).toBe('alpha signal')
  })

  it('filters drawing group tools and appends custom tools to matching group', () => {
    const base = [
      { key: 'segment', text: 'Trend Line' },
      { key: 'rayLine', text: 'Ray' },
      { key: 'horizontalStraightLine', text: 'Horizontal Line' }
    ]
    const out = resolveDrawingGroupTools('singleLine', base, {
      exclude: ['rayLine'],
      custom: [
        { name: 'anchoredBox', title: 'Anchored Box', group: 'singleLine' },
        { name: 'otherGroupTool', title: 'Other', group: 'polygon' }
      ]
    })
    expect(out.map(t => t.key)).toEqual(['segment', 'horizontalStraightLine', 'anchoredBox'])
    expect(out[2].text).toBe('Anchored Box')
  })
})
