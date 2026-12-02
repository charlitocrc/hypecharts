/**
 * Eighth wave: trader favorites and remaining TradingView built-in parity gaps —
 * GMMA (EMA Ribbon), TWAP, VWAP Bands, Pivot Points High/Low, Standard Error
 * Bands, Fair Value Gaps (FVG), Squeeze Momentum, RSI Divergence, Bull Bear
 * Power, Balance of Power, Accelerator Oscillator, BBTrend, PMO, PVO,
 * Relative Volume (RVOL), Average Daily Range (ADR), NVI and PVI.
 */
import {
  IndicatorSeries,
  type IndicatorFigure,
  type IndicatorTemplate,
  type KLineData
} from 'klinecharts'

import {
  DAY, guideLines, optionalEma, positiveInt, positiveNumber,
  rollingExtrema, rollingLeastSquares, rollingStdDev, rsiSeries,
  simpleMovingAverage, trueRange, type Value
} from './math'

interface SingleResult { value?: number }
interface BandsResult { up?: number, mid?: number, dn?: number }
interface VwapBandsResult { vwap?: number, up1?: number, dn1?: number, up2?: number, dn2?: number }
interface GmmaResult { [key: string]: number | undefined }
interface PivotHlResult { high?: number, low?: number }
interface FvgZone { start: number, end: number, top: number, bottom: number, bullish: boolean }
interface FvgResult { zones?: FvgZone[] }
interface SqueezeResult { mom?: number, squeeze?: number, sqzOn?: boolean }
interface RsiDivResult { rsi?: number, div?: 'bull' | 'bear', prevIndex?: number, prevRsi?: number }
interface BbpResult { bull?: number, bear?: number, power?: number }
interface PmoResult { pmo?: number, signal?: number }
interface PvoResult { pvo?: number, signal?: number, hist?: number }

/* ---------- Main-pane overlays (6) ---------- */

const GMMA_PERIODS = [3, 5, 8, 10, 12, 15, 30, 35, 40, 45, 50, 60]

/** Guppy Multiple Moving Average (12-EMA fast/slow trend ribbon). */
export const guppyMultipleMovingAverage: IndicatorTemplate<GmmaResult> = {
  name: 'GMMA',
  shortName: 'GMMA',
  series: IndicatorSeries.Price,
  calcParams: GMMA_PERIODS,
  precision: 2,
  shouldOhlc: true,
  figures: GMMA_PERIODS.map((p, i): IndicatorFigure<GmmaResult> => ({
    key: `ema${i + 1}`,
    title: `EMA${p}: `,
    type: 'line',
    styles: () => ({ color: i < 6 ? '#26a69a' : '#ef5350' })
  })),
  calc: (dataList, indicator) => {
    const closes = dataList.map(bar => bar.close)
    const periods = (indicator.calcParams.length ? indicator.calcParams : GMMA_PERIODS)
      .map((p, i) => positiveInt(p, GMMA_PERIODS[i] ?? 20))
    const series = periods.map(p => optionalEma(closes, p))
    return dataList.map((_, i) => {
      const row: GmmaResult = {}
      for (let k = 0; k < periods.length; k++) {
        const v = series[k][i]
        if (v !== undefined) row[`ema${k + 1}`] = v
      }
      return row
    })
  }
}

/** Time Weighted Average Price (UTC daily session cumulative OHLC4 mean). */
export const timeWeightedAveragePrice: IndicatorTemplate<SingleResult> = {
  name: 'TWAP',
  shortName: 'TWAP',
  series: IndicatorSeries.Price,
  calcParams: [],
  precision: 2,
  shouldOhlc: true,
  figures: [{ key: 'value', title: 'TWAP: ', type: 'line', styles: () => ({ color: '#bfb48f' }) }],
  calc: dataList => {
    let currentDay = -1
    let sum = 0
    let count = 0
    return dataList.map(bar => {
      const day = Math.floor(bar.timestamp / DAY)
      if (day !== currentDay) {
        currentDay = day
        sum = 0
        count = 0
      }
      const ohlc4 = (bar.open + bar.high + bar.low + bar.close) / 4
      sum += ohlc4
      count++
      return { value: sum / count }
    })
  }
}

/** Session VWAP with ±1σ and ±2σ volume-weighted standard deviation bands. */
export const vwapBands: IndicatorTemplate<VwapBandsResult> = {
  name: 'VWAPBANDS',
  shortName: 'VWAP Bands',
  series: IndicatorSeries.Price,
  calcParams: [1, 2],
  precision: 2,
  shouldOhlc: true,
  figures: [
    { key: 'up2', title: '+2σ: ', type: 'line', styles: () => ({ color: 'rgba(191,180,143,0.45)' }) },
    { key: 'up1', title: '+1σ: ', type: 'line', styles: () => ({ color: 'rgba(191,180,143,0.75)' }) },
    { key: 'vwap', title: 'VWAP: ', type: 'line', styles: () => ({ color: '#bfb48f' }) },
    { key: 'dn1', title: '-1σ: ', type: 'line', styles: () => ({ color: 'rgba(191,180,143,0.75)' }) },
    { key: 'dn2', title: '-2σ: ', type: 'line', styles: () => ({ color: 'rgba(191,180,143,0.45)' }) }
  ],
  calc: (dataList, indicator) => {
    const mult1 = positiveNumber(indicator.calcParams[0], 1)
    const mult2 = positiveNumber(indicator.calcParams[1], 2)
    let currentDay = -1
    let cumPv = 0
    let cumV = 0
    let cumP2v = 0
    return dataList.map(bar => {
      const day = Math.floor(bar.timestamp / DAY)
      if (day !== currentDay) {
        currentDay = day
        cumPv = 0
        cumV = 0
        cumP2v = 0
      }
      const tp = (bar.high + bar.low + bar.close) / 3
      const vol = Math.max(0, bar.volume ?? 0)
      cumPv += tp * vol
      cumV += vol
      cumP2v += tp * tp * vol
      if (cumV === 0) return { vwap: tp, up1: tp, dn1: tp, up2: tp, dn2: tp }
      const vwap = cumPv / cumV
      const variance = Math.max(0, cumP2v / cumV - vwap * vwap)
      const sd = Math.sqrt(variance)
      return {
        vwap,
        up1: vwap + mult1 * sd,
        dn1: vwap - mult1 * sd,
        up2: vwap + mult2 * sd,
        dn2: vwap - mult2 * sd
      }
    })
  }
}

/** Pivot Points High Low: marks confirmed swing highs and swing lows on price. */
export const pivotPointsHighLow: IndicatorTemplate<PivotHlResult> = {
  name: 'PIVOTHL',
  shortName: 'Pivot High/Low',
  series: IndicatorSeries.Price,
  calcParams: [10, 10],
  precision: 2,
  shouldOhlc: true,
  figures: [],
  calc: (dataList, indicator) => {
    const left = positiveInt(indicator.calcParams[0], 10)
    const right = positiveInt(indicator.calcParams[1], 10)
    const n = dataList.length
    const out: PivotHlResult[] = new Array(n).fill(null).map(() => ({}))
    for (let i = left; i < n - right; i++) {
      let isHigh = true
      let isLow = true
      const h = dataList[i].high
      const l = dataList[i].low
      for (let k = i - left; k <= i + right; k++) {
        if (k === i) continue
        if (dataList[k].high >= h) isHigh = false
        if (dataList[k].low <= l) isLow = false
        if (!isHigh && !isLow) break
      }
      if (isHigh) out[i].high = h
      if (isLow) out[i].low = l
    }
    return out
  },
  draw: ({ ctx, indicator, visibleRange, xAxis, yAxis }) => {
    const result = indicator.result as PivotHlResult[]
    const from = Math.max(0, Math.floor(visibleRange.from))
    const to = Math.min(result.length - 1, Math.ceil(visibleRange.to))
    ctx.save()
    ctx.font = '600 10px "SF Mono", ui-monospace, Menlo, monospace'
    ctx.textAlign = 'center'
    for (let i = from; i <= to; i++) {
      const row = result[i]
      if (!row) continue
      const x = xAxis.convertToPixel(i)
      if (row.high !== undefined) {
        const y = yAxis.convertToPixel(row.high)
        ctx.fillStyle = '#bfb48f'
        ctx.fillText(`H ${row.high.toFixed(indicator.precision)}`, x, y - 6)
      }
      if (row.low !== undefined) {
        const y = yAxis.convertToPixel(row.low)
        ctx.fillStyle = '#904e55'
        ctx.fillText(`L ${row.low.toFixed(indicator.precision)}`, x, y + 14)
      }
    }
    ctx.restore()
    return true
  }
}

/** Standard Error Bands (linear regression midline ± multiplier × standard error). */
export const standardErrorBands: IndicatorTemplate<BandsResult> = {
  name: 'SEB',
  shortName: 'Std Error Bands',
  series: IndicatorSeries.Price,
  calcParams: [21, 2],
  precision: 2,
  shouldOhlc: true,
  figures: [
    { key: 'up', title: 'UP: ', type: 'line' },
    { key: 'mid', title: 'MID: ', type: 'line' },
    { key: 'dn', title: 'DN: ', type: 'line' }
  ],
  calc: (dataList, indicator) => {
    const period = Math.max(3, positiveInt(indicator.calcParams[0], 21))
    const mult = positiveNumber(indicator.calcParams[1], 2)
    const closes = dataList.map(bar => bar.close)
    const fits = rollingLeastSquares(closes, period)
    return dataList.map((_, i) => {
      const fit = fits[i]
      if (fit?.value === undefined || fit.slope === undefined || i < period - 1) return {}
      const intercept = fit.value - fit.slope * (period - 1)
      let sqErr = 0
      for (let k = 0; k < period; k++) {
        const predicted = intercept + fit.slope * k
        const err = closes[i - (period - 1) + k] - predicted
        sqErr += err * err
      }
      const se = Math.sqrt(sqErr / Math.max(1, period - 2))
      return {
        mid: fit.value,
        up: fit.value + mult * se,
        dn: fit.value - mult * se
      }
    })
  }
}

/** Fair Value Gaps (Smart Money 3-candle imbalances, extended until mitigated). */
export const fairValueGaps: IndicatorTemplate<FvgResult> = {
  name: 'FVG',
  shortName: 'Fair Value Gaps',
  series: IndicatorSeries.Price,
  calcParams: [0, 30],
  precision: 2,
  shouldOhlc: true,
  figures: [],
  calc: (dataList, indicator) => {
    const minGapPct = Math.max(0, Number(indicator.calcParams[0]) || 0) / 100
    const maxZones = Math.min(100, positiveInt(indicator.calcParams[1], 30))
    const n = dataList.length
    const zones: FvgZone[] = []
    for (let i = 2; i < n; i++) {
      const a = dataList[i - 2]
      const c = dataList[i]
      // Bullish FVG: bar[i].low > bar[i-2].high
      if (c.low > a.high && (c.low - a.high) / Math.max(1e-9, a.high) >= minGapPct) {
        let end = n - 1
        for (let k = i + 1; k < n; k++) {
          if (dataList[k].low <= a.high) { end = k; break }
        }
        zones.push({ start: i - 1, end, top: c.low, bottom: a.high, bullish: true })
      } else if (c.high < a.low && (a.low - c.high) / Math.max(1e-9, a.low) >= minGapPct) {
        // Bearish FVG: bar[i].high < bar[i-2].low
        let end = n - 1
        for (let k = i + 1; k < n; k++) {
          if (dataList[k].high >= a.low) { end = k; break }
        }
        zones.push({ start: i - 1, end, top: a.low, bottom: c.high, bullish: false })
      }
    }
    const kept = zones.slice(-maxZones)
    const rows: FvgResult[] = new Array(n).fill(null).map(() => ({}))
    if (n > 0) rows[n - 1] = { zones: kept }
    return rows
  },
  draw: ({ ctx, indicator, visibleRange, xAxis, yAxis }) => {
    const result = indicator.result as FvgResult[]
    const zones = result[result.length - 1]?.zones
    if (!zones || zones.length === 0) return true
    const from = Math.floor(visibleRange.from)
    const to = Math.ceil(visibleRange.to)
    ctx.save()
    for (const z of zones) {
      if (z.end < from || z.start > to) continue
      const x1 = xAxis.convertToPixel(z.start)
      const x2 = xAxis.convertToPixel(z.end)
      const y1 = yAxis.convertToPixel(z.top)
      const y2 = yAxis.convertToPixel(z.bottom)
      const top = Math.min(y1, y2)
      const height = Math.max(1, Math.abs(y2 - y1))
      ctx.fillStyle = z.bullish ? 'rgba(38, 166, 154, 0.16)' : 'rgba(239, 83, 80, 0.16)'
      ctx.strokeStyle = z.bullish ? 'rgba(38, 166, 154, 0.5)' : 'rgba(239, 83, 80, 0.5)'
      ctx.lineWidth = 1
      ctx.fillRect(x1, top, Math.max(2, x2 - x1), height)
      ctx.strokeRect(x1, top, Math.max(2, x2 - x1), height)
    }
    ctx.restore()
    return true
  }
}

/* ---------- Sub-pane studies (12) ---------- */

/** Squeeze Momentum (BB inside KC squeeze detection + linear regression momentum histogram). */
export const squeezeMomentum: IndicatorTemplate<SqueezeResult> = {
  name: 'SQZMOM',
  shortName: 'Squeeze Momentum',
  calcParams: [20, 2, 20, 1.5],
  precision: 4,
  figures: [
    {
      key: 'mom',
      title: 'MOM: ',
      type: 'bar',
      baseValue: 0,
      styles: data => {
        const cur = data.current.indicatorData?.mom ?? 0
        const prev = data.prev.indicatorData?.mom ?? 0
        const rising = cur >= prev
        if (cur >= 0) return { style: 'fill', color: rising ? '#26a69a' : 'rgba(38,166,154,0.45)' }
        return { style: 'fill', color: !rising ? '#ef5350' : 'rgba(239,83,80,0.45)' }
      }
    },
    {
      key: 'squeeze',
      title: 'SQZ: ',
      type: 'circle',
      styles: data => ({
        style: 'fill',
        color: data.current.indicatorData?.sqzOn ? '#ef5350' : '#26a69a'
      })
    }
  ],
  calc: (dataList, indicator) => {
    const bbLen = positiveInt(indicator.calcParams[0], 20)
    const bbMult = positiveNumber(indicator.calcParams[1], 2)
    const kcLen = positiveInt(indicator.calcParams[2], 20)
    const kcMult = positiveNumber(indicator.calcParams[3], 1.5)
    const closes = dataList.map(b => b.close)
    const highs = dataList.map(b => b.high)
    const lows = dataList.map(b => b.low)

    const bbBasis = simpleMovingAverage(closes, bbLen)
    const bbDev = rollingStdDev(closes, bbLen)
    const kcMa = simpleMovingAverage(closes, kcLen)
    const trMa = simpleMovingAverage(trueRange(dataList), kcLen)
    const highest = rollingExtrema(highs, kcLen, 'max')
    const lowest = rollingExtrema(lows, kcLen, 'min')

    const delta: number[] = dataList.map((bar, i) => {
      const h = highest[i]
      const l = lowest[i]
      const m = kcMa[i]
      if (h === undefined || l === undefined || m === undefined) return 0
      return bar.close - ((h + l) / 2 + m) / 2
    })
    const momFits = rollingLeastSquares(delta, kcLen)

    return dataList.map((_, i) => {
      const b = bbBasis[i]
      const d = bbDev[i]
      const k = kcMa[i]
      const r = trMa[i]
      const mom = momFits[i]?.value
      if (b === undefined || d === undefined || k === undefined || r === undefined || mom === undefined) return {}
      const upperBB = b + bbMult * d
      const lowerBB = b - bbMult * d
      const upperKC = k + kcMult * r
      const lowerKC = k - kcMult * r
      const sqzOn = lowerBB > lowerKC && upperBB < upperKC
      return { mom, squeeze: 0, sqzOn }
    })
  }
}

/** RSI Divergence: RSI with automatic bullish/bearish regular divergence detection. */
export const rsiDivergence: IndicatorTemplate<RsiDivResult> = {
  name: 'RSIDIV',
  shortName: 'RSI Divergence',
  calcParams: [14, 5, 5],
  precision: 2,
  minValue: 0,
  maxValue: 100,
  figures: [{ key: 'rsi', title: 'RSI: ', type: 'line', styles: () => ({ color: '#bfb48f' }) }],
  calc: (dataList, indicator) => {
    const rsiLen = positiveInt(indicator.calcParams[0], 14)
    const lbLeft = positiveInt(indicator.calcParams[1], 5)
    const lbRight = positiveInt(indicator.calcParams[2], 5)
    const closes = dataList.map(b => b.close)
    const rsi = rsiSeries(closes, rsiLen)
    const out: RsiDivResult[] = rsi.map(v => (v === undefined ? {} : { rsi: v }))

    let lastLowPivot = -1
    let lastHighPivot = -1
    for (let i = lbLeft; i < dataList.length - lbRight; i++) {
      const r = rsi[i]
      if (r === undefined) continue
      let isPivotLow = true
      let isPivotHigh = true
      for (let k = i - lbLeft; k <= i + lbRight; k++) {
        if (k === i) continue
        const rk = rsi[k]
        if (rk === undefined) { isPivotLow = false; isPivotHigh = false; break }
        if (rk <= r) isPivotLow = false
        if (rk >= r) isPivotHigh = false
      }
      if (isPivotLow) {
        if (lastLowPivot >= 0 && i - lastLowPivot <= 60) {
          const prevR = rsi[lastLowPivot]!
          if (dataList[i].low < dataList[lastLowPivot].low && r > prevR) {
            out[i].div = 'bull'
            out[i].prevIndex = lastLowPivot
            out[i].prevRsi = prevR
          }
        }
        lastLowPivot = i
      }
      if (isPivotHigh) {
        if (lastHighPivot >= 0 && i - lastHighPivot <= 60) {
          const prevR = rsi[lastHighPivot]!
          if (dataList[i].high > dataList[lastHighPivot].high && r < prevR) {
            out[i].div = 'bear'
            out[i].prevIndex = lastHighPivot
            out[i].prevRsi = prevR
          }
        }
        lastHighPivot = i
      }
    }
    return out
  },
  draw: params => {
    guideLines([70, 50, 30])(params)
    const { ctx, indicator, visibleRange, xAxis, yAxis } = params
    const result = indicator.result as RsiDivResult[]
    const from = Math.max(0, Math.floor(visibleRange.from))
    const to = Math.min(result.length - 1, Math.ceil(visibleRange.to))
    ctx.save()
    ctx.font = '700 10px "SF Mono", ui-monospace, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.lineWidth = 1.5
    for (let i = from; i <= to; i++) {
      const row = result[i]
      if (!row?.div || row.rsi === undefined || row.prevIndex === undefined || row.prevRsi === undefined) continue
      const x1 = xAxis.convertToPixel(row.prevIndex)
      const y1 = yAxis.convertToPixel(row.prevRsi)
      const x2 = xAxis.convertToPixel(i)
      const y2 = yAxis.convertToPixel(row.rsi)
      const color = row.div === 'bull' ? '#26a69a' : '#ef5350'
      ctx.strokeStyle = color
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
      ctx.fillText(row.div === 'bull' ? 'Bull' : 'Bear', x2, row.div === 'bull' ? y2 + 12 : y2 - 6)
    }
    ctx.restore()
    return false
  }
}

/** Bull Bear Power (Elder-Ray: High - EMA and Low - EMA). */
export const bullBearPower: IndicatorTemplate<BbpResult> = {
  name: 'BBP',
  shortName: 'Bull Bear Power',
  calcParams: [13],
  precision: 2,
  figures: [
    {
      key: 'power',
      title: 'BBP: ',
      type: 'bar',
      baseValue: 0,
      styles: data => ({
        style: 'fill',
        color: (data.current.indicatorData?.power ?? 0) >= 0 ? '#26a69a' : '#ef5350'
      })
    },
    { key: 'bull', title: 'Bull: ', type: 'line', styles: () => ({ color: 'rgba(38,166,154,0.7)' }) },
    { key: 'bear', title: 'Bear: ', type: 'line', styles: () => ({ color: 'rgba(239,83,80,0.7)' }) }
  ],
  calc: (dataList, indicator) => {
    const period = positiveInt(indicator.calcParams[0], 13)
    const ema = optionalEma(dataList.map(b => b.close), period)
    return dataList.map((bar, i) => {
      const e = ema[i]
      if (e === undefined) return {}
      const bull = bar.high - e
      const bear = bar.low - e
      return { bull, bear, power: bull + bear }
    })
  }
}

/** Balance of Power: (Close - Open) / (High - Low), optional SMA smoothing. */
export const balanceOfPower: IndicatorTemplate<SingleResult> = {
  name: 'BOP',
  shortName: 'Balance of Power',
  calcParams: [1],
  precision: 4,
  minValue: -1,
  maxValue: 1,
  figures: [
    {
      key: 'value',
      title: 'BOP: ',
      type: 'bar',
      baseValue: 0,
      styles: data => ({
        style: 'fill',
        color: (data.current.indicatorData?.value ?? 0) >= 0 ? '#26a69a' : '#ef5350'
      })
    }
  ],
  calc: (dataList, indicator) => {
    const smooth = positiveInt(indicator.calcParams[0], 1)
    const raw: Value[] = dataList.map(bar => {
      const range = bar.high - bar.low
      return range === 0 ? 0 : (bar.close - bar.open) / range
    })
    const values = smooth > 1 ? simpleMovingAverage(raw, smooth) : raw
    return values.map(v => (v === undefined ? {} : { value: v }))
  }
}

/** Accelerator Oscillator (Bill Williams: AO - SMA(AO, 5)). */
export const acceleratorOscillator: IndicatorTemplate<SingleResult> = {
  name: 'AC',
  shortName: 'Accelerator Osc',
  calcParams: [5, 34, 5],
  precision: 4,
  figures: [
    {
      key: 'value',
      title: 'AC: ',
      type: 'bar',
      baseValue: 0,
      styles: data => {
        const cur = data.current.indicatorData?.value ?? 0
        const prev = data.prev.indicatorData?.value ?? 0
        return { style: 'fill', color: cur >= prev ? '#26a69a' : '#ef5350' }
      }
    }
  ],
  calc: (dataList, indicator) => {
    const fast = positiveInt(indicator.calcParams[0], 5)
    const slow = positiveInt(indicator.calcParams[1], 34)
    const smooth = positiveInt(indicator.calcParams[2], 5)
    const hl2 = dataList.map(b => (b.high + b.low) / 2)
    const fastSma = simpleMovingAverage(hl2, fast)
    const slowSma = simpleMovingAverage(hl2, slow)
    const ao: Value[] = dataList.map((_, i) =>
      fastSma[i] !== undefined && slowSma[i] !== undefined ? fastSma[i]! - slowSma[i]! : undefined
    )
    const aoSma = simpleMovingAverage(ao, smooth)
    return dataList.map((_, i) =>
      ao[i] !== undefined && aoSma[i] !== undefined ? { value: ao[i]! - aoSma[i]! } : {}
    )
  }
}

/** BBTrend (John Bollinger): compares short and long Bollinger Band expansion. */
export const bbTrend: IndicatorTemplate<SingleResult> = {
  name: 'BBTREND',
  shortName: 'BBTrend',
  calcParams: [20, 50, 2],
  precision: 4,
  figures: [
    {
      key: 'value',
      title: 'BBTrend: ',
      type: 'bar',
      baseValue: 0,
      styles: data => {
        const cur = data.current.indicatorData?.value ?? 0
        const prev = data.prev.indicatorData?.value ?? 0
        if (cur >= 0) return { style: 'fill', color: cur >= prev ? '#26a69a' : 'rgba(38,166,154,0.45)' }
        return { style: 'fill', color: cur <= prev ? '#ef5350' : 'rgba(239,83,80,0.45)' }
      }
    }
  ],
  calc: (dataList, indicator) => {
    const shortLen = positiveInt(indicator.calcParams[0], 20)
    const longLen = positiveInt(indicator.calcParams[1], 50)
    const mult = positiveNumber(indicator.calcParams[2], 2)
    const closes = dataList.map(b => b.close)
    const sMid = simpleMovingAverage(closes, shortLen)
    const sDev = rollingStdDev(closes, shortLen)
    const lMid = simpleMovingAverage(closes, longLen)
    const lDev = rollingStdDev(closes, longLen)
    return dataList.map((_, i) => {
      if (sMid[i] === undefined || sDev[i] === undefined || lMid[i] === undefined || lDev[i] === undefined || sMid[i] === 0) {
        return {}
      }
      const sUp = sMid[i]! + mult * sDev[i]!
      const sDn = sMid[i]! - mult * sDev[i]!
      const lUp = lMid[i]! + mult * lDev[i]!
      const lDn = lMid[i]! - mult * lDev[i]!
      return { value: (Math.abs(sDn - lDn) - Math.abs(sUp - lUp)) / sMid[i]! * 100 }
    })
  }
}

/** Price Momentum Oscillator (DecisionPoint double-smoothed ROC + signal line). */
export const priceMomentumOscillator: IndicatorTemplate<PmoResult> = {
  name: 'PMO',
  shortName: 'PMO',
  calcParams: [35, 20, 10],
  precision: 4,
  figures: [
    { key: 'pmo', title: 'PMO: ', type: 'line', styles: () => ({ color: '#26a69a' }) },
    { key: 'signal', title: 'Signal: ', type: 'line', styles: () => ({ color: '#ef5350' }) }
  ],
  calc: (dataList, indicator) => {
    const len1 = positiveInt(indicator.calcParams[0], 35)
    const len2 = positiveInt(indicator.calcParams[1], 20)
    const sigLen = positiveInt(indicator.calcParams[2], 10)
    const roc1: Value[] = dataList.map((bar, i) => {
      if (i === 0 || dataList[i - 1].close === 0) return undefined
      return (bar.close / dataList[i - 1].close - 1) * 100
    })
    const smooth1 = optionalEma(roc1, len1).map(v => (v === undefined ? undefined : v * 10))
    const pmo = optionalEma(smooth1, len2)
    const signal = optionalEma(pmo, sigLen)
    return dataList.map((_, i) => ({
      ...(pmo[i] !== undefined ? { pmo: pmo[i] } : {}),
      ...(signal[i] !== undefined ? { signal: signal[i] } : {})
    }))
  }
}

/** Percentage Volume Oscillator: (EMA(vol, fast) - EMA(vol, slow)) / EMA(vol, slow) × 100. */
export const percentageVolumeOscillator: IndicatorTemplate<PvoResult> = {
  name: 'PVO',
  shortName: 'PVO',
  calcParams: [12, 26, 9],
  precision: 2,
  figures: [
    {
      key: 'hist',
      title: 'Hist: ',
      type: 'bar',
      baseValue: 0,
      styles: data => ({
        style: 'fill',
        color: (data.current.indicatorData?.hist ?? 0) >= 0 ? 'rgba(38,166,154,0.6)' : 'rgba(239,83,80,0.6)'
      })
    },
    { key: 'pvo', title: 'PVO: ', type: 'line', styles: () => ({ color: '#bfb48f' }) },
    { key: 'signal', title: 'Signal: ', type: 'line', styles: () => ({ color: '#904e55' }) }
  ],
  calc: (dataList, indicator) => {
    const fast = positiveInt(indicator.calcParams[0], 12)
    const slow = positiveInt(indicator.calcParams[1], 26)
    const sig = positiveInt(indicator.calcParams[2], 9)
    const vols = dataList.map(b => b.volume ?? 0)
    const fastEma = optionalEma(vols, fast)
    const slowEma = optionalEma(vols, slow)
    const pvo: Value[] = dataList.map((_, i) =>
      fastEma[i] !== undefined && slowEma[i] !== undefined && slowEma[i] !== 0
        ? ((fastEma[i]! - slowEma[i]!) / slowEma[i]!) * 100
        : undefined
    )
    const signal = optionalEma(pvo, sig)
    return dataList.map((_, i) => {
      const p = pvo[i]
      const s = signal[i]
      return {
        ...(p !== undefined ? { pvo: p } : {}),
        ...(s !== undefined ? { signal: s } : {}),
        ...(p !== undefined && s !== undefined ? { hist: p - s } : {})
      }
    })
  }
}

/** Relative Volume (RVOL): current bar volume divided by its N-bar average. */
export const relativeVolume: IndicatorTemplate<SingleResult> = {
  name: 'RVOL',
  shortName: 'Relative Volume',
  calcParams: [20],
  precision: 2,
  minValue: 0,
  figures: [
    {
      key: 'value',
      title: 'RVOL: ',
      type: 'bar',
      baseValue: 0,
      styles: data => {
        const v = data.current.indicatorData?.value ?? 0
        return { style: 'fill', color: v >= 1.5 ? '#bfb48f' : v >= 1 ? 'rgba(191,180,143,0.55)' : 'rgba(86,78,88,0.65)' }
      }
    }
  ],
  calc: (dataList, indicator) => {
    const period = positiveInt(indicator.calcParams[0], 20)
    const vols = dataList.map(b => b.volume ?? 0)
    const avg = simpleMovingAverage(vols, period)
    return dataList.map((_, i) => {
      const a = avg[i]
      if (a === undefined || a === 0) return {}
      return { value: vols[i] / a }
    })
  },
  draw: guideLines([1, 2])
}

/** Average Daily Range (SMA of bar High - Low). */
export const averageDailyRange: IndicatorTemplate<SingleResult> = {
  name: 'ADR',
  shortName: 'Avg Daily Range',
  calcParams: [14],
  precision: 2,
  minValue: 0,
  figures: [{ key: 'value', title: 'ADR: ', type: 'line', styles: () => ({ color: '#bfb48f' }) }],
  calc: (dataList, indicator) => {
    const period = positiveInt(indicator.calcParams[0], 14)
    const ranges = dataList.map(b => b.high - b.low)
    return simpleMovingAverage(ranges, period).map(v => (v === undefined ? {} : { value: v }))
  }
}

/** Negative Volume Index (tracks price changes on decreasing-volume bars). */
export const negativeVolumeIndex: IndicatorTemplate<SingleResult> = {
  name: 'NVI',
  shortName: 'Neg Volume Index',
  calcParams: [],
  precision: 2,
  figures: [{ key: 'value', title: 'NVI: ', type: 'line', styles: () => ({ color: '#26a69a' }) }],
  calc: dataList => {
    let nvi = 1000
    return dataList.map((bar, i) => {
      if (i > 0) {
        const prev = dataList[i - 1]
        if ((bar.volume ?? 0) < (prev.volume ?? 0) && prev.close !== 0) {
          nvi += nvi * ((bar.close - prev.close) / prev.close)
        }
      }
      return { value: nvi }
    })
  }
}

/** Positive Volume Index (tracks price changes on increasing-volume bars). */
export const positiveVolumeIndex: IndicatorTemplate<SingleResult> = {
  name: 'PVI',
  shortName: 'Pos Volume Index',
  calcParams: [],
  precision: 2,
  figures: [{ key: 'value', title: 'PVI: ', type: 'line', styles: () => ({ color: '#ef5350' }) }],
  calc: dataList => {
    let pvi = 1000
    return dataList.map((bar, i) => {
      if (i > 0) {
        const prev = dataList[i - 1]
        if ((bar.volume ?? 0) > (prev.volume ?? 0) && prev.close !== 0) {
          pvi += pvi * ((bar.close - prev.close) / prev.close)
        }
      }
      return { value: pvi }
    })
  }
}

const eighthWaveIndicators: IndicatorTemplate<any>[] = [
  guppyMultipleMovingAverage,
  timeWeightedAveragePrice,
  vwapBands,
  pivotPointsHighLow,
  standardErrorBands,
  fairValueGaps,
  squeezeMomentum,
  rsiDivergence,
  bullBearPower,
  balanceOfPower,
  acceleratorOscillator,
  bbTrend,
  priceMomentumOscillator,
  percentageVolumeOscillator,
  relativeVolume,
  averageDailyRange,
  negativeVolumeIndex,
  positiveVolumeIndex
]

export default eighthWaveIndicators
