import { EmbeddedChart } from './EmbeddedChart'

const STATS = [
  { num: '188', label: 'Indicators', variant: 'stat-plum' },
  { num: '97', label: 'Drawing tools', variant: 'stat-brick' },
  { num: '13', label: 'Chart styles', variant: 'stat-plum' },
  { num: '9', label: 'Live exchanges', variant: 'stat-brick' }
] as const

const FEATURES = [
  {
    title: '188 indicators & patterns',
    body: 'MA, Bollinger, Ichimoku, Supertrend, volume profiles, 44 candlestick patterns and 18 auto chart patterns — with editable params, per-plot styling and multi-instance support.'
  },
  {
    title: '97 drawing tools',
    body: 'Trend lines, pitchforks, Fibonacci & Gann, Elliott waves, cycles, projection & volume profiles, brushes and annotations — with magnets, presets and multi-chart sync.'
  },
  {
    title: '9 live exchange datafeeds',
    body: 'Hyperliquid, Binance, Bybit, OKX, Coinbase, Kraken, KuCoin, dYdX v4 and Lighter ship in-tree — plus TradingView JS API and UDF migration adapters.'
  },
  {
    title: 'React, Web Component & Embed',
    body: 'Drop in an SSR-safe <HypeChart /> from hypecharts/react, a zero-bundler <hype-chart> Custom Element, or an /embed.html iframe with granular UI feature flags.'
  },
  {
    title: 'Trading overlays & marks',
    body: 'Host-owned position, PnL, liquidation, open-order lines (drag-to-modify & cancel) and candle execution marks — isolated from drawing persistence and undo/redo.'
  },
  {
    title: 'Bar Replay & Theme API',
    body: 'Step through historical bars at variable speeds, switch between 5 built-in themes (Dark, Pitch Black, Graphite, Matrix, Light) or register custom themes in code.'
  },
  {
    title: '13 chart styles & undo/redo',
    body: 'Candles, OHLC, area, line, step line, baseline, HLC area, Heikin Ashi, Renko and Line Break — backed by unified named undo/redo (Ctrl/⌘Z).'
  },
  {
    title: 'Pluggable workspaces & storage',
    body: 'Persist per-symbol drawings, indicator templates and layouts to localStorage, memory, disabled (stateless embeds), or your own backend storage adapter.'
  }
] as const

const HERO_CANDLES = [
  { hitX: 40, hitY: 320, hitH: 130, wickX: 60, wickY: 330, wickH: 110, bodyX: 50, bodyY: 350, bodyH: 70, fill: '#bfb48f' },
  { hitX: 104, hitY: 252, hitH: 150, wickX: 124, wickY: 262, wickH: 138, bodyX: 114, bodyY: 290, bodyH: 110, fill: '#904e55' },
  { hitX: 168, hitY: 222, hitH: 132, wickX: 188, wickY: 250, wickH: 100, bodyX: 178, bodyY: 270, bodyH: 80, fill: '#bfb48f' },
  { hitX: 232, hitY: 172, hitH: 162, wickX: 252, wickY: 195, wickH: 135, bodyX: 242, bodyY: 220, bodyH: 110, fill: '#904e55' },
  { hitX: 296, hitY: 102, hitH: 178, wickX: 316, wickY: 125, wickH: 150, bodyX: 306, bodyY: 150, bodyH: 125, fill: '#bfb48f' }
] as const

export function LandingPage () {
  return (
    <>
      <header className="hdr">
        <div className="wrap hdr-in">
          <a href="#top" className="brand" role="img" aria-label="HypeCharts">
            <span className="brand-symbol" />
            <span className="brand-wordmark" />
          </a>
          <nav className="hdr-nav" aria-label="Primary">
            <a href="/supercharts.html">Supercharts</a>
            <a href="/widget-builder.html">Widget Builder</a>
            <a href="#features">Features</a>
            <a href="#quickstart">Quickstart</a>
            <a href="/llms.txt">llms.txt</a>
          </nav>
          <div className="hdr-right">
            <span className="license-pill">Apache-2.0</span>
            <a className="btn btn-khaki hdr-cta" href="/supercharts.html">Launch Supercharts</a>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="hero">
          <div className="wrap hero-in">
            <div className="hero-copy">
              <p className="hero-eyebrow">Open source<br />charting library</p>
              <h1>An open-source TradingView alternative for crypto &amp; financial markets.</h1>
              <p className="hero-sub">
                188 indicators, 97 drawing tools, 9 built-in live exchanges, Bar Replay,
                SSR-safe React &amp; Web Component embeds, and TradingView/UDF migration adapters.
              </p>
              <div className="hero-btns">
                <a className="btn btn-khaki" href="/supercharts.html">Open Supercharts</a>
                <a className="btn btn-plum" href="/widget-builder.html">
                  <span className="icon" />
                  Widget Builder
                </a>
              </div>
            </div>
            <div className="hero-art cut-diag">
              <svg viewBox="0 0 400 480" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Rising line chart with candlesticks">
                <rect width="400" height="480" fill="#564e58" />
                <polyline
                  points="-20,262 70,178 118,222 215,118 250,152 345,52 420,-24"
                  fill="none"
                  stroke="#f2efe9"
                  strokeWidth="24"
                  strokeLinejoin="miter"
                  strokeMiterlimit="10"
                />
                {HERO_CANDLES.map((c, idx) => (
                  <g className="candle" tabIndex={0} key={idx}>
                    <rect x={c.hitX} y={c.hitY} width="44" height={c.hitH} fill="transparent" />
                    <rect className="wick" x={c.wickX} y={c.wickY} width="4" height={c.wickH} fill={c.fill} />
                    <rect className="body" x={c.bodyX} y={c.bodyY} width="24" height={c.bodyH} fill={c.fill} />
                  </g>
                ))}
              </svg>
            </div>
          </div>
        </section>

        <section className="stats" aria-label="Library at a glance">
          <div className="wrap stats-in">
            {STATS.map(s => (
              <article key={s.label} className={`stat ${s.variant} cut-diag`}>
                <p className="stat-num">{s.num}</p>
                <h2 className="stat-label">{s.label}</h2>
              </article>
            ))}
          </div>
        </section>

        <EmbeddedChart />

        <section className="strip-sec" aria-label="Free and open source">
          <div className="wrap">
            <div className="strip cut-diag">
              <p className="strip-a">Free</p>
              <svg className="strip-zig" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <polyline
                  points="72,-2 28,50 52,102"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="12"
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="miter"
                />
              </svg>
              <p className="strip-b">Open source</p>
            </div>
          </div>
        </section>

        <section id="features" className="section">
          <div className="wrap">
            <h2>What ships today</h2>
            <div className="feature-grid">
              {FEATURES.map(feature => (
                <article key={feature.title} className="card cut">
                  <h3>{feature.title}</h3>
                  <p>{feature.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="quickstart" className="section qs">
          <div className="wrap qs-in">
            <div className="qs-copy">
              <h2>Embed in 5 lines</h2>
              <p className="section-sub">
                Install <code>hypecharts</code> with zero runtime dependencies. Use{' '}
                <code>hypecharts/react</code> for SSR-safe React/Next.js apps,{' '}
                <code>&lt;hype-chart&gt;</code> for vanilla HTML, or point your coding agent at{' '}
                <a href="/llms.txt"><code>/llms.txt</code></a> and{' '}
                <a href="/llms-full.txt"><code>/llms-full.txt</code></a> for the full typed API.
              </p>
              <div className="hero-btns">
                <a className="btn btn-khaki" href="https://github.com/charlitocrc/hypecharts" target="_blank" rel="noopener noreferrer">
                  <span className="icon" />
                  View on GitHub
                </a>
                <a className="btn btn-plum" href="/llms-full.txt">
                  Agent API Reference
                </a>
              </div>
            </div>
            <div className="qs-code cut-diag">
              <pre><code>{`npm install hypecharts

import { HypeChart } from 'hypecharts/react'
import 'hypecharts/styles.css'

<HypeChart
  exchange="binance"
  symbol="BTCUSDT"
  period="1h"
  theme="dark"
  style={{ height: 520 }}
/>`}</code></pre>
            </div>
          </div>
        </section>

        <section className="cta-sec">
          <div className="wrap">
            <div className="cta cut">
              <h2>Start charting.</h2>
              <a className="btn btn-dark" href="/supercharts.html">Launch Supercharts</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="ftr">
        <div className="wrap ftr-in">
          <p className="ftr-brand">HypeCharts</p>
          <nav aria-label="Footer">
            <a href="/supercharts.html">Supercharts</a>
            <a href="/widget-builder.html">Widget Builder</a>
            <a href="/embed.html">Embed</a>
            <a href="#features">Features</a>
            <a href="#quickstart">Quickstart</a>
            <a href="/llms.txt">llms.txt</a>
            <a href="/llms-full.txt">llms-full.txt</a>
          </nav>
          <p className="ftr-end">HypeCharts.</p>
        </div>
        <div className="wrap ftr-legal">
          <p>
            HypeCharts — Apache-2.0. Market data in this demo is public and delayed
            where the venue delays it. Nothing here is financial advice.
          </p>
        </div>
      </footer>
    </>
  )
}
