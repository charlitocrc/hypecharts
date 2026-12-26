export interface PinePreset {
  id: string
  name: string
  label: string
  code: string
}

export interface PineCompletionItem {
  label: string
  insertText: string
  kind: 'fn' | 'ns' | 'kw' | 'const' | 'series'
  detail: string
}

export const PINE_PRESETS: PinePreset[] = [
  {
    id: 'ema-cross',
    name: 'EMA Cross.pine',
    label: 'EMA Cross Signals (Tier 1)',
    code: `//@version=5
indicator("EMA Cross Signals", shorttitle="EMAX", overlay=true)
fastLen = input.int(9, "Fast EMA", minval=1)
slowLen = input.int(21, "Slow EMA", minval=1)
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
bull = ta.crossover(fast, slow)
bear = ta.crossunder(fast, slow)

p1 = plot(fast, "Fast", color=color.teal, linewidth=2)
p2 = plot(slow, "Slow", color=color.orange, linewidth=2)
fill(p1, p2, color=fast > slow ? color.new(color.teal, 85) : color.new(color.orange, 85))
plotshape(bull, style=shape.triangleup, location=location.belowbar, color=color.green, text="BUY")
plotshape(bear, style=shape.triangledown, location=location.abovebar, color=color.red, text="SELL")
bgcolor(bull ? color.new(color.green, 90) : bear ? color.new(color.red, 90) : na)
alertcondition(bull, title="Bullish Cross", message="Fast EMA crossed above Slow EMA")
`
  },
  {
    id: 'rsi-pane',
    name: 'Custom RSI.pine',
    label: 'RSI Overbought / Oversold (Tier 1)',
    code: `//@version=5
indicator("Custom RSI", shorttitle="CRSI", overlay=false)
len = input.int(14, "Length", minval=2)
src = input.source(close, "Source")
r = ta.rsi(src, len)
plot(r, "RSI", color=color.purple, linewidth=2)
ob = hline(70, "Overbought", color=color.red, linestyle=hline.style_dashed)
os = hline(30, "Oversold", color=color.green, linestyle=hline.style_dashed)
fill(ob, os, color=color.new(color.purple, 90))
`
  },
  {
    id: 'ema-strategy',
    name: 'EMA Strategy.pine',
    label: 'EMA Cross Strategy Backtest (Tier 2)',
    code: `//@version=5
strategy("EMA Cross Strategy", shorttitle="EMAX Strat", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=50, commission_type=strategy.commission.percent, commission_value=0.05)
fastLen = input.int(9, "Fast EMA", minval=1)
slowLen = input.int(21, "Slow EMA", minval=1)
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)

plot(fast, "Fast", color=color.teal, linewidth=2)
plot(slow, "Slow", color=color.orange, linewidth=2)

if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long, comment="Long")
if ta.crossunder(fast, slow)
    strategy.entry("Short", strategy.short, comment="Short")
`
  },
  {
    id: 'mtf-ema',
    name: 'MTF 1H EMA.pine',
    label: 'Multi-Timeframe 1H EMA (Tier 2)',
    code: `//@version=5
indicator("MTF 1H EMA", shorttitle="MTF EMA", overlay=true)
len = input.int(20, "EMA Length", minval=1)
htfEma = request.security(syminfo.tickerid, "60", ta.ema(close, len))
plot(htfEma, "1H EMA", color=color.yellow, linewidth=2)
`
  },
  {
    id: 'dashboard-table',
    name: 'Market Dashboard.pine',
    label: 'Stats Table & UDT (Tier 2 + 3)',
    code: `//@version=5
indicator("Market Dashboard", shorttitle="DASH", overlay=true)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
r = ta.rsi(close, 14)
plot(fast, "EMA 9", color=color.aqua)
plot(slow, "EMA 21", color=color.fuchsia)

var table tbl = table.new(position.top_right, 2, 3, bgcolor=color.new(color.black, 20), border_color=color.gray, border_width=1)
if barstate.islast
    trend = fast > slow ? "BULL" : "BEAR"
    trendCol = fast > slow ? color.lime : color.red
    table.cell(tbl, 0, 0, "Trend", text_color=color.silver)
    table.cell(tbl, 1, 0, trend, text_color=trendCol)
    table.cell(tbl, 0, 1, "RSI(14)", text_color=color.silver)
    table.cell(tbl, 1, 1, str.tostring(math.round(r, 1)), text_color=color.white)
    table.cell(tbl, 0, 2, "Close", text_color=color.silver)
    table.cell(tbl, 1, 2, str.tostring(math.round(close, 2)), text_color=color.white)
`
  },
  {
    id: 'supertrend',
    name: 'Supertrend.pine',
    label: 'Supertrend Flip (Tier 1)',
    code: `//@version=5
indicator("Supertrend", shorttitle="ST", overlay=true)
factor = input.float(3.0, "Factor", step=0.5)
atrPeriod = input.int(10, "ATR Length", minval=1)
[st, dir] = ta.supertrend(factor, atrPeriod)
col = dir < 0 ? color.teal : color.red
plot(st, "Supertrend", color=col, linewidth=2)
`
  }
]

// ---------------------------------------------------------------------------
// Syntax Highlighter (fast, single-pass Pine v5/v6 tokenizer -> HTML spans)
// ---------------------------------------------------------------------------

const KW_SET = new Set([
  'if', 'else', 'for', 'to', 'by', 'in', 'while', 'switch', 'break', 'continue',
  'var', 'varip', 'and', 'or', 'not', 'type', 'method', 'enum', 'import', 'export', 'as',
  'const', 'simple', 'series', 'int', 'float', 'bool', 'string'
])

const NS_SET = new Set([
  'ta', 'math', 'color', 'strategy', 'request', 'input', 'str', 'log', 'array', 'matrix', 'map',
  'line', 'box', 'label', 'table', 'barstate', 'syminfo', 'timeframe', 'barmerge',
  'shape', 'location', 'size', 'position', 'extend', 'xloc', 'yloc', 'text', 'order', 'format', 'display'
])

const BUILTIN_FN_SET = new Set([
  'indicator', 'study', 'library', 'plot', 'hline', 'fill', 'bgcolor',
  'plotshape', 'plotchar', 'alertcondition', 'nz', 'fixnan'
])

const SERIES_SET = new Set([
  'open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'hlcc4',
  'time', 'bar_index', 'last_bar_index', 'timenow'
])

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const TOKEN_RE = /(\/\/@version=\d+)|(\/\/[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(#[0-9a-fA-F]{6,8})\b|(\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)|(:=|=>|==|!=|<=|>=|\+=|-=|\*=|\/=|%=|[+\-*/%<>?:=])/g

export function highlightPineLine (line: string): string {
  let out = ''
  let lastIndex = 0
  TOKEN_RE.lastIndex = 0
  let m: RegExpExecArray | null

  while ((m = TOKEN_RE.exec(line)) !== null) {
    if (m.index > lastIndex) {
      out += escapeHtml(line.slice(lastIndex, m.index))
    }
    const [full, directive, comment, str, hexColor, num, ident, op] = m
    if (directive) {
      out += `<span class="pk-dir">${escapeHtml(full)}</span>`
    } else if (comment) {
      out += `<span class="pk-cmt">${escapeHtml(full)}</span>`
    } else if (str) {
      out += `<span class="pk-str">${escapeHtml(full)}</span>`
    } else if (hexColor) {
      out += `<span class="pk-col"><i class="pk-swatch" style="background:${hexColor}"></i>${escapeHtml(full)}</span>`
    } else if (num) {
      out += `<span class="pk-num">${escapeHtml(full)}</span>`
    } else if (ident) {
      if (ident === 'true' || ident === 'false' || ident === 'na') {
        out += `<span class="pk-lit">${ident}</span>`
      } else if (KW_SET.has(ident)) {
        out += `<span class="pk-kw">${ident}</span>`
      } else if (NS_SET.has(ident)) {
        out += `<span class="pk-ns">${ident}</span>`
      } else if (BUILTIN_FN_SET.has(ident)) {
        out += `<span class="pk-fn">${ident}</span>`
      } else if (SERIES_SET.has(ident)) {
        out += `<span class="pk-ser">${ident}</span>`
      } else {
        out += escapeHtml(ident)
      }
    } else if (op) {
      out += `<span class="pk-op">${escapeHtml(op)}</span>`
    }
    lastIndex = m.index + full.length
  }

  if (lastIndex < line.length) {
    out += escapeHtml(line.slice(lastIndex))
  }
  return out || '&nbsp;'
}

// ---------------------------------------------------------------------------
// Context-Aware Autocomplete Catalog
// ---------------------------------------------------------------------------

export const NAMESPACE_COMPLETIONS: Record<string, PineCompletionItem[]> = {
  ta: [
    { label: 'sma', insertText: 'sma(close, 14)', kind: 'fn', detail: 'ta.sma(source, length) → Simple Moving Average' },
    { label: 'ema', insertText: 'ema(close, 14)', kind: 'fn', detail: 'ta.ema(source, length) → Exponential Moving Average' },
    { label: 'rma', insertText: 'rma(close, 14)', kind: 'fn', detail: 'ta.rma(source, length) → Wilder RMA' },
    { label: 'wma', insertText: 'wma(close, 14)', kind: 'fn', detail: 'ta.wma(source, length) → Weighted Moving Average' },
    { label: 'hma', insertText: 'hma(close, 14)', kind: 'fn', detail: 'ta.hma(source, length) → Hull Moving Average' },
    { label: 'vwma', insertText: 'vwma(close, 14)', kind: 'fn', detail: 'ta.vwma(source, length) → Volume-Weighted MA' },
    { label: 'rsi', insertText: 'rsi(close, 14)', kind: 'fn', detail: 'ta.rsi(source, length) → Relative Strength Index' },
    { label: 'macd', insertText: 'macd(close, 12, 26, 9)', kind: 'fn', detail: 'ta.macd(src, fast, slow, sig) → [macd, signal, hist]' },
    { label: 'bb', insertText: 'bb(close, 20, 2.0)', kind: 'fn', detail: 'ta.bb(series, length, mult) → [basis, upper, lower]' },
    { label: 'kc', insertText: 'kc(close, 20, 2.0)', kind: 'fn', detail: 'ta.kc(series, length, mult) → [basis, upper, lower]' },
    { label: 'supertrend', insertText: 'supertrend(3.0, 10)', kind: 'fn', detail: 'ta.supertrend(factor, atrPeriod) → [st, direction]' },
    { label: 'atr', insertText: 'atr(14)', kind: 'fn', detail: 'ta.atr(length) → Average True Range' },
    { label: 'tr', insertText: 'tr', kind: 'series', detail: 'ta.tr → True Range' },
    { label: 'crossover', insertText: 'crossover(a, b)', kind: 'fn', detail: 'ta.crossover(source1, source2) → bool' },
    { label: 'crossunder', insertText: 'crossunder(a, b)', kind: 'fn', detail: 'ta.crossunder(source1, source2) → bool' },
    { label: 'highest', insertText: 'highest(high, 14)', kind: 'fn', detail: 'ta.highest(source, length) → Rolling high' },
    { label: 'lowest', insertText: 'lowest(low, 14)', kind: 'fn', detail: 'ta.lowest(source, length) → Rolling low' },
    { label: 'stdev', insertText: 'stdev(close, 20)', kind: 'fn', detail: 'ta.stdev(source, length) → Standard deviation' },
    { label: 'stoch', insertText: 'stoch(close, high, low, 14)', kind: 'fn', detail: 'ta.stoch(src, high, low, len) → Stochastic %K' },
    { label: 'dmi', insertText: 'dmi(14, 14)', kind: 'fn', detail: 'ta.dmi(diLen, adxSmooth) → [+DI, -DI, ADX]' },
    { label: 'pivothigh', insertText: 'pivothigh(high, 5, 5)', kind: 'fn', detail: 'ta.pivothigh(source, left, right)' },
    { label: 'pivotlow', insertText: 'pivotlow(low, 5, 5)', kind: 'fn', detail: 'ta.pivotlow(source, left, right)' },
    { label: 'barssince', insertText: 'barssince(cond)', kind: 'fn', detail: 'ta.barssince(condition) → Bars since true' },
    { label: 'valuewhen', insertText: 'valuewhen(cond, close, 0)', kind: 'fn', detail: 'ta.valuewhen(cond, source, occurrence)' },
    { label: 'vwap', insertText: 'vwap(hlc3)', kind: 'fn', detail: 'ta.vwap(source) → Session VWAP' },
    { label: 'sar', insertText: 'sar(0.02, 0.02, 0.2)', kind: 'fn', detail: 'ta.sar(start, inc, max) → Parabolic SAR' },
    { label: 'change', insertText: 'change(close, 1)', kind: 'fn', detail: 'ta.change(source, length) → Difference' },
    { label: 'roc', insertText: 'roc(close, 9)', kind: 'fn', detail: 'ta.roc(source, length) → Rate of Change %' }
  ],
  strategy: [
    { label: 'entry', insertText: 'entry("Long", strategy.long)', kind: 'fn', detail: 'strategy.entry(id, direction, qty?, limit?, stop?, comment?)' },
    { label: 'exit', insertText: 'exit("Exit", from_entry="Long", limit=, stop=)', kind: 'fn', detail: 'strategy.exit(id, from_entry, limit?, stop?, profit?, loss?)' },
    { label: 'close', insertText: 'close("Long")', kind: 'fn', detail: 'strategy.close(id, comment?, qty?, qty_percent?)' },
    { label: 'close_all', insertText: 'close_all()', kind: 'fn', detail: 'strategy.close_all(comment?)' },
    { label: 'order', insertText: 'order("Ord", strategy.long)', kind: 'fn', detail: 'strategy.order(id, direction, qty?, limit?, stop?)' },
    { label: 'cancel', insertText: 'cancel("Long")', kind: 'fn', detail: 'strategy.cancel(id)' },
    { label: 'long', insertText: 'long', kind: 'const', detail: 'strategy.long direction' },
    { label: 'short', insertText: 'short', kind: 'const', detail: 'strategy.short direction' },
    { label: 'position_size', insertText: 'position_size', kind: 'series', detail: 'Current signed position size' },
    { label: 'position_avg_price', insertText: 'position_avg_price', kind: 'series', detail: 'Average entry price of open position' },
    { label: 'equity', insertText: 'equity', kind: 'series', detail: 'Current account equity' },
    { label: 'netprofit', insertText: 'netprofit', kind: 'series', detail: 'Total realized net profit' },
    { label: 'closedtrades', insertText: 'closedtrades', kind: 'series', detail: 'Number of closed trades' },
    { label: 'percent_of_equity', insertText: 'percent_of_equity', kind: 'const', detail: 'Qty sizing mode' },
    { label: 'fixed', insertText: 'fixed', kind: 'const', detail: 'Fixed qty sizing mode' },
    { label: 'commission.percent', insertText: 'commission.percent', kind: 'const', detail: 'Percentage commission type' }
  ],
  color: [
    { label: 'new', insertText: 'new(color.blue, 80)', kind: 'fn', detail: 'color.new(color, transp 0..100)' },
    { label: 'rgb', insertText: 'rgb(33, 150, 243, 0)', kind: 'fn', detail: 'color.rgb(r, g, b, transp?)' },
    { label: 'from_gradient', insertText: 'from_gradient(val, 0, 100, color.red, color.green)', kind: 'fn', detail: 'Interpolate color by value' },
    { label: 'teal', insertText: 'teal', kind: 'const', detail: '#00897b' },
    { label: 'orange', insertText: 'orange', kind: 'const', detail: '#ff9800' },
    { label: 'blue', insertText: 'blue', kind: 'const', detail: '#2196f3' },
    { label: 'green', insertText: 'green', kind: 'const', detail: '#4caf50' },
    { label: 'red', insertText: 'red', kind: 'const', detail: '#ff5252' },
    { label: 'purple', insertText: 'purple', kind: 'const', detail: '#9c27b0' },
    { label: 'yellow', insertText: 'yellow', kind: 'const', detail: '#ffeb3b' },
    { label: 'aqua', insertText: 'aqua', kind: 'const', detail: '#00bcd4' },
    { label: 'lime', insertText: 'lime', kind: 'const', detail: '#00e676' },
    { label: 'fuchsia', insertText: 'fuchsia', kind: 'const', detail: '#e040fb' },
    { label: 'white', insertText: 'white', kind: 'const', detail: '#ffffff' },
    { label: 'gray', insertText: 'gray', kind: 'const', detail: '#787b86' },
    { label: 'black', insertText: 'black', kind: 'const', detail: '#363a45' }
  ],
  input: [
    { label: 'int', insertText: 'int(14, "Length", minval=1)', kind: 'fn', detail: 'input.int(defval, title?, minval?, maxval?)' },
    { label: 'float', insertText: 'float(2.0, "Multiplier", step=0.1)', kind: 'fn', detail: 'input.float(defval, title?, minval?, maxval?, step?)' },
    { label: 'bool', insertText: 'bool(true, "Enabled")', kind: 'fn', detail: 'input.bool(defval, title?)' },
    { label: 'source', insertText: 'source(close, "Source")', kind: 'fn', detail: 'input.source(defval, title?)' },
    { label: 'string', insertText: 'string("SMA", "Type")', kind: 'fn', detail: 'input.string(defval, title?)' },
    { label: 'color', insertText: 'color(color.blue, "Color")', kind: 'fn', detail: 'input.color(defval, title?)' }
  ],
  request: [
    { label: 'security', insertText: 'security(syminfo.tickerid, "60", close)', kind: 'fn', detail: 'request.security(symbol, timeframe, expr, gaps?, lookahead?)' }
  ],
  math: [
    { label: 'abs', insertText: 'abs(x)', kind: 'fn', detail: 'Absolute value' },
    { label: 'max', insertText: 'max(a, b)', kind: 'fn', detail: 'Maximum of arguments' },
    { label: 'min', insertText: 'min(a, b)', kind: 'fn', detail: 'Minimum of arguments' },
    { label: 'avg', insertText: 'avg(a, b)', kind: 'fn', detail: 'Average of arguments' },
    { label: 'round', insertText: 'round(x, 2)', kind: 'fn', detail: 'Round to precision' },
    { label: 'sqrt', insertText: 'sqrt(x)', kind: 'fn', detail: 'Square root' },
    { label: 'pow', insertText: 'pow(x, 2)', kind: 'fn', detail: 'Power x^y' },
    { label: 'log', insertText: 'log(x)', kind: 'fn', detail: 'Natural logarithm' }
  ],
  array: [
    { label: 'new<float>', insertText: 'new<float>()', kind: 'fn', detail: 'Create float array' },
    { label: 'from', insertText: 'from(1, 2, 3)', kind: 'fn', detail: 'Create array from values' },
    { label: 'push', insertText: 'push(arr, val)', kind: 'fn', detail: 'Append element' },
    { label: 'pop', insertText: 'pop(arr)', kind: 'fn', detail: 'Remove & return last element' },
    { label: 'get', insertText: 'get(arr, 0)', kind: 'fn', detail: 'Read element at index' },
    { label: 'set', insertText: 'set(arr, 0, val)', kind: 'fn', detail: 'Write element at index' },
    { label: 'size', insertText: 'size(arr)', kind: 'fn', detail: 'Array length' },
    { label: 'avg', insertText: 'avg(arr)', kind: 'fn', detail: 'Arithmetic mean' },
    { label: 'sum', insertText: 'sum(arr)', kind: 'fn', detail: 'Sum of elements' }
  ],
  matrix: [
    { label: 'new<float>', insertText: 'new<float>(2, 2, 0.0)', kind: 'fn', detail: 'Create 2D matrix' },
    { label: 'get', insertText: 'get(m, 0, 0)', kind: 'fn', detail: 'Read cell (row, col)' },
    { label: 'set', insertText: 'set(m, 0, 0, val)', kind: 'fn', detail: 'Write cell (row, col)' },
    { label: 'transpose', insertText: 'transpose(m)', kind: 'fn', detail: 'Transpose matrix' }
  ],
  map: [
    { label: 'new<string, float>', insertText: 'new<string, float>()', kind: 'fn', detail: 'Create key-value map' },
    { label: 'put', insertText: 'put(m, "key", val)', kind: 'fn', detail: 'Insert or update entry' },
    { label: 'get', insertText: 'get(m, "key")', kind: 'fn', detail: 'Lookup by key' },
    { label: 'contains', insertText: 'contains(m, "key")', kind: 'fn', detail: 'Check key existence' }
  ],
  line: [
    { label: 'new', insertText: 'new(bar_index - 10, close[10], bar_index, close, color=color.blue)', kind: 'fn', detail: 'Draw trendline' },
    { label: 'set_xy2', insertText: 'set_xy2(ln, bar_index, close)', kind: 'fn', detail: 'Update endpoint' },
    { label: 'delete', insertText: 'delete(ln)', kind: 'fn', detail: 'Delete line object' }
  ],
  box: [
    { label: 'new', insertText: 'new(bar_index - 10, high, bar_index, low, border_color=color.teal, bgcolor=color.new(color.teal, 85))', kind: 'fn', detail: 'Draw rectangle zone' },
    { label: 'set_right', insertText: 'set_right(bx, bar_index)', kind: 'fn', detail: 'Update right edge' }
  ],
  label: [
    { label: 'new', insertText: 'new(bar_index, high, text="Signal", yloc=yloc.abovebar, color=color.green)', kind: 'fn', detail: 'Draw chart label' },
    { label: 'set_text', insertText: 'set_text(lb, "Text")', kind: 'fn', detail: 'Update label text' }
  ],
  table: [
    { label: 'new', insertText: 'new(position.top_right, 2, 2, bgcolor=color.new(color.black, 20))', kind: 'fn', detail: 'Create overlay table' },
    { label: 'cell', insertText: 'cell(tbl, 0, 0, "Text", text_color=color.white)', kind: 'fn', detail: 'Set table cell' }
  ],
  barstate: [
    { label: 'islast', insertText: 'islast', kind: 'const', detail: 'True on the latest bar' },
    { label: 'isfirst', insertText: 'isfirst', kind: 'const', detail: 'True on bar 0' },
    { label: 'isconfirmed', insertText: 'isconfirmed', kind: 'const', detail: 'True when bar is closed' },
    { label: 'isrealtime', insertText: 'isrealtime', kind: 'const', detail: 'True on realtime bar' }
  ],
  shape: [
    { label: 'triangleup', insertText: 'triangleup', kind: 'const', detail: 'Upward triangle marker' },
    { label: 'triangledown', insertText: 'triangledown', kind: 'const', detail: 'Downward triangle marker' },
    { label: 'circle', insertText: 'circle', kind: 'const', detail: 'Circle marker' },
    { label: 'diamond', insertText: 'diamond', kind: 'const', detail: 'Diamond marker' },
    { label: 'cross', insertText: 'cross', kind: 'const', detail: 'Cross marker' },
    { label: 'xcross', insertText: 'xcross', kind: 'const', detail: 'X-cross marker' }
  ],
  location: [
    { label: 'abovebar', insertText: 'abovebar', kind: 'const', detail: 'Above candle high' },
    { label: 'belowbar', insertText: 'belowbar', kind: 'const', detail: 'Below candle low' },
    { label: 'top', insertText: 'top', kind: 'const', detail: 'Top of pane' },
    { label: 'bottom', insertText: 'bottom', kind: 'const', detail: 'Bottom of pane' },
    { label: 'absolute', insertText: 'absolute', kind: 'const', detail: 'Exact Y value' }
  ],
  position: [
    { label: 'top_right', insertText: 'top_right', kind: 'const', detail: 'Top-right corner' },
    { label: 'top_left', insertText: 'top_left', kind: 'const', detail: 'Top-left corner' },
    { label: 'bottom_right', insertText: 'bottom_right', kind: 'const', detail: 'Bottom-right corner' },
    { label: 'bottom_left', insertText: 'bottom_left', kind: 'const', detail: 'Bottom-left corner' }
  ],
  log: [
    { label: 'info', insertText: 'info("Close: {0}", close)', kind: 'fn', detail: 'log.info(message, ...args) → Print info to Console' },
    { label: 'warning', insertText: 'warning("Check: {0}", close)', kind: 'fn', detail: 'log.warning(message, ...args) → Print warning to Console' },
    { label: 'error', insertText: 'error("Error: {0}", close)', kind: 'fn', detail: 'log.error(message, ...args) → Print error to Console' }
  ],
  str: [
    { label: 'tostring', insertText: 'tostring(x)', kind: 'fn', detail: 'str.tostring(value) → Convert to string' },
    { label: 'format', insertText: 'format("Val: {0}", close)', kind: 'fn', detail: 'str.format(fmt, ...args) → Formatted string' },
    { label: 'tonumber', insertText: 'tonumber(s)', kind: 'fn', detail: 'str.tonumber(s) → Parse number' },
    { label: 'contains', insertText: 'contains(s, sub)', kind: 'fn', detail: 'str.contains(source, str) → bool' },
    { label: 'length', insertText: 'length(s)', kind: 'fn', detail: 'str.length(s) → int' }
  ]
}

export const GLOBAL_COMPLETIONS: PineCompletionItem[] = [
  { label: 'indicator', insertText: 'indicator("My Script", overlay=true)', kind: 'fn', detail: 'Declare indicator script' },
  { label: 'strategy', insertText: 'strategy("My Strategy", overlay=true, initial_capital=10000)', kind: 'fn', detail: 'Declare backtest strategy' },
  { label: 'plot', insertText: 'plot(close, "Close", color=color.blue, linewidth=2)', kind: 'fn', detail: 'Plot series on chart' },
  { label: 'plotshape', insertText: 'plotshape(cond, style=shape.triangleup, location=location.belowbar, color=color.green)', kind: 'fn', detail: 'Plot signal shape' },
  { label: 'hline', insertText: 'hline(50, "Mid", color=color.gray, linestyle=hline.style_dashed)', kind: 'fn', detail: 'Draw horizontal guide' },
  { label: 'fill', insertText: 'fill(p1, p2, color=color.new(color.blue, 85))', kind: 'fn', detail: 'Fill between two plots or hlines' },
  { label: 'bgcolor', insertText: 'bgcolor(cond ? color.new(color.green, 90) : na)', kind: 'fn', detail: 'Highlight bar background' },
  { label: 'alertcondition', insertText: 'alertcondition(cond, title="Alert", message="Triggered")', kind: 'fn', detail: 'Define alert trigger' },
  { label: 'ta', insertText: 'ta.', kind: 'ns', detail: 'Technical analysis functions' },
  { label: 'math', insertText: 'math.', kind: 'ns', detail: 'Math functions & constants' },
  { label: 'color', insertText: 'color.', kind: 'ns', detail: 'Colors & transparency' },
  { label: 'input', insertText: 'input.', kind: 'ns', detail: 'User script inputs' },
  { label: 'strategy', insertText: 'strategy.', kind: 'ns', detail: 'Strategy entries, exits & metrics' },
  { label: 'request', insertText: 'request.', kind: 'ns', detail: 'Multi-timeframe & cross-symbol data' },
  { label: 'log', insertText: 'log.', kind: 'ns', detail: 'Debug logging to Pine Console' },
  { label: 'str', insertText: 'str.', kind: 'ns', detail: 'String formatting & utilities' },
  { label: 'array', insertText: 'array.', kind: 'ns', detail: 'Dynamic arrays' },
  { label: 'matrix', insertText: 'matrix.', kind: 'ns', detail: '2D matrices' },
  { label: 'map', insertText: 'map.', kind: 'ns', detail: 'Key-value maps' },
  { label: 'line', insertText: 'line.', kind: 'ns', detail: 'Trendline drawing objects' },
  { label: 'box', insertText: 'box.', kind: 'ns', detail: 'Rectangle zone drawing objects' },
  { label: 'label', insertText: 'label.', kind: 'ns', detail: 'Text label drawing objects' },
  { label: 'table', insertText: 'table.', kind: 'ns', detail: 'Overlay dashboard tables' },
  { label: 'barstate', insertText: 'barstate.', kind: 'ns', detail: 'Current bar execution state' },
  { label: 'close', insertText: 'close', kind: 'series', detail: 'Bar close price' },
  { label: 'open', insertText: 'open', kind: 'series', detail: 'Bar open price' },
  { label: 'high', insertText: 'high', kind: 'series', detail: 'Bar high price' },
  { label: 'low', insertText: 'low', kind: 'series', detail: 'Bar low price' },
  { label: 'volume', insertText: 'volume', kind: 'series', detail: 'Bar volume' },
  { label: 'hlc3', insertText: 'hlc3', kind: 'series', detail: '(high + low + close) / 3' },
  { label: 'bar_index', insertText: 'bar_index', kind: 'series', detail: 'Zero-based bar index' },
  { label: 'nz', insertText: 'nz(x, 0)', kind: 'fn', detail: 'Replace na with fallback' },
  { label: 'fixnan', insertText: 'fixnan(x)', kind: 'fn', detail: 'Carry forward last non-na' },
  { label: 'var', insertText: 'var ', kind: 'kw', detail: 'Bar-persistent variable' },
  { label: 'varip', insertText: 'varip ', kind: 'kw', detail: 'Intrabar-persistent variable' },
  { label: 'switch', insertText: 'switch ', kind: 'kw', detail: 'Switch expression/statement' },
  { label: 'type', insertText: 'type ', kind: 'kw', detail: 'User-defined type' },
  { label: 'method', insertText: 'method ', kind: 'kw', detail: 'Method on type' }
]

// ---------------------------------------------------------------------------
// Formatter, Signature Help, and Share-Link Codec
// ---------------------------------------------------------------------------

/** Normalizes 4-space indentation, trims trailing spaces, and collapses excessive blank lines. */
export function formatPineCode (source: string): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let prevBlank = false

  for (const raw of lines) {
    const trimmedRight = raw.replace(/[ \t]+$/, '')
    if (trimmedRight.length === 0) {
      if (!prevBlank && out.length > 0) out.push('')
      prevBlank = true
      continue
    }
    prevBlank = false
    // Convert leading tabs to 4 spaces
    const match = trimmedRight.match(/^([ \t]*)(.*)$/)
    if (!match) { out.push(trimmedRight); continue }
    const indentSpaces = match[1].replace(/\t/g, '    ')
    out.push(indentSpaces + match[2])
  }
  while (out.length > 0 && out[out.length - 1] === '') out.pop()
  return out.join('\n') + '\n'
}

/** Finds the active function call signature around `caret` for inline IDE signature help. */
export function lookupSignatureHelp (
  source: string,
  caret: number,
  userFuncs: Array<{ name: string; params: string[] }> = []
): string | null {
  const before = source.slice(0, caret)
  let depth = 0
  let openParenIdx = -1
  for (let i = before.length - 1; i >= 0; i--) {
    const ch = before[i]
    if (ch === ')') depth++
    else if (ch === '(') {
      if (depth === 0) { openParenIdx = i; break }
      depth--
    }
  }
  if (openParenIdx <= 0) return null

  const calleeMatch = before.slice(0, openParenIdx).match(/([A-Za-z_][A-Za-z0-9_.]*)\s*$/)
  if (!calleeMatch) return null
  const callee = calleeMatch[1]

  if (callee.includes('.')) {
    const [ns, fn] = callee.split('.')
    const hit = NAMESPACE_COMPLETIONS[ns]?.find(it => it.label === fn || it.label.startsWith(`${fn}<`))
    if (hit) return hit.detail
  } else {
    const gHit = GLOBAL_COMPLETIONS.find(it => it.label === callee)
    if (gHit) return `${callee}: ${gHit.detail}`
    const uHit = userFuncs.find(f => f.name === callee)
    if (uHit) return `${uHit.name}(${uHit.params.join(', ')}) → user function`
  }
  return null
}

export function encodePineShare (code: string): string {
  const bytes = new TextEncoder().encode(code)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function decodePineShare (encoded: string): string | null {
  try {
    const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
    const bin = atob(b64 + pad)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder().decode(bytes)
  } catch {
    return null
  }
}
