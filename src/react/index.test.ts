import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import HypeChart, { HypeChart as NamedHypeChart } from './index'

const dummyFeed = {
  getHistoryKLineData: async () => [],
  subscribe: () => {},
  unsubscribe: () => {}
}

describe('HypeChart React wrapper', () => {
  it('exports default and named forwardRef component', () => {
    expect(HypeChart).toBe(NamedHypeChart)
    expect(typeof HypeChart).toBe('object')
  })

  it('renders an SSR-safe container div without touching window/DOM', () => {
    const html = renderToStaticMarkup(
      createElement(HypeChart, {
        symbol: 'BTCUSDT',
        period: '1h',
        datafeed: dummyFeed,
        className: 'my-chart',
        style: { height: 500 }
      })
    )
    expect(html).toContain('class="my-chart"')
    expect(html).toContain('width:100%')
    expect(html).toContain('height:500px')
  })
})
