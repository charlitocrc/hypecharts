import { StrictMode, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { BuiltinExchange } from '../../src'

const EXCHANGES: BuiltinExchange[] = ['binance', 'hyperliquid', 'bybit', 'okx', 'coinbase', 'kraken', 'kucoin', 'dydx', 'lighter']
const PERIODS = ['1m', '5m', '15m', '1h', '4h', '1d']
const THEMES = ['dark', 'black', 'graphite', 'matrix', 'light']
type Tab = 'react' | 'html' | 'iframe' | 'ts'

function WidgetBuilderApp () {
  const [exchange, setExchange] = useState<BuiltinExchange>('binance')
  const [symbol, setSymbol] = useState('BTCUSDT')
  const [period, setPeriod] = useState('1h')
  const [theme, setTheme] = useState('dark')
  const [header, setHeader] = useState(true)
  const [drawingBar, setDrawingBar] = useState(true)
  const [replay, setReplay] = useState(true)
  const [settings, setSettings] = useState(true)
  const [screenshot, setScreenshot] = useState(true)
  const [tab, setTab] = useState<Tab>('react')
  const [copied, setCopied] = useState(false)

  const embedQuery = useMemo(() => {
    const q = new URLSearchParams({ exchange, symbol, period, theme })
    if (!header) q.set('header', '0')
    if (!drawingBar) q.set('drawingBar', '0')
    if (!replay) q.set('replay', '0')
    if (!settings) q.set('settings', '0')
    if (!screenshot) q.set('screenshot', '0')
    return q.toString()
  }, [exchange, symbol, period, theme, header, drawingBar, replay, settings, screenshot])

  const embedUrl = `${window.location.origin}/embed.html?${embedQuery}`

  const snippets = useMemo<Record<Tab, string>>(() => {
    const featEntries = [
      !header && 'header: false',
      !drawingBar && 'drawingBar: false',
      !replay && 'replay: false',
      !settings && 'settings: false',
      !screenshot && 'screenshot: false'
    ].filter(Boolean)
    const featProp = featEntries.length ? `\n  features={{ ${featEntries.join(', ')} }}` : ''
    const featObj = featEntries.length ? `,\n  features: { ${featEntries.join(', ')} }` : ''
    const htmlAttrs = [
      `exchange="${exchange}"`,
      `symbol="${symbol}"`,
      `period="${period}"`,
      `theme="${theme}"`,
      !header && 'header="false"',
      !drawingBar && 'drawing-bar="false"',
      !replay && 'replay="false"',
      !settings && 'settings="false"',
      !screenshot && 'screenshot="false"'
    ].filter(Boolean).join(' ')

    return {
      react: `import { HypeChart } from 'hypecharts/react'\nimport 'hypecharts/styles.css'\n\nexport function PriceChart() {\n  return (\n    <HypeChart\n      exchange="${exchange}"\n      symbol="${symbol}"\n      period="${period}"\n      theme="${theme}"${featProp}\n      style={{ height: 520 }}\n    />\n  )\n}`,
      html: `<link rel="stylesheet" href="https://unpkg.com/hypecharts/dist/klinecharts-pro.css" />\n<script type="module">\n  import { defineHypeChartElement } from 'https://unpkg.com/hypecharts/dist/klinecharts-pro.js'\n  defineHypeChartElement()\n</script>\n\n<hype-chart ${htmlAttrs} style="height: 520px"></hype-chart>`,
      iframe: `<iframe\n  src="${embedUrl}"\n  style="width: 100%; height: 520px; border: 0; border-radius: 8px;"\n  allowfullscreen\n></iframe>`,
      ts: `import { HypeChart } from 'hypecharts'\nimport 'hypecharts/styles.css'\n\nconst chart = new HypeChart({\n  container: 'chart',\n  exchange: '${exchange}',\n  symbol: '${symbol}',\n  period: '${period}',\n  theme: '${theme}'${featObj}\n})`
    }
  }, [exchange, symbol, period, theme, header, drawingBar, replay, settings, screenshot, embedUrl])

  const copyCode = () => {
    void navigator.clipboard.writeText(snippets[tab]).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    })
  }

  return (
    <div style={{ minHeight: '100vh', background: '#111317', color: '#e8ecf1', fontFamily: 'Inter, system-ui, sans-serif', display: 'grid', gridTemplateColumns: '300px 1fr' }}>
      <aside style={{ padding: 20, borderRight: '1px solid #262a33', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 18 }}>Widget Builder</h1>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: '#9aa3b2' }}>Configure an embedded HypeChart and copy the snippet.</p>
        </div>
        <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>Exchange
          <select value={exchange} onChange={e => setExchange(e.target.value as BuiltinExchange)} style={{ height: 34, background: '#1b1f27', color: '#fff', border: '1px solid #2e3440', borderRadius: 6, padding: '0 8px' }}>
            {EXCHANGES.map(x => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>Symbol
          <input value={symbol} onChange={e => setSymbol(e.target.value)} style={{ height: 34, background: '#1b1f27', color: '#fff', border: '1px solid #2e3440', borderRadius: 6, padding: '0 8px' }} />
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>Period
          <select value={period} onChange={e => setPeriod(e.target.value)} style={{ height: 34, background: '#1b1f27', color: '#fff', border: '1px solid #2e3440', borderRadius: 6, padding: '0 8px' }}>
            {PERIODS.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>Theme
          <select value={theme} onChange={e => setTheme(e.target.value)} style={{ height: 34, background: '#1b1f27', color: '#fff', border: '1px solid #2e3440', borderRadius: 6, padding: '0 8px' }}>
            {THEMES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <div style={{ display: 'grid', gap: 8, paddingTop: 6, borderTop: '1px solid #262a33', fontSize: 13 }}>
          <label><input type="checkbox" checked={header} onChange={e => setHeader(e.target.checked)} /> Top Header</label>
          <label><input type="checkbox" checked={drawingBar} onChange={e => setDrawingBar(e.target.checked)} /> Drawing Toolbar</label>
          <label><input type="checkbox" checked={replay} onChange={e => setReplay(e.target.checked)} /> Bar Replay</label>
          <label><input type="checkbox" checked={settings} onChange={e => setSettings(e.target.checked)} /> Settings</label>
          <label><input type="checkbox" checked={screenshot} onChange={e => setScreenshot(e.target.checked)} /> Screenshot</label>
        </div>
      </aside>
      <main style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <iframe key={embedQuery} src={`/embed.html?${embedQuery}`} style={{ width: '100%', height: 480, border: '1px solid #262a33', borderRadius: 10, background: '#131722' }} />
        <section style={{ background: '#171a21', border: '1px solid #262a33', borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderBottom: '1px solid #262a33' }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {(['react', 'html', 'iframe', 'ts'] as Tab[]).map(k => (
                <button key={k} type="button" onClick={() => setTab(k)} style={{
                  padding: '6px 12px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                  background: tab === k ? '#2962ff' : 'transparent', color: tab === k ? '#fff' : '#9aa3b2'
                }}>{k.toUpperCase()}</button>
              ))}
            </div>
            <button type="button" onClick={copyCode} style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #2e3440', background: '#1b1f27', color: '#e8ecf1', cursor: 'pointer', fontSize: 12 }}>
              {copied ? 'Copied!' : 'Copy snippet'}
            </button>
          </div>
          <pre style={{ margin: 0, padding: 14, fontSize: 12.5, lineHeight: 1.5, overflowX: 'auto' }}><code>{snippets[tab]}</code></pre>
        </section>
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><WidgetBuilderApp /></StrictMode>)
