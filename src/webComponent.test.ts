import { describe, expect, it } from 'vitest'
import { defineHypeChartElement, parseElementFeatures } from './webComponent'

describe('HypeChart Web Component helpers', () => {
  it('no-ops safely in Node/SSR when customElements is absent', () => {
    expect(() => defineHypeChartElement()).not.toThrow()
  })

  it('parses kebab-case boolean attributes into ChartFeatures', () => {
    const attrs = new Map<string, string>([
      ['header', 'false'],
      ['drawing-bar', '0'],
      ['replay', 'true'],
      ['context-menu', 'no']
    ])
    const fakeEl = {
      hasAttribute: (k: string) => attrs.has(k),
      getAttribute: (k: string) => attrs.get(k) ?? null
    } as unknown as HTMLElement

    expect(parseElementFeatures(fakeEl)).toEqual({
      header: false,
      drawingBar: false,
      replay: true,
      contextMenu: false
    })
  })
})
