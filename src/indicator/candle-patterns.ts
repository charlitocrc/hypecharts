import { IndicatorSeries, type IndicatorDrawCallback, type IndicatorTemplate, type KLineData } from 'klinecharts'
import { fillTriangle } from './math'

interface FlagResult { value?: number }
type Kind = 'bullish' | 'bearish' | 'neutral'
type Detector = (d: KLineData[], i: number) => boolean

const body = (b: KLineData) => Math.abs(b.close - b.open)
const rng = (b: KLineData) => b.high - b.low
const uWick = (b: KLineData) => b.high - Math.max(b.open, b.close)
const lWick = (b: KLineData) => Math.min(b.open, b.close) - b.low
const bull = (b: KLineData) => b.close > b.open
const bear = (b: KLineData) => b.close < b.open
const doji = (b: KLineData) => rng(b) > 0 && body(b) <= 0.1 * rng(b)
const small = (b: KLineData) => rng(b) > 0 && body(b) <= 0.3 * rng(b)
const longB = (b: KLineData) => rng(b) > 0 && body(b) >= 0.6 * rng(b)
const wickless = (b: KLineData) => rng(b) > 0 && uWick(b) <= 0.05 * rng(b) && lWick(b) <= 0.05 * rng(b)
const netDn = (d: KLineData[], i: number) => i >= 4 && d[i - 1].close < d[i - 4].close
const netUp = (d: KLineData[], i: number) => i >= 4 && d[i - 1].close > d[i - 4].close
const bGapUp = (c: KLineData, p: KLineData) => Math.min(c.open, c.close) > Math.max(p.open, p.close)
const bGapDn = (c: KLineData, p: KLineData) => Math.max(c.open, c.close) < Math.min(p.open, p.close)
const rGapUp = (c: KLineData, p: KLineData) => c.low > p.high
const rGapDn = (c: KLineData, p: KLineData) => c.high < p.low
const eq = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol

const drawFlags = (kind: Kind, label: string): IndicatorDrawCallback => ({ ctx, indicator, visibleRange, xAxis, yAxis }) => {
  const rows = indicator.result as FlagResult[]
  const color = kind === 'bullish' ? '#26a69a' : kind === 'bearish' ? '#ef5350' : '#bfb48f'
  ctx.font = '10px sans-serif'
  ctx.textAlign = 'center'
  for (let i = Math.max(0, visibleRange.from), to = Math.min(rows.length, visibleRange.to); i < to; i++) {
    const v = rows[i].value
    if (v === undefined) continue
    const x = xAxis.convertToPixel(i), y = yAxis.convertToPixel(v)
    const anchor = kind === 'bullish' ? y + 12 : y - 12
    ctx.fillStyle = color
    fillTriangle(ctx, x, anchor, kind === 'bearish' ? -1 : 1, 4)
    ctx.fillText(label, x, anchor + (kind === 'bullish' ? 12 : -12))
  }
  return false
}

const pat = (name: string, label: string, kind: Kind, lb: number, detect: Detector): IndicatorTemplate<FlagResult> => ({
  name, shortName: label, series: IndicatorSeries.Price, shouldOhlc: true,
  figures: [{ key: 'value', title: `${label}: `, type: 'line' }],
  calc: data => data.map((b, i) => i < lb ? {} : detect(data, i) ? { value: kind === 'bullish' ? b.low : b.high } : {}),
  draw: drawFlags(kind, label)
})

const spin = (b: KLineData) => rng(b) > 0 && body(b) <= 0.3 * rng(b) && uWick(b) >= body(b) && lWick(b) >= body(b)
const hammer = (b: KLineData) => small(b) && lWick(b) >= 2 * body(b) && uWick(b) <= body(b)
const invHammer = (b: KLineData) => small(b) && uWick(b) >= 2 * body(b) && lWick(b) <= body(b)
const harami = (d: KLineData[], i: number) => {
  const p = d[i - 1], c = d[i]
  return longB(p) && body(c) < body(p) && Math.max(c.open, c.close) <= Math.max(p.open, p.close) && Math.min(c.open, c.close) >= Math.min(p.open, p.close)
}
const star = (d: KLineData[], i: number, isBull: boolean, isDoji: boolean) => {
  const f = d[i - 2], m = d[i - 1], c = d[i], mid = (f.open + f.close) / 2
  return longB(f) && (isDoji ? doji(m) : small(m)) && (isBull
    ? bear(f) && bGapDn(m, f) && bull(c) && c.close > mid
    : bull(f) && bGapUp(m, f) && bear(c) && c.close < mid)
}
const threeContained = (d: KLineData[], i: number, fn: (b: KLineData) => boolean) => {
  const base = d[i - 4]
  for (let k = i - 3; k <= i - 1; k++) {
    const b = d[k]
    if (!fn(b) || !small(b) || b.high > base.high || b.low < base.low) return false
  }
  return true
}

export const patternDoji = pat('DOJI', 'Doji', 'neutral', 0, (d, i) => doji(d[i]))
export const patternDojiStarBullish = pat('DSB', 'Doji Star Bullish', 'bullish', 3, (d, i) => netDn(d, i) && doji(d[i]) && bGapDn(d[i], d[i - 1]))
export const patternDojiStarBearish = pat('DSBR', 'Doji Star Bearish', 'bearish', 3, (d, i) => netUp(d, i) && doji(d[i]) && bGapUp(d[i], d[i - 1]))
export const patternDragonflyDoji = pat('DFDJ', 'Dragonfly Doji', 'bullish', 0, (d, i) => doji(d[i]) && lWick(d[i]) >= 0.6 * rng(d[i]))
export const patternGravestoneDoji = pat('GRDJ', 'Gravestone Doji', 'bearish', 0, (d, i) => doji(d[i]) && uWick(d[i]) >= 0.6 * rng(d[i]))
export const patternSpinningTopWhite = pat('SPTW', 'Spinning Top White', 'bullish', 0, (d, i) => bull(d[i]) && spin(d[i]))
export const patternSpinningTopBlack = pat('SPTB', 'Spinning Top Black', 'bearish', 0, (d, i) => bear(d[i]) && spin(d[i]))
export const patternLongLowerShadow = pat('LLS', 'Long Lower Shadow', 'bullish', 0, (d, i) => rng(d[i]) > 0 && lWick(d[i]) >= 2 * body(d[i]) && lWick(d[i]) >= 0.5 * rng(d[i]))
export const patternLongUpperShadow = pat('LUS', 'Long Upper Shadow', 'bearish', 0, (d, i) => rng(d[i]) > 0 && uWick(d[i]) >= 2 * body(d[i]) && uWick(d[i]) >= 0.5 * rng(d[i]))
export const patternMarubozuWhite = pat('MZBW', 'Marubozu White', 'bullish', 0, (d, i) => bull(d[i]) && wickless(d[i]))
export const patternMarubozuBlack = pat('MZBB', 'Marubozu Black', 'bearish', 0, (d, i) => bear(d[i]) && wickless(d[i]))
export const patternHammer = pat('HAMR', 'Hammer', 'bullish', 3, (d, i) => netDn(d, i) && hammer(d[i]))
export const patternHangingMan = pat('HGMR', 'Hanging Man', 'bearish', 3, (d, i) => netUp(d, i) && hammer(d[i]))
export const patternInvertedHammer = pat('IVHM', 'Inverted Hammer', 'bullish', 3, (d, i) => netDn(d, i) && invHammer(d[i]))
export const patternShootingStar = pat('SHST', 'Shooting Star', 'bearish', 3, (d, i) => netUp(d, i) && invHammer(d[i]))

export const patternBullishEngulfing = pat('ENGB', 'Bullish Engulfing', 'bullish', 1, (d, i) => bear(d[i - 1]) && bull(d[i]) && body(d[i]) > body(d[i - 1]) && d[i].open <= d[i - 1].close && d[i].close >= d[i - 1].open)
export const patternBearishEngulfing = pat('ENGBR', 'Bearish Engulfing', 'bearish', 1, (d, i) => bull(d[i - 1]) && bear(d[i]) && body(d[i]) > body(d[i - 1]) && d[i].open >= d[i - 1].close && d[i].close <= d[i - 1].open)
export const patternBullishHarami = pat('HRMB', 'Bullish Harami', 'bullish', 1, (d, i) => bear(d[i - 1]) && bull(d[i]) && harami(d, i))
export const patternBearishHarami = pat('HRMBR', 'Bearish Harami', 'bearish', 1, (d, i) => bull(d[i - 1]) && bear(d[i]) && harami(d, i))
export const patternBullishHaramiCross = pat('HRXB', 'Bullish Harami Cross', 'bullish', 1, (d, i) => bear(d[i - 1]) && doji(d[i]) && harami(d, i))
export const patternBearishHaramiCross = pat('HRXBR', 'Bearish Harami Cross', 'bearish', 1, (d, i) => bull(d[i - 1]) && doji(d[i]) && harami(d, i))
export const patternKickingBullish = pat('KIKB', 'Kicking Bullish', 'bullish', 1, (d, i) => wickless(d[i - 1]) && bear(d[i - 1]) && wickless(d[i]) && bull(d[i]) && d[i].open > d[i - 1].close)
export const patternKickingBearish = pat('KIKBR', 'Kicking Bearish', 'bearish', 1, (d, i) => wickless(d[i - 1]) && bull(d[i - 1]) && wickless(d[i]) && bear(d[i]) && d[i].open < d[i - 1].close)
export const patternPiercing = pat('PIER', 'Piercing', 'bullish', 1, (d, i) => {
  const p = d[i - 1], c = d[i]
  return bear(p) && longB(p) && bull(c) && c.open < p.close && c.close > (p.open + p.close) / 2 && c.close < p.open
})
export const patternDarkCloudCover = pat('DCC', 'Dark Cloud Cover', 'bearish', 1, (d, i) => {
  const p = d[i - 1], c = d[i]
  return bull(p) && longB(p) && bear(c) && c.open > p.close && c.close < (p.open + p.close) / 2 && c.close > p.open
})
export const patternRisingWindow = pat('RWIN', 'Rising Window', 'bullish', 1, (d, i) => rGapUp(d[i], d[i - 1]))
export const patternFallingWindow = pat('FWIN', 'Falling Window', 'bearish', 1, (d, i) => rGapDn(d[i], d[i - 1]))
export const patternTweezerBottom = pat('TWB', 'Tweezer Bottom', 'bullish', 3, (d, i) => netDn(d, i) && rng(d[i - 1]) > 0 && eq(d[i].low, d[i - 1].low, 0.1 * rng(d[i - 1])))
export const patternTweezerTop = pat('TWT', 'Tweezer Top', 'bearish', 3, (d, i) => netUp(d, i) && rng(d[i - 1]) > 0 && eq(d[i].high, d[i - 1].high, 0.1 * rng(d[i - 1])))
export const patternOnNeck = pat('ONNK', 'On Neck', 'bearish', 3, (d, i) => netDn(d, i) && bear(d[i - 1]) && bull(d[i]) && d[i].close < d[i - 1].open && eq(d[i].close, d[i - 1].low, 0.1 * rng(d[i - 1])))

export const patternMorningStar = pat('MOST', 'Morning Star', 'bullish', 2, (d, i) => star(d, i, true, false))
export const patternMorningDojiStar = pat('MDJS', 'Morning Doji Star', 'bullish', 2, (d, i) => star(d, i, true, true))
export const patternEveningStar = pat('EVST', 'Evening Star', 'bearish', 2, (d, i) => star(d, i, false, false))
export const patternEveningDojiStar = pat('EDJS', 'Evening Doji Star', 'bearish', 2, (d, i) => star(d, i, false, true))
export const patternThreeWhiteSoldiers = pat('TWS', 'Three White Soldiers', 'bullish', 2, (d, i) => {
  const [a, b, c] = [d[i - 2], d[i - 1], d[i]]
  return bull(a) && bull(b) && bull(c) && b.close > a.close && c.close > b.close && b.open > a.open && b.open < a.close && c.open > b.open && c.open < b.close
})
export const patternThreeBlackCrows = pat('TBC', 'Three Black Crows', 'bearish', 2, (d, i) => {
  const [a, b, c] = [d[i - 2], d[i - 1], d[i]]
  return bear(a) && bear(b) && bear(c) && b.close < a.close && c.close < b.close && b.open < a.open && b.open > a.close && c.open < b.open && c.open > b.close
})
export const patternTriStarBullish = pat('TJSTB', 'Tri Star Bullish', 'bullish', 2, (d, i) => doji(d[i - 2]) && doji(d[i - 1]) && doji(d[i]) && bGapDn(d[i - 1], d[i - 2]) && bGapUp(d[i], d[i - 1]))
export const patternTriStarBearish = pat('TJSTBR', 'Tri Star Bearish', 'bearish', 2, (d, i) => doji(d[i - 2]) && doji(d[i - 1]) && doji(d[i]) && bGapUp(d[i - 1], d[i - 2]) && bGapDn(d[i], d[i - 1]))
export const patternUpsideTasukiGap = pat('UTSG', 'Upside Tasuki Gap', 'bullish', 2, (d, i) => bull(d[i - 2]) && rGapUp(d[i - 1], d[i - 2]) && bull(d[i - 1]) && bear(d[i]) && d[i].open < d[i - 1].close && d[i].open > d[i - 1].open && d[i].close > d[i - 2].high)
export const patternDownsideTasukiGap = pat('DTSG', 'Downside Tasuki Gap', 'bearish', 2, (d, i) => bear(d[i - 2]) && rGapDn(d[i - 1], d[i - 2]) && bear(d[i - 1]) && bull(d[i]) && d[i].open < d[i - 1].open && d[i].open > d[i - 1].close && d[i].close < d[i - 2].low)
export const patternAbandonedBabyBullish = pat('ABB', 'Abandoned Baby Bullish', 'bullish', 3, (d, i) => netDn(d, i) && doji(d[i - 1]) && rGapDn(d[i - 1], d[i - 2]) && rGapUp(d[i], d[i - 1]))
export const patternAbandonedBabyBearish = pat('ABBR', 'Abandoned Baby Bearish', 'bearish', 3, (d, i) => netUp(d, i) && doji(d[i - 1]) && rGapUp(d[i - 1], d[i - 2]) && rGapDn(d[i], d[i - 1]))
export const patternRisingThreeMethods = pat('RTM3', 'Rising Three Methods', 'bullish', 4, (d, i) => bull(d[i - 4]) && longB(d[i - 4]) && threeContained(d, i, bear) && bull(d[i]) && d[i].close > d[i - 4].close)
export const patternFallingThreeMethods = pat('FTM3', 'Falling Three Methods', 'bearish', 4, (d, i) => bear(d[i - 4]) && longB(d[i - 4]) && threeContained(d, i, bull) && bear(d[i]) && d[i].close < d[i - 4].close)

const indicators: IndicatorTemplate<FlagResult>[] = [
  patternAbandonedBabyBullish, patternAbandonedBabyBearish, patternDarkCloudCover, patternDoji,
  patternDojiStarBullish, patternDojiStarBearish, patternDownsideTasukiGap, patternDragonflyDoji,
  patternBullishEngulfing, patternBearishEngulfing, patternEveningDojiStar, patternEveningStar,
  patternFallingThreeMethods, patternFallingWindow, patternGravestoneDoji, patternHammer,
  patternHangingMan, patternBullishHarami, patternBearishHarami, patternBullishHaramiCross,
  patternBearishHaramiCross, patternInvertedHammer, patternKickingBullish, patternKickingBearish,
  patternLongLowerShadow, patternLongUpperShadow, patternMarubozuWhite, patternMarubozuBlack,
  patternMorningDojiStar, patternMorningStar, patternOnNeck, patternPiercing,
  patternRisingThreeMethods, patternRisingWindow, patternShootingStar, patternSpinningTopWhite,
  patternSpinningTopBlack, patternThreeBlackCrows, patternThreeWhiteSoldiers, patternTriStarBullish,
  patternTriStarBearish, patternTweezerBottom, patternTweezerTop, patternUpsideTasukiGap
]

export default indicators
