import { EmbeddedChart } from './EmbeddedChart'

const STATS = [
  { num: '80', label: 'Indicators', variant: 'stat-plum' },
  { num: '59', label: 'Drawing tools', variant: 'stat-brick' },
  { num: '13', label: 'Chart styles', variant: 'stat-plum' },
  { num: '3', label: 'Live feeds', variant: 'stat-brick' }
] as const

const FEATURES = [
  {
    title: '80 indicators',
    body: 'From MA and Bollinger to Ichimoku, Supertrend and volume profiles — with editable params, per-plot styling and multiple instances of the same study.'
  },
  {
    title: '59 drawing tools',
    body: 'Trend lines to pitchforks, Fibonacci/Gann, wave patterns, position and measurement tools, freehand brushes — with magnets and continuous mode.'
  },
  {
    title: 'Undo / redo',
    body: 'A unified named history across drawings, indicator layout and chart type. Ctrl/⌘Z everywhere.'
  },
  {
    title: '13 chart styles',
    body: 'Candles in four treatments, OHLC bars, area, line, step line, baseline and HLC area — plus Heikin Ashi, Renko and Line Break transformations.'
  },
  {
    title: 'Real-time datafeed API',
    body: 'One small interface — history paging plus WebSocket subscribe — is all an exchange integration needs. Hyperliquid, Binance Spot, and Binance Futures ship in-tree.'
  },
  {
    title: 'Persisted workspaces',
    body: 'Per-symbol drawings, indicator instances, params and pane heights survive reloads, along with zoom state.'
  },
  {
    title: 'i18n & time zones',
    body: 'English and 简体中文, 18 time zones, light/dark themes, full-screen and screenshot export.'
  },
  {
    title: 'Trading overlays',
    body: 'Position entry, PnL, liquidation and open-order lines with click-to-cancel and drag-to-modify.'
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
            <a href="#chart-section">Live demo</a>
            <a href="#features">Features</a>
            <a href="#quickstart">Quickstart</a>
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
              <p className="hero-eyebrow">Open source<br />charting software</p>
              <h1>An open-source charting library for cryptocurrency markets.</h1>
              <p className="hero-sub">
                80 indicators, 59 drawing tools, undo/redo, chart types from Heikin Ashi to
                Renko, and Hyperliquid + Binance datafeeds built in.
              </p>
              <div className="hero-btns">
                <a className="btn btn-khaki" href="/supercharts.html">Open Supercharts</a>
                <a className="btn btn-plum" href="#quickstart">
                  <span className="icon" />
                  Run it locally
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
                <h3 className="stat-label">{s.label}</h3>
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
                <div key={feature.title} className="card cut">
                  <h3>{feature.title}</h3>
                  <p>{feature.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="quickstart" className="section qs">
          <div className="wrap qs-in">
            <div className="qs-copy">
              <h2>Run it locally</h2>
              <p className="section-sub">
                The demo imports the library straight from <code>src/</code>, so every edit you make
                hot-reloads on the page. Run the test suite with <code>npm test</code> and the production
                build with <code>npm run build</code>.
              </p>
              <a className="btn btn-khaki" href="https://github.com/charlitocrc/hypecharts" target="_blank" rel="noreferrer">
                <span className="icon" />
                View source
              </a>
            </div>
            <div className="qs-code cut-diag">
              <pre><code>{`git clone <this-repo> hypecharts
cd hypecharts
npm install
npm run demo        # → http://localhost:5180`}</code></pre>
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
            <a href="#features">Features</a>
            <a href="#quickstart">Quickstart</a>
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
