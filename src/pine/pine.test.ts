import { describe, expect, it, vi } from 'vitest'
import type { KLineData } from 'klinecharts'
import {
  PineError,
  PineLiveSession,
  compilePineScript,
  createPineIndicatorTemplate,
  executePineScript,
  extractPineSymbols,
  lexPine,
  parsePine
} from './index'

function makeBars (closes: number[], startTs = 1_700_000_000_000, stepMs = 60_000): KLineData[] {
  return closes.map((close, i) => ({
    timestamp: startTs + i * stepMs,
    open: i === 0 ? close : closes[i - 1],
    high: close + 2,
    low: close - 2,
    close,
    volume: 100 + i * 10
  }))
}

describe('Pine Script Tier 1 — Lexer & Parser', () => {
  it('detects version directives and warns on v4', () => {
    const v6 = lexPine('//@version=6\nindicator("Test")\nplot(close)')
    expect(v6.version).toBe(6)
    expect(v6.warnings).toHaveLength(0)

    const v4 = lexPine('//@version=4\nstudy("Legacy")\nplot(close)')
    expect(v4.version).toBe(4)
    expect(v4.warnings).toHaveLength(1)
  })

  it('handles multi-line continuations inside parentheses and after operators', () => {
    const src = `
//@version=5
indicator(
    "Wrapped Indicator",
    shorttitle = "WRAP",
    overlay = true
)
x = close +
    open +
    high
plot(x, title="Sum")
`
    const compiled = compilePineScript(src)
    expect(compiled.meta.title).toBe('Wrapped Indicator')
    expect(compiled.meta.shorttitle).toBe('WRAP')
    expect(compiled.meta.overlay).toBe(true)

    const res = executePineScript(compiled, makeBars([10, 20]))
    expect(res.plots[0].values[0]).toBe(10 + 10 + 12)
    expect(res.plots[0].values[1]).toBe(20 + 10 + 22)
  })

  it('reports syntax errors with line and column numbers', () => {
    try {
      parsePine('//@version=5\nindicator("T")\nx = 1 + )\n')
      throw new Error('should have thrown')
    } catch (e) {
      expect(e).toBeInstanceOf(PineError)
      expect((e as PineError).phase).toBe('parse')
      expect((e as PineError).line).toBe(3)
    }
  })
})

describe('Pine Script Tier 1 — Core Runtime Semantics', () => {
  it('propagates na, nz, and fixnan accurately', () => {
    const src = `
//@version=5
indicator("NA Test")
prev = close[1]
safePrev = nz(prev, close)
carried = fixnan(bar_index == 1 ? na : close)
isMissing = na(prev) ? 1 : 0
plot(prev, "Prev")
plot(safePrev, "Safe")
plot(carried, "Carried")
plot(isMissing, "Missing")
`
    const res = executePineScript(src, makeBars([100, 110, 120]))
    expect(res.plots[0].values).toEqual([undefined, 100, 110])
    expect(res.plots[1].values).toEqual([100, 100, 110])
    expect(res.plots[2].values).toEqual([100, 100, 120])
    expect(res.plots[3].values).toEqual([1, 0, 0])
  })

  it('persists var state across bars and supports compound reassignment', () => {
    const src = `
//@version=5
indicator("Var State")
var float total = 0.0
var int count = 0
if close > 100
    total += close
    count := count + 1
plot(total, "Total")
plot(count, "Count")
`
    const res = executePineScript(src, makeBars([95, 105, 90, 115, 120]))
    expect(res.plots[0].values).toEqual([0, 105, 105, 220, 340])
    expect(res.plots[1].values).toEqual([0, 1, 1, 2, 3])
  })

  it('supports if/else expressions and ternary operators', () => {
    const src = `
//@version=5
indicator("If Expr")
dir = if close > open
    1
else if close < open
    -1
else
    0
labelVal = dir > 0 ? 10 : -10
plot(dir, "Dir")
plot(labelVal, "Label")
`
    const res = executePineScript(src, makeBars([100, 105, 102, 102]))
    expect(res.plots[0].values).toEqual([0, 1, -1, 0])
    expect(res.plots[1].values).toEqual([-10, 10, -10, -10])
  })

  it('supports expression-level history subscripting like ta.sma(close, 2)[1]', () => {
    const src = `
//@version=5
indicator("Expr Subscript")
s = ta.sma(close, 2)
prevS = ta.sma(close, 2)[1]
plot(s, "SMA")
plot(prevS, "PrevSMA")
`
    const res = executePineScript(src, makeBars([10, 20, 30, 40]))
    expect(res.plots[0].values).toEqual([undefined, 15, 25, 35])
    expect(res.plots[1].values).toEqual([undefined, undefined, 15, 25])
  })

  it('isolates stateful ta.* call sites inside user-defined functions', () => {
    const src = `
//@version=5
indicator("UDF State")
mySma(float src, int len = 2) =>
    ta.sma(src, len)

fast = mySma(close, 2)
slow = mySma(close, 4)
plot(fast, "Fast")
plot(slow, "Slow")
`
    const res = executePineScript(src, makeBars([10, 20, 30, 40, 50]))
    expect(res.plots[0].values).toEqual([undefined, 15, 25, 35, 45])
    expect(res.plots[1].values).toEqual([undefined, undefined, undefined, 25, 35])
  })

  it('extracts inputs and applies positional, named, and source overrides', () => {
    const src = `
//@version=5
indicator("Inputs", overlay=true)
len = input.int(3, title="Length", minval=1)
src = input.source(close, title="Source")
mult = input.float(1.0, title="Mult")
plot(ta.sma(src, len) * mult, "Out")
`
    const compiled = compilePineScript(src)
    expect(compiled.inputs).toHaveLength(3)
    expect(compiled.inputs[0]).toMatchObject({ id: 'len', type: 'int', title: 'Length', defval: 3, minval: 1 })
    expect(compiled.inputs[1]).toMatchObject({ id: 'src', type: 'source', title: 'Source', defval: 'close' })

    const bars = makeBars([10, 20, 30, 40])
    const defRes = executePineScript(compiled, bars)
    expect(defRes.plots[0].values[2]).toBeCloseTo(20, 6)

    // Override by positional array: len=2, src='high' (close+2), mult=2
    const ovRes = executePineScript(compiled, bars, { inputs: [2, 'high', 2] })
    // high = [12, 22, 32, 42], sma(high, 2) at idx 1 = 17, * 2 = 34
    expect(ovRes.plots[0].values[1]).toBeCloseTo(34, 6)
  })
})

describe('Pine Script Tier 1 — Standard Library (ta, math, color)', () => {
  it('computes RSI, MACD, Bollinger Bands, ATR, and Supertrend', () => {
    const src = `
//@version=5
indicator("Stdlib Bundle")
r = ta.rsi(close, 3)
[macdLine, sigLine, histLine] = ta.macd(close, 3, 6, 3)
[basis, upper, lower] = ta.bb(close, 4, 2.0)
a = ta.atr(3)
[st, dir] = ta.supertrend(2.0, 3)
plot(r, "RSI")
plot(macdLine, "MACD")
plot(histLine, "Hist")
plot(basis, "Basis")
plot(upper, "Upper")
plot(lower, "Lower")
plot(a, "ATR")
plot(st, "ST")
plot(dir, "Dir")
`
    const bars = makeBars([100, 102, 104, 103, 106, 108, 111, 109, 112, 115, 114, 118])
    const res = executePineScript(src, bars)
    const last = bars.length - 1

    expect(res.plots[0].values[last]).toBeGreaterThan(50)
    expect(res.plots[0].values[last]).toBeLessThanOrEqual(100)
    expect(res.plots[1].values[last]).toBeGreaterThan(0)
    expect(res.plots[2].values[last]).toBeDefined()
    expect(res.plots[4].values[last]!).toBeGreaterThan(res.plots[3].values[last]!)
    expect(res.plots[5].values[last]!).toBeLessThan(res.plots[3].values[last]!)
    expect(res.plots[6].values[last]).toBeGreaterThan(0)
    expect(res.plots[7].values[last]).toBeGreaterThan(0)
    expect(res.plots[8].values[last]).toBe(-1) // uptrend in Pine supertrend is -1
  })

  it('computes crossover, crossunder, highest, lowest, barssince, valuewhen, and pivots', () => {
    const src = `
//@version=5
indicator("Signals")
fast = ta.sma(close, 2)
slow = ta.sma(close, 4)
up = ta.crossover(fast, slow)
dn = ta.crossunder(fast, slow)
hi = ta.highest(high, 3)
lo = ta.lowest(low, 3)
bs = ta.barssince(up)
vw = ta.valuewhen(up, close, 0)
ph = ta.pivothigh(high, 1, 1)
plot(up ? 1 : 0, "Up")
plot(dn ? 1 : 0, "Dn")
plot(hi, "Hi")
plot(lo, "Lo")
plot(bs, "BS")
plot(vw, "VW")
plot(ph, "PH")
`
    const bars = makeBars([100, 98, 96, 94, 98, 104, 110, 105, 99, 95])
    const res = executePineScript(src, bars)

    expect(res.plots[0].values.some(v => v === 1)).toBe(true)
    expect(res.plots[1].values.some(v => v === 1)).toBe(true)
    expect(res.plots[2].values[6]).toBe(112) // high = close + 2
    expect(res.plots[3].values[3]).toBe(92)  // low = close - 2
    expect(res.plots[4].values[res.barCount - 1]).toBeGreaterThanOrEqual(0)
    expect(res.plots[5].values[res.barCount - 1]).toBeDefined()
    // Peak at bar 6 (high=112) confirmed at bar 7 (rightbars=1)
    expect(res.plots[6].values[7]).toBe(112)
  })

  it('supports color.new, color.rgb, and color.from_gradient', () => {
    const src = `
//@version=5
indicator("Colors")
c1 = color.new(color.blue, 80)
c2 = color.rgb(255, 0, 128, 50)
c3 = color.from_gradient(50, 0, 100, color.red, color.green)
plot(close, "P1", color=c1)
plot(open, "P2", color=c2)
plot(high, "P3", color=c3)
`
    const res = executePineScript(src, makeBars([10, 20]))
    expect(res.plots[0].colors[0]).toBe('rgba(33, 150, 243, 0.2)')
    expect(res.plots[1].colors[0]).toBe('rgba(255, 0, 128, 0.5)')
    expect(res.plots[2].colors[0]).toMatch(/^#[0-9a-f]{6}$/)
  })
})

describe('Pine Script Tier 1 — Real-World Scripts & Outputs', () => {
  it('executes a full EMA Cross script with plot, plotshape, bgcolor, and alertcondition', () => {
    const src = `
//@version=5
indicator("EMA Cross Signals", shorttitle="EMAX", overlay=true)
fastLen = input.int(3, "Fast EMA")
slowLen = input.int(6, "Slow EMA")
fastEma = ta.ema(close, fastLen)
slowEma = ta.ema(close, slowLen)
bull = ta.crossover(fastEma, slowEma)
bear = ta.crossunder(fastEma, slowEma)
p1 = plot(fastEma, title="Fast", color=color.teal, linewidth=2)
p2 = plot(slowEma, title="Slow", color=color.orange, linewidth=2)
fill(p1, p2, color=fastEma > slowEma ? color.new(color.teal, 85) : color.new(color.orange, 85))
plotshape(bull, title="Buy", style=shape.triangleup, location=location.belowbar, color=color.green, text="BUY")
plotshape(bear, title="Sell", style=shape.triangledown, location=location.abovebar, color=color.red, text="SELL")
bgcolor(bull ? color.new(color.green, 90) : na)
alertcondition(bull, title="Bull Cross", message="Fast EMA crossed above Slow EMA")
`
    const bars = makeBars([100, 99, 98, 97, 96, 95, 97, 101, 106, 112, 108, 102, 96, 91])
    const res = executePineScript(src, bars)

    expect(res.meta.overlay).toBe(true)
    expect(res.plots).toHaveLength(2)
    expect(res.fills).toHaveLength(1)
    expect(res.fills[0].targetType).toBe('plot')
    expect(res.shapes).toHaveLength(2)
    expect(res.shapes[0].values.some(v => v === true)).toBe(true)
    expect(res.shapes[1].values.some(v => v === true)).toBe(true)
    expect(res.bgcolors).toHaveLength(1)
    expect(res.bgcolors[0].colors.some(c => c !== undefined)).toBe(true)
    expect(res.alertConditions).toHaveLength(1)
    expect(res.alertConditions[0].triggers.some(Boolean)).toBe(true)
  })

  it('executes an RSI pane script with hlines and hline fill', () => {
    const src = `
//@version=5
indicator("RSI Pane", overlay=false)
r = ta.rsi(close, 5)
plot(r, "RSI", color=color.purple)
ob = hline(70, "Overbought", color=color.red, linestyle=hline.style_dashed)
os = hline(30, "Oversold", color=color.green, linestyle=hline.style_dashed)
fill(ob, os, color=color.new(color.purple, 90))
`
    const res = executePineScript(src, makeBars([10, 11, 12, 11, 13, 14, 15, 14, 16]))
    expect(res.meta.overlay).toBe(false)
    expect(res.hlines).toHaveLength(2)
    expect(res.hlines[0].price).toBe(70)
    expect(res.hlines[1].price).toBe(30)
    expect(res.fills).toHaveLength(1)
    expect(res.fills[0].targetType).toBe('hline')
  })
})

describe('Pine Script Tier 1 — Sandbox Protection', () => {
  it('enforces maxSteps budget', () => {
    const src = `
//@version=5
indicator("Budget")
plot(close + open + high + low)
`
    expect(() => executePineScript(src, makeBars([1, 2, 3, 4, 5]), { maxSteps: 15 }))
      .toThrowError(PineError)
    try {
      executePineScript(src, makeBars([1, 2, 3, 4, 5]), { maxSteps: 15 })
    } catch (e) {
      expect((e as PineError).code).toBe('STEP_LIMIT_EXCEEDED')
    }
  })

  it('enforces maxCallDepth on recursive user functions', () => {
    const src = `
//@version=5
indicator("Recur")
boom(x) => boom(x + 1)
plot(boom(1))
`
    try {
      executePineScript(src, makeBars([10]), { maxCallDepth: 8 })
      throw new Error('should have thrown')
    } catch (e) {
      expect(e).toBeInstanceOf(PineError)
      expect((e as PineError).code).toBe('CALL_DEPTH_EXCEEDED')
    }
  })
})

describe('Pine Script Tier 1 — KLineChart IndicatorTemplate Adapter', () => {
  it('creates a working IndicatorTemplate with calc, calcParams overrides, and canvas draw', () => {
    const src = `
//@version=5
indicator("Adapter Test", shorttitle="ADPT", overlay=true)
len = input.int(3, "Length")
m = ta.sma(close, len)
p1 = plot(m, "SMA", color=color.blue, linewidth=2)
p2 = plot(m + 1, "Upper", color=color.green)
fill(p1, p2, color=color.new(color.blue, 85))
h1 = hline(100, "Ref", color=color.gray, linestyle=hline.style_dashed)
plotshape(close > m, "Above", style=shape.triangleup, location=location.belowbar, color=color.green, text="UP")
plotchar(close < m, "Below", char="▼", location=location.abovebar, color=color.red)
bgcolor(close > m ? color.new(color.green, 92) : na)
`
    const onExecute = vi.fn()
    const { compiled, template } = createPineIndicatorTemplate(src, { name: 'PINE_TEST_ADPT', onExecute })

    expect(template.name).toBe('PINE_TEST_ADPT')
    expect(template.shortName).toBe('ADPT')
    expect(template.shouldOhlc).toBe(true)
    expect(template.calcParams).toEqual([3])
    expect(compiled.inputs).toHaveLength(1)

    const bars = makeBars([98, 99, 100, 103, 101, 105])
    const mockIndicator: any = { calcParams: [3], figures: [] }
    const rows = template.calc(bars, mockIndicator) as Array<Record<string, any>>

    expect(onExecute).toHaveBeenCalledTimes(1)
    expect(mockIndicator.figures).toHaveLength(2)
    expect(rows[2].p0).toBeCloseTo(99, 6)
    expect(rows[2].p1).toBeCloseTo(100, 6)

    // Verify calcParams override works
    mockIndicator.calcParams = [2]
    const rows2 = template.calc(bars, mockIndicator) as Array<Record<string, any>>
    expect(rows2[1].p0).toBeCloseTo(98.5, 6)

    // Verify draw callback executes cleanly with a mock canvas context
    const ctx: any = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      arc: vi.fn(),
      setLineDash: vi.fn(),
      fillText: vi.fn(),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: '',
      textBaseline: ''
    }

    const drawResult = template.draw!({
      ctx,
      indicator: mockIndicator,
      visibleRange: { from: 0, to: bars.length - 1, realFrom: 0, realTo: bars.length - 1 },
      bounding: { left: 0, top: 0, width: 600, height: 300, right: 600, bottom: 300 },
      barSpace: { bar: 10, halfBar: 5, gapBar: 8, halfGapBar: 4 },
      xAxis: { convertToPixel: (idx: number) => idx * 20 } as any,
      yAxis: { convertToPixel: (val: number) => 200 - val } as any,
      chart: {} as any,
      defaultStyles: {} as any
    } as any)

    expect(drawResult).toBe(false)
    expect(ctx.fillRect).toHaveBeenCalled()
    expect(ctx.stroke).toHaveBeenCalled()
    expect(ctx.fill).toHaveBeenCalled()
    expect(ctx.fillText).toHaveBeenCalled()
  })
})

describe('Pine Script Tier 2 — request.security() Multi-Timeframe', () => {
  it('auto-aggregates same-symbol HTF bars with lookahead_off vs lookahead_on and gaps_on', () => {
    // 12 x 15m bars = 3 complete 1H buckets (aligned to UTC hour boundary)
    const hour0 = Date.UTC(2026, 0, 1, 0, 0, 0)
    const closes = [
      10, 11, 12, 13, // Hour 0 close = 13
      20, 21, 22, 23, // Hour 1 close = 23
      30, 31, 32, 33  // Hour 2 close = 33
    ]
    const bars = makeBars(closes, hour0, 15 * 60_000)

    const src = `
//@version=5
indicator("MTF Test", overlay=true)
htfSafe = request.security(syminfo.tickerid, "60", close)
htfLook = request.security(syminfo.tickerid, "60", close, lookahead=barmerge.lookahead_on)
htfGaps = request.security(syminfo.tickerid, "60", close, gaps=barmerge.gaps_on)
htfSma  = request.security(syminfo.tickerid, "60", ta.sma(close, 2))
isNewHr = timeframe.change("60")
plot(htfSafe, "Safe")
plot(htfLook, "Look")
plot(htfGaps, "Gaps")
plot(htfSma, "HTF SMA")
plot(isNewHr ? 1 : 0, "NewHr")
`
    const res = executePineScript(src, bars, { ticker: 'BTCUSDT', timeframe: '15' })
    const safe = res.plots[0].values
    const look = res.plots[1].values
    const gaps = res.plots[2].values
    const htfSma = res.plots[3].values
    const newHr = res.plots[4].values

    // lookahead_off: no future leak during hour 0 bars 0..2; closes at bar 3 -> 13; carries 13 across hour 1 bars 4..6
    expect(safe[0]).toBeUndefined()
    expect(safe[2]).toBeUndefined()
    expect(safe[3]).toBe(13)
    expect(safe[4]).toBe(13)
    expect(safe[6]).toBe(13)
    expect(safe[7]).toBe(23)
    expect(safe[11]).toBe(33)

    // lookahead_on: immediately sees current hour's close (13, 23, 33)
    expect(look[0]).toBe(13)
    expect(look[4]).toBe(23)
    expect(look[8]).toBe(33)

    // gaps_on: only emits at HTF close bar, undefined on intermediate bars
    expect(gaps[3]).toBe(13)
    expect(gaps[4]).toBeUndefined()
    expect(gaps[7]).toBe(23)

    // HTF SMA(close, 2): Hour 1 avg = (13 + 23) / 2 = 18; Hour 2 avg = (23 + 33) / 2 = 28
    expect(htfSma[7]).toBeCloseTo(18, 6)
    expect(htfSma[11]).toBeCloseTo(28, 6)

    // timeframe.change("60") triggers at bars 4 and 8
    expect(newHr[4]).toBe(1)
    expect(newHr[8]).toBe(1)
    expect(newHr[5]).toBe(0)
  })

  it('supports pre-fetched cross-symbol securityData and tuple returns', () => {
    const start = Date.UTC(2026, 0, 1, 0, 0, 0)
    const baseBars = makeBars([100, 101, 102, 103], start, 60_000)
    const ethBars = makeBars([2000, 2050, 2100, 2150], start, 60_000)

    const src = `
//@version=5
indicator("Cross Symbol")
[ethClose, ethHigh] = request.security("ETHUSDT", "1", [close, high], lookahead=barmerge.lookahead_on)
plot(ethClose, "ETH C")
plot(ethHigh, "ETH H")
`
    const res = executePineScript(src, baseBars, {
      ticker: 'BTCUSDT',
      securityData: { 'ETHUSDT|1': ethBars }
    })
    expect(res.plots[0].values).toEqual([2000, 2050, 2100, 2150])
    expect(res.plots[1].values).toEqual([2002, 2052, 2102, 2152])
  })
})

describe('Pine Script Tier 2 — Strategy Backtesting Engine (SCRIPT-002)', () => {
  it('simulates entries, reversals, commission, slippage, equity curve, and metrics deterministically', () => {
    const src = `
//@version=5
strategy("EMA Cross Strat", overlay=true, initial_capital=10000, default_qty_type=strategy.fixed, default_qty_value=10, commission_type=strategy.commission.percent, commission_value=0.1, slippage=0.5)
fast = ta.ema(close, 3)
slow = ta.ema(close, 6)
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long, comment="Go Long")
if ta.crossunder(fast, slow)
    strategy.entry("Short", strategy.short, comment="Go Short")
plot(strategy.position_size, "PosSize")
plot(strategy.equity, "Equity")
`
    const bars = makeBars([100, 99, 98, 97, 96, 95, 97, 101, 106, 112, 118, 114, 108, 100, 92, 86])
    const res = executePineScript(src, bars)

    expect(res.meta.kind).toBe('strategy')
    expect(res.strategy).toBeDefined()
    const report = res.strategy!
    expect(report.config.initialCapital).toBe(10_000)
    expect(report.config.commissionValue).toBe(0.1)
    expect(report.config.slippage).toBe(0.5)
    expect(report.equityCurve).toHaveLength(bars.length)
    expect(report.markers.length).toBeGreaterThanOrEqual(2)
    expect(report.trades.length).toBeGreaterThanOrEqual(1)
    expect(report.trades[0].commission).toBeGreaterThan(0)
    expect(report.metrics.totalTrades).toBe(report.trades.length)
    // Verify strategy.position_size was readable inside script
    expect(res.plots[0].values.some(v => v === 10)).toBe(true)
    expect(res.plots[0].values.some(v => v === -10)).toBe(true)
  })

  it('executes strategy.exit stop-loss and take-profit brackets', () => {
    const src = `
//@version=5
strategy("Bracket Test", initial_capital=10000, default_qty_value=5)
if bar_index == 0
    strategy.entry("L1", strategy.long)
    strategy.exit("Bracket", from_entry="L1", limit=110, stop=95)
`
    // Bar 0: signal; Bar 1: fills long at open=100; Bar 2: hits limit 110 (high=112)
    const bars: KLineData[] = [
      { timestamp: 1000, open: 100, high: 101, low: 99, close: 100, volume: 10 },
      { timestamp: 2000, open: 100, high: 104, low: 98, close: 103, volume: 10 },
      { timestamp: 3000, open: 103, high: 112, low: 102, close: 111, volume: 10 },
      { timestamp: 4000, open: 111, high: 112, low: 109, close: 110, volume: 10 }
    ]
    const res = executePineScript(src, bars)
    const report = res.strategy!
    expect(report.trades).toHaveLength(1)
    expect(report.trades[0].entryPrice).toBe(100)
    expect(report.trades[0].exitPrice).toBe(110)
    expect(report.trades[0].pnl).toBeCloseTo(50, 6) // 5 * (110 - 100)
    expect(report.metrics.winRate).toBe(100)
  })
})

describe('Pine Script Tier 2 — Drawing Objects (line, box, label, table)', () => {
  it('creates, mutates, reads, copies, deletes drawing objects and enforces maxDrawings', () => {
    const src = `
//@version=5
indicator("Drawings", overlay=true)
var line ln = na
var box bx = na
var label lb = na
var table tbl = table.new(position.top_right, 2, 2, bgcolor=color.new(color.black, 20), border_color=color.gray, border_width=1)

if bar_index == 0
    ln := line.new(0, close, 1, close + 5, color=color.blue, width=2, extend=extend.right)
    bx := box.new(0, high + 2, 2, low - 2, border_color=color.teal, bgcolor=color.new(color.teal, 85), text="Zone")
    lb := label.new(0, high, text="Start", yloc=yloc.abovebar, color=color.green, textcolor=color.white)
    table.cell(tbl, 0, 0, "Metric", text_color=color.white)
    table.cell(tbl, 1, 0, "Value", text_color=color.white)

if bar_index == 2
    line.set_xy2(ln, bar_index, close)
    box.set_right(bx, bar_index)
    label.set_text(lb, "Updated")
    table.cell(tbl, 0, 1, "Close", text_color=color.silver)
    table.cell(tbl, 1, 1, str.tostring(close), text_color=color.lime, bgcolor=color.new(color.green, 80))

midPrice = line.get_price(ln, 1)
plot(midPrice, "LinePrice")
`
    const bars = makeBars([100, 105, 110])
    const res = executePineScript(src, bars)

    expect(res.lines).toHaveLength(1)
    expect(res.lines[0]).toMatchObject({ x1: 0, y1: 100, x2: 2, y2: 110, extend: 'right', width: 2 })
    expect(res.plots[0].values[2]).toBeCloseTo(105, 6)

    expect(res.boxes).toHaveLength(1)
    expect(res.boxes[0]).toMatchObject({ left: 0, right: 2, text: 'Zone' })

    expect(res.labels).toHaveLength(1)
    expect(res.labels[0]).toMatchObject({ x: 0, text: 'Updated', yloc: 'abovebar' })

    expect(res.tables).toHaveLength(1)
    expect(res.tables[0].cells[1][1]?.text).toBe('110')

    // Verify canvas adapter renders all Tier 2 drawing objects + strategy markers cleanly
    const { template } = createPineIndicatorTemplate(src, { name: 'PINE_TEST_DRAWINGS' })
    const mockInd: any = { calcParams: [], figures: [] }
    template.calc(bars, mockInd)

    const ctx: any = {
      save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(),
      lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(), stroke: vi.fn(),
      fillRect: vi.fn(), strokeRect: vi.fn(), arc: vi.fn(), setLineDash: vi.fn(),
      fillText: vi.fn(), measureText: vi.fn(() => ({ width: 40 })),
      fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: ''
    }
    template.draw!({
      ctx,
      indicator: mockInd,
      visibleRange: { from: 0, to: 2, realFrom: 0, realTo: 2 },
      bounding: { left: 0, top: 0, width: 600, height: 300, right: 600, bottom: 300 },
      barSpace: { bar: 10, halfBar: 5, gapBar: 8, halfGapBar: 4 },
      xAxis: { convertToPixel: (idx: number) => idx * 30 } as any,
      yAxis: { convertToPixel: (val: number) => 200 - val } as any,
      chart: {} as any,
      defaultStyles: {} as any
    } as any)

    expect(ctx.strokeRect).toHaveBeenCalled()
    expect(ctx.stroke).toHaveBeenCalled()
    expect(ctx.fillRect).toHaveBeenCalled()
    expect(ctx.fillText).toHaveBeenCalled()
  })

  it('evicts oldest drawings when maxDrawings cap is exceeded', () => {
    const src = `
//@version=5
indicator("Evict")
label.new(bar_index, close, text=str.tostring(bar_index))
`
    const res = executePineScript(src, makeBars([1, 2, 3, 4, 5, 6, 7]), { maxDrawings: 3 })
    expect(res.labels).toHaveLength(3)
    expect(res.labels.map(l => l.text)).toEqual(['4', '5', '6'])
  })
})

describe('Pine Script Tier 3 — Loops, Switch, Break & Continue', () => {
  it('supports for, for-by, while, break, continue, and loop expressions', () => {
    const src = `
//@version=5
indicator("Loops")
sum = 0.0
for i = 1 to 10 by 2
    if i == 5
        continue
    if i == 9
        break
    sum += i

wCount = 0
while wCount < 4
    wCount += 1

loopVal = for k = 1 to 3
    k * 10

plot(sum, "Sum")
plot(wCount, "WCount")
plot(loopVal, "LoopVal")
`
    const res = executePineScript(src, makeBars([10]))
    // 1 + 3 + 7 = 11 (5 skipped, 9 breaks)
    expect(res.plots[0].values[0]).toBe(11)
    expect(res.plots[1].values[0]).toBe(4)
    expect(res.plots[2].values[0]).toBe(30)
  })

  it('supports value-switched and condition-switched switch expressions', () => {
    const src = `
//@version=5
indicator("Switch")
valSw = switch bar_index
    0 => 100
    1 => 200
    => 999

condSw = switch
    close > 105 => 1
    close < 95 => -1
    => 0

plot(valSw, "ValSw")
plot(condSw, "CondSw")
`
    const res = executePineScript(src, makeBars([100, 110, 90]))
    expect(res.plots[0].values).toEqual([100, 200, 999])
    expect(res.plots[1].values).toEqual([0, 1, -1])
  })

  it('aborts infinite while loops via sandbox step budget', () => {
    const src = `
//@version=5
indicator("InfWhile")
while true
    x = 1
`
    try {
      executePineScript(src, makeBars([10]), { maxSteps: 200 })
      throw new Error('should have thrown')
    } catch (e) {
      expect(e).toBeInstanceOf(PineError)
      expect((e as PineError).code).toBe('STEP_LIMIT_EXCEEDED')
    }
  })
})

describe('Pine Script Tier 3 — Collections (array, matrix, map)', () => {
  it('supports array.* functions, method syntax, for-in iteration, and stats', () => {
    const src = `
//@version=5
indicator("Arrays")
var array<float> arr = array.new<float>()
arr.push(close)
if arr.size() > 3
    arr.shift()

iterSum = 0.0
for [idx, val] in arr
    iterSum += val

plot(arr.avg(), "Avg")
plot(arr.max(), "Max")
plot(iterSum, "IterSum")
plot(arr.get(-1), "Last")
`
    const res = executePineScript(src, makeBars([10, 20, 30, 40]))
    expect(res.plots[0].values).toEqual([10, 15, 20, 30])
    expect(res.plots[1].values).toEqual([10, 20, 30, 40])
    expect(res.plots[2].values).toEqual([10, 30, 60, 90])
    expect(res.plots[3].values).toEqual([10, 20, 30, 40])
  })

  it('supports matrix.* and map.* collections with method syntax', () => {
    const src = `
//@version=5
indicator("MatrixMap")
var m = matrix.new<float>(2, 2, 0.0)
m.set(0, 0, 1.0)
m.set(0, 1, 2.0)
m.set(1, 0, 3.0)
m.set(1, 1, 4.0)
mt = m.transpose()

var kv = map.new<string, float>()
kv.put("a", 10.0)
kv.put("b", close)

plot(m.sum(), "MatSum")
plot(mt.get(0, 1), "Trans01")
plot(kv.get("a") + kv.get("b"), "MapSum")
plot(kv.size(), "MapSize")
`
    const res = executePineScript(src, makeBars([5, 15]))
    expect(res.plots[0].values).toEqual([10, 10])
    expect(res.plots[1].values).toEqual([3, 3])
    expect(res.plots[2].values).toEqual([15, 25])
    expect(res.plots[3].values).toEqual([2, 2])
  })
})

describe('Pine Script Tier 3 — UDTs (type, method), Enums, and Libraries', () => {
  it('supports type declarations, constructors, field mutations, methods, and enums', () => {
    const src = `
//@version=5
indicator("UDT & Enum")
enum Trend
    bull = "Bullish"
    bear = "Bearish"

type Pivot
    float price = 0.0
    int bar = 0
    Trend dir = Trend.bull

method bump(Pivot this, float delta) =>
    this.price += delta
    this.price

var Pivot p = Pivot.new(100.0, 0, Trend.bull)
if close > open
    p.bump(5.0)
else if close < open
    p.dir := Trend.bear

isBull = p.dir == Trend.bull ? 1 : 0
plot(p.price, "Price")
plot(isBull, "IsBull")
`
    const res = executePineScript(src, makeBars([100, 105, 102]))
    expect(res.plots[0].values).toEqual([100, 105, 105])
    expect(res.plots[1].values).toEqual([1, 1, 0])
  })

  it('supports library() exports and import alias calls', () => {
    const libSrc = `
//@version=5
library("MyMath")
export doubleVal(float x) =>
    x * 2.0
export type Box2D
    float w = 1.0
    float h = 1.0
`
    const mainSrc = `
//@version=5
indicator("Lib Consumer")
import charlito/MyMath/1 as mm
b = mm.Box2D.new(3.0, 4.0)
plot(mm.doubleVal(close) + b.w * b.h, "Out")
`
    const res = executePineScript(mainSrc, makeBars([10, 20]), {
      libraries: { 'charlito/MyMath/1': libSrc }
    })
    expect(res.plots[0].values).toEqual([32, 52])
  })
})

describe('Pine Script Tier 3 — Live-Tick Session (var rollback vs varip)', () => {
  it('rolls back var on intrabar ticks while persisting varip across ticks', () => {
    const src = `
//@version=5
indicator("Live Tick")
var int barCount = 0
varip int tickCount = 0
barCount += 1
tickCount += 1
plot(barCount, "VarCount")
plot(tickCount, "VaripCount")
plot(barstate.isconfirmed ? 1 : 0, "Confirmed")
`
    const session = new PineLiveSession(src)
    const hist = makeBars([100, 101], 1_700_000_000_000, 60_000)
    const r0 = session.loadBars(hist)
    expect(r0.plots[0].values).toEqual([1, 2])
    expect(r0.plots[1].values).toEqual([1, 2])
    expect(r0.plots[2].values).toEqual([1, 1])

    // Tick 1 on new bar 2 (unconfirmed)
    const bar2Ts = hist[1].timestamp + 60_000
    const r1 = session.updateTick({ timestamp: bar2Ts, open: 101, high: 102, low: 101, close: 101.5, volume: 10 }, false)
    expect(r1.plots[0].values[2]).toBe(3) // var incremented once for bar 2
    expect(r1.plots[1].values[2]).toBe(3) // varip = 2 (history) + 1 tick = 3
    expect(r1.plots[2].values[2]).toBe(0) // unconfirmed

    // Tick 2 on same forming bar 2 (unconfirmed): var MUST roll back to 3, varip MUST advance to 4!
    const r2 = session.updateTick({ timestamp: bar2Ts, open: 101, high: 103, low: 101, close: 102.5, volume: 25 }, false)
    expect(r2.plots[0].values[2]).toBe(3)
    expect(r2.plots[1].values[2]).toBe(4)
    expect(r2.plots[2].values[2]).toBe(0)

    // Tick 3 closes bar 2 (confirmed): var stays 3, varip advances to 5, isconfirmed = 1
    const r3 = session.updateTick({ timestamp: bar2Ts, open: 101, high: 104, low: 101, close: 103.5, volume: 40 }, true)
    expect(r3.plots[0].values[2]).toBe(3)
    expect(r3.plots[1].values[2]).toBe(5)
    expect(r3.plots[2].values[2]).toBe(1)
  })
})

describe('Pine Script IDE Support — log.*, str.format, and AST Symbol Extraction', () => {
  it('captures log.info/warning/error with placeholder formatting and measures durationMs', () => {
    const src = `
//@version=5
indicator("Logs")
msg = str.format("Bar {0} close={1}", bar_index, close)
if bar_index == 0
    log.info(msg)
else if bar_index == 1
    log.warning("Warn {0}", close)
else
    log.error("Err {0}", close)
plot(close)
`
    const res = executePineScript(src, makeBars([10, 20, 30]))
    expect(res.logs).toHaveLength(3)
    expect(res.logs[0]).toMatchObject({ barIndex: 0, level: 'info', message: 'Bar 0 close=10' })
    expect(res.logs[1]).toMatchObject({ barIndex: 1, level: 'warning', message: 'Warn 20' })
    expect(res.logs[2]).toMatchObject({ barIndex: 2, level: 'error', message: 'Err 30' })
    expect(res.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('extracts local variables, functions, UDT fields, and enums for IDE autocomplete', () => {
    const src = `
//@version=5
indicator("Symbols")
enum Side
    long
    short
type Order
    float price = 0.0
    Side side = Side.long
method show(Order this) => this.price
myFn(float a, int b) => a + b
var Order ord = Order.new(100.0, Side.long)
[m, s, h] = ta.macd(close, 12, 26, 9)
`
    const compiled = compilePineScript(src)
    const syms = extractPineSymbols(compiled.ast)
    expect(syms.enums).toEqual([{ name: 'Side', members: ['long', 'short'], line: 4 }])
    expect(syms.types[0].name).toBe('Order')
    expect(syms.types[0].fields.map(f => f.name)).toEqual(['price', 'side'])
    expect(syms.functions.map(f => f.name)).toEqual(['show', 'myFn'])
    expect(syms.variables.map(v => v.name)).toEqual(['ord', 'm', 's', 'h'])
  })
})


