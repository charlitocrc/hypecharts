import type { IndicatorFigure, IndicatorTemplate } from 'klinecharts'
import {
  barColor, closes, DAY, guideLines, highs, hl2, ind, lows, optionalEma,
  positiveInt, positiveNumber, rollingExtrema, rollingLeastSquares,
  rollingStdDev, rsiSeries, simpleMovingAverage, toSingle, trueRange, vols, type Value
} from './math'

interface FvgZone { start: number; end: number; top: number; bottom: number; bullish: boolean }
interface FvgResult { zones?: FvgZone[] }
interface PivotHlResult { high?: number; low?: number }
interface RsiDivResult { rsi?: number; div?: 'bull' | 'bear'; prevIndex?: number; prevRsi?: number }

const GMMA_PERIODS = [3, 5, 8, 10, 12, 15, 30, 35, 40, 45, 50, 60]

const momBarStyle = (key: string): IndicatorFigure<any>['styles'] => ({ current, prev }) => {
  const c = (current.indicatorData as any)?.[key] ?? 0, p = (prev.indicatorData as any)?.[key] ?? 0
  return {
    style: 'fill',
    color: c >= 0 ? (c >= p ? '#26a69a' : 'rgba(38,166,154,0.45)') : (c <= p ? '#ef5350' : 'rgba(239,83,80,0.45)')
  }
}

export const guppyMultipleMovingAverage = ind<Record<string, number | undefined>>('GMMA', {
  price: true, params: GMMA_PERIODS,
  figures: GMMA_PERIODS.map((p, i) => [`ema${i + 1}`, `EMA${p}: `, i < 6 ? '#26a69a' : '#ef5350']),
  calc: (data, { calcParams }) => {
    const c = closes(data)
    const ps = (calcParams.length ? calcParams : GMMA_PERIODS).map((p, i) => positiveInt(p, GMMA_PERIODS[i] ?? 20))
    const series = ps.map(p => optionalEma(c, p))
    return data.map((_, i) => {
      const row: Record<string, number | undefined> = {}
      for (let k = 0; k < ps.length; k++) if (series[k][i] !== undefined) row[`ema${k + 1}`] = series[k][i]
      return row
    })
  }
})

export const timeWeightedAveragePrice = ind('TWAP', {
  price: true, figures: [['value', 'TWAP: ', '#bfb48f']],
  calc: data => {
    let day = -1, sum = 0, cnt = 0
    return data.map(b => {
      const d = Math.floor(b.timestamp / DAY)
      if (d !== day) { day = d; sum = 0; cnt = 0 }
      sum += (b.open + b.high + b.low + b.close) / 4
      return { value: sum / ++cnt }
    })
  }
})

export const vwapBands = ind('VWAPBANDS', {
  shortName: 'VWAP Bands', price: true, params: [1, 2],
  figures: [
    ['up2', '+2σ: ', 'rgba(191,180,143,0.45)'], ['up1', '+1σ: ', 'rgba(191,180,143,0.75)'],
    ['vwap', 'VWAP: ', '#bfb48f'],
    ['dn1', '-1σ: ', 'rgba(191,180,143,0.75)'], ['dn2', '-2σ: ', 'rgba(191,180,143,0.45)']
  ],
  calc: (data, { calcParams }) => {
    const m1 = positiveNumber(calcParams[0], 1), m2 = positiveNumber(calcParams[1], 2)
    let day = -1, pv = 0, v = 0, p2v = 0
    return data.map(b => {
      const d = Math.floor(b.timestamp / DAY)
      if (d !== day) { day = d; pv = 0; v = 0; p2v = 0 }
      const tp = (b.high + b.low + b.close) / 3, vol = Math.max(0, b.volume ?? 0)
      pv += tp * vol; v += vol; p2v += tp * tp * vol
      if (v === 0) return { vwap: tp, up1: tp, dn1: tp, up2: tp, dn2: tp }
      const vwap = pv / v, sd = Math.sqrt(Math.max(0, p2v / v - vwap * vwap))
      return { vwap, up1: vwap + m1 * sd, dn1: vwap - m1 * sd, up2: vwap + m2 * sd, dn2: vwap - m2 * sd }
    })
  }
})

export const pivotPointsHighLow = ind<PivotHlResult>('PIVOTHL', {
  shortName: 'Pivot High/Low', price: true, params: [10, 10], figures: [],
  calc: (data, { calcParams }) => {
    const l = positiveInt(calcParams[0], 10), r = positiveInt(calcParams[1], 10), n = data.length
    const out: PivotHlResult[] = Array.from({ length: n }, () => ({}))
    for (let i = l; i < n - r; i++) {
      let hi = true, lo = true
      for (let k = i - l; k <= i + r; k++) {
        if (k === i) continue
        if (data[k].high >= data[i].high) hi = false
        if (data[k].low <= data[i].low) lo = false
        if (!hi && !lo) break
      }
      if (hi) out[i].high = data[i].high
      if (lo) out[i].low = data[i].low
    }
    return out
  },
  draw: ({ ctx, indicator, visibleRange, xAxis, yAxis }) => {
    const res = indicator.result as PivotHlResult[]
    ctx.save()
    ctx.font = '600 10px "SF Mono", ui-monospace, Menlo, monospace'
    ctx.textAlign = 'center'
    for (let i = Math.max(0, Math.floor(visibleRange.from)), to = Math.min(res.length - 1, Math.ceil(visibleRange.to)); i <= to; i++) {
      const row = res[i]
      if (!row) continue
      const x = xAxis.convertToPixel(i)
      if (row.high !== undefined) { ctx.fillStyle = '#bfb48f'; ctx.fillText(`H ${row.high.toFixed(indicator.precision)}`, x, yAxis.convertToPixel(row.high) - 6) }
      if (row.low !== undefined) { ctx.fillStyle = '#904e55'; ctx.fillText(`L ${row.low.toFixed(indicator.precision)}`, x, yAxis.convertToPixel(row.low) + 14) }
    }
    ctx.restore()
    return true
  }
})

export const standardErrorBands = ind('SEB', {
  shortName: 'Std Error Bands', price: true, params: [21, 2],
  figures: [['up', 'UP: '], ['mid', 'MID: '], ['dn', 'DN: ']],
  calc: (data, { calcParams }) => {
    const p = Math.max(3, positiveInt(calcParams[0], 21)), m = positiveNumber(calcParams[1], 2)
    const c = closes(data), fits = rollingLeastSquares(c, p)
    return data.map((_, i) => {
      const f = fits[i]
      if (f?.value === undefined || f.slope === undefined || i < p - 1) return {}
      const ic = f.value - f.slope * (p - 1)
      let sq = 0
      for (let k = 0; k < p; k++) { const e = c[i - (p - 1) + k] - (ic + f.slope * k); sq += e * e }
      const se = Math.sqrt(sq / Math.max(1, p - 2))
      return { mid: f.value, up: f.value + m * se, dn: f.value - m * se }
    })
  }
})

export const fairValueGaps = ind<FvgResult>('FVG', {
  shortName: 'Fair Value Gaps', price: true, params: [0, 30], figures: [],
  calc: (data, { calcParams }) => {
    const minPct = Math.max(0, Number(calcParams[0]) || 0) / 100
    const maxZ = Math.min(100, positiveInt(calcParams[1], 30)), n = data.length
    const zones: FvgZone[] = []
    for (let i = 2; i < n; i++) {
      const a = data[i - 2], c = data[i]
      if (c.low > a.high && (c.low - a.high) / Math.max(1e-9, a.high) >= minPct) {
        let end = n - 1
        for (let k = i + 1; k < n; k++) if (data[k].low <= a.high) { end = k; break }
        zones.push({ start: i - 1, end, top: c.low, bottom: a.high, bullish: true })
      } else if (c.high < a.low && (a.low - c.high) / Math.max(1e-9, a.low) >= minPct) {
        let end = n - 1
        for (let k = i + 1; k < n; k++) if (data[k].high >= a.low) { end = k; break }
        zones.push({ start: i - 1, end, top: a.low, bottom: c.high, bullish: false })
      }
    }
    const rows: FvgResult[] = Array.from({ length: n }, () => ({}))
    if (n > 0) rows[n - 1] = { zones: zones.slice(-maxZ) }
    return rows
  },
  draw: ({ ctx, indicator, visibleRange, xAxis, yAxis }) => {
    const zones = (indicator.result as FvgResult[])[indicator.result.length - 1]?.zones
    if (!zones?.length) return true
    const from = Math.floor(visibleRange.from), to = Math.ceil(visibleRange.to)
    ctx.save()
    ctx.lineWidth = 1
    for (const z of zones) {
      if (z.end < from || z.start > to) continue
      const x1 = xAxis.convertToPixel(z.start), w = Math.max(2, xAxis.convertToPixel(z.end) - x1)
      const y1 = yAxis.convertToPixel(z.top), y2 = yAxis.convertToPixel(z.bottom)
      const top = Math.min(y1, y2), h = Math.max(1, Math.abs(y2 - y1))
      ctx.fillStyle = z.bullish ? 'rgba(38, 166, 154, 0.16)' : 'rgba(239, 83, 80, 0.16)'
      ctx.strokeStyle = z.bullish ? 'rgba(38, 166, 154, 0.5)' : 'rgba(239, 83, 80, 0.5)'
      ctx.fillRect(x1, top, w, h)
      ctx.strokeRect(x1, top, w, h)
    }
    ctx.restore()
    return true
  }
})

export const squeezeMomentum = ind('SQZMOM', {
  shortName: 'Squeeze Momentum', params: [20, 2, 20, 1.5], precision: 4,
  figures: [
    { key: 'mom', title: 'MOM: ', type: 'bar', baseValue: 0, styles: momBarStyle('mom') },
    { key: 'squeeze', title: 'SQZ: ', type: 'circle', styles: ({ current }: any) => ({ style: 'fill', color: current.indicatorData?.sqzOn ? '#ef5350' : '#26a69a' }) }
  ],
  calc: (data, { calcParams }) => {
    const bbLen = positiveInt(calcParams[0], 20), bbM = positiveNumber(calcParams[1], 2)
    const kcLen = positiveInt(calcParams[2], 20), kcM = positiveNumber(calcParams[3], 1.5)
    const c = closes(data), bbB = simpleMovingAverage(c, bbLen), bbD = rollingStdDev(c, bbLen)
    const kcMa = simpleMovingAverage(c, kcLen), trMa = simpleMovingAverage(trueRange(data), kcLen)
    const hi = rollingExtrema(highs(data), kcLen, 'max'), lo = rollingExtrema(lows(data), kcLen, 'min')
    const momFits = rollingLeastSquares(data.map((b, i) => hi[i] === undefined || lo[i] === undefined || kcMa[i] === undefined ? 0 : b.close - ((hi[i]! + lo[i]!) / 2 + kcMa[i]!) / 2), kcLen)
    return data.map((_, i) => {
      const b = bbB[i], d = bbD[i], k = kcMa[i], r = trMa[i], mom = momFits[i]?.value
      if (b === undefined || d === undefined || k === undefined || r === undefined || mom === undefined) return {}
      return { mom, squeeze: 0, sqzOn: b - bbM * d > k - kcM * r && b + bbM * d < k + kcM * r }
    })
  }
})

export const rsiDivergence = ind<RsiDivResult>('RSIDIV', {
  shortName: 'RSI Divergence', params: [14, 5, 5], bounds: [0, 100],
  figures: [['rsi', 'RSI: ', '#bfb48f']],
  calc: (data, { calcParams }) => {
    const lbL = positiveInt(calcParams[1], 5), lbR = positiveInt(calcParams[2], 5)
    const rsi = rsiSeries(closes(data), positiveInt(calcParams[0], 14))
    const out: RsiDivResult[] = rsi.map(v => v === undefined ? {} : { rsi: v })
    let lastLo = -1, lastHi = -1
    for (let i = lbL; i < data.length - lbR; i++) {
      const r = rsi[i]
      if (r === undefined) continue
      let pLo = true, pHi = true
      for (let k = i - lbL; k <= i + lbR; k++) {
        if (k === i) continue
        const rk = rsi[k]
        if (rk === undefined) { pLo = pHi = false; break }
        if (rk <= r) pLo = false
        if (rk >= r) pHi = false
      }
      if (pLo) {
        if (lastLo >= 0 && i - lastLo <= 60 && data[i].low < data[lastLo].low && r > rsi[lastLo]!) {
          out[i] = { ...out[i], div: 'bull', prevIndex: lastLo, prevRsi: rsi[lastLo] }
        }
        lastLo = i
      }
      if (pHi) {
        if (lastHi >= 0 && i - lastHi <= 60 && data[i].high > data[lastHi].high && r < rsi[lastHi]!) {
          out[i] = { ...out[i], div: 'bear', prevIndex: lastHi, prevRsi: rsi[lastHi] }
        }
        lastHi = i
      }
    }
    return out
  },
  draw: params => {
    guideLines([70, 50, 30])(params)
    const { ctx, indicator, visibleRange, xAxis, yAxis } = params
    const res = indicator.result as RsiDivResult[]
    ctx.save()
    ctx.font = '700 10px "SF Mono", ui-monospace, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.lineWidth = 1.5
    for (let i = Math.max(0, Math.floor(visibleRange.from)), to = Math.min(res.length - 1, Math.ceil(visibleRange.to)); i <= to; i++) {
      const r = res[i]
      if (!r?.div || r.rsi === undefined || r.prevIndex === undefined || r.prevRsi === undefined) continue
      const x2 = xAxis.convertToPixel(i), y2 = yAxis.convertToPixel(r.rsi)
      const col = r.div === 'bull' ? '#26a69a' : '#ef5350'
      ctx.strokeStyle = ctx.fillStyle = col
      ctx.beginPath()
      ctx.moveTo(xAxis.convertToPixel(r.prevIndex), yAxis.convertToPixel(r.prevRsi))
      ctx.lineTo(x2, y2)
      ctx.stroke()
      ctx.fillText(r.div === 'bull' ? 'Bull' : 'Bear', x2, r.div === 'bull' ? y2 + 12 : y2 - 6)
    }
    ctx.restore()
    return false
  }
})

export const bullBearPower = ind('BBP', {
  shortName: 'Bull Bear Power', params: [13],
  figures: [
    { key: 'power', title: 'BBP: ', type: 'bar', baseValue: 0, styles: barColor('power', '#26a69a', '#ef5350') },
    ['bull', 'Bull: ', 'rgba(38,166,154,0.7)'], ['bear', 'Bear: ', 'rgba(239,83,80,0.7)']
  ],
  calc: (data, { calcParams }) => {
    const ema = optionalEma(closes(data), positiveInt(calcParams[0], 13))
    return data.map((b, i) => ema[i] === undefined ? {} : { bull: b.high - ema[i]!, bear: b.low - ema[i]!, power: b.high + b.low - 2 * ema[i]! })
  }
})

export const balanceOfPower = ind('BOP', {
  shortName: 'Balance of Power', params: [1], precision: 4, bounds: [-1, 1],
  figures: [{ key: 'value', title: 'BOP: ', type: 'bar', baseValue: 0, styles: barColor('value', '#26a69a', '#ef5350') }],
  calc: (data, { calcParams }) => {
    const sm = positiveInt(calcParams[0], 1)
    const raw: Value[] = data.map(b => b.high === b.low ? 0 : (b.close - b.open) / (b.high - b.low))
    return toSingle(sm > 1 ? simpleMovingAverage(raw, sm) : raw)
  }
})

export const acceleratorOscillator = ind('AC', {
  shortName: 'Accelerator Osc', params: [5, 34, 5], precision: 4,
  figures: [{ key: 'value', title: 'AC: ', type: 'bar', baseValue: 0, styles: ({ current, prev }: any) => ({ style: 'fill', color: (current.indicatorData?.value ?? 0) >= (prev.indicatorData?.value ?? 0) ? '#26a69a' : '#ef5350' }) }],
  calc: (data, { calcParams }) => {
    const m = hl2(data), f = simpleMovingAverage(m, positiveInt(calcParams[0], 5)), s = simpleMovingAverage(m, positiveInt(calcParams[1], 34))
    const ao: Value[] = data.map((_, i) => f[i] !== undefined && s[i] !== undefined ? f[i]! - s[i]! : undefined)
    const aoSma = simpleMovingAverage(ao, positiveInt(calcParams[2], 5))
    return data.map((_, i) => ao[i] !== undefined && aoSma[i] !== undefined ? { value: ao[i]! - aoSma[i]! } : {})
  }
})

export const bbTrend = ind('BBTREND', {
  shortName: 'BBTrend', params: [20, 50, 2], precision: 4,
  figures: [{ key: 'value', title: 'BBTrend: ', type: 'bar', baseValue: 0, styles: momBarStyle('value') }],
  calc: (data, { calcParams }) => {
    const sl = positiveInt(calcParams[0], 20), ll = positiveInt(calcParams[1], 50), m = positiveNumber(calcParams[2], 2)
    const c = closes(data), sM = simpleMovingAverage(c, sl), sD = rollingStdDev(c, sl), lM = simpleMovingAverage(c, ll), lD = rollingStdDev(c, ll)
    return data.map((_, i) => {
      if (!sM[i] || sD[i] === undefined || lM[i] === undefined || lD[i] === undefined) return {}
      return { value: (Math.abs((sM[i]! - m * sD[i]!) - (lM[i]! - m * lD[i]!)) - Math.abs((sM[i]! + m * sD[i]!) - (lM[i]! + m * lD[i]!))) / sM[i]! * 100 }
    })
  }
})

export const priceMomentumOscillator = ind('PMO', {
  params: [35, 20, 10], precision: 4,
  figures: [['pmo', 'PMO: ', '#26a69a'], ['signal', 'Signal: ', '#ef5350']],
  calc: (data, { calcParams }) => {
    const roc1: Value[] = data.map((b, i) => i === 0 || data[i - 1].close === 0 ? undefined : (b.close / data[i - 1].close - 1) * 100)
    const pmo = optionalEma(optionalEma(roc1, positiveInt(calcParams[0], 35)).map(v => v === undefined ? undefined : v * 10), positiveInt(calcParams[1], 20))
    const sig = optionalEma(pmo, positiveInt(calcParams[2], 10))
    return data.map((_, i) => ({ ...(pmo[i] !== undefined ? { pmo: pmo[i] } : {}), ...(sig[i] !== undefined ? { signal: sig[i] } : {}) }))
  }
})

export const percentageVolumeOscillator = ind('PVO', {
  params: [12, 26, 9],
  figures: [
    { key: 'hist', title: 'Hist: ', type: 'bar', baseValue: 0, styles: barColor('hist', 'rgba(38,166,154,0.6)', 'rgba(239,83,80,0.6)') },
    ['pvo', 'PVO: ', '#bfb48f'], ['signal', 'Signal: ', '#904e55']
  ],
  calc: (data, { calcParams }) => {
    const v = vols(data), f = optionalEma(v, positiveInt(calcParams[0], 12)), s = optionalEma(v, positiveInt(calcParams[1], 26))
    const pvo: Value[] = data.map((_, i) => f[i] !== undefined && s[i] ? (f[i]! - s[i]!) / s[i]! * 100 : undefined)
    const sig = optionalEma(pvo, positiveInt(calcParams[2], 9))
    return data.map((_, i) => ({
      ...(pvo[i] !== undefined ? { pvo: pvo[i] } : {}),
      ...(sig[i] !== undefined ? { signal: sig[i] } : {}),
      ...(pvo[i] !== undefined && sig[i] !== undefined ? { hist: pvo[i]! - sig[i]! } : {})
    }))
  }
})

export const relativeVolume = ind('RVOL', {
  shortName: 'Relative Volume', params: [20], minValue: 0, guides: [1, 2],
  figures: [{
    key: 'value', title: 'RVOL: ', type: 'bar', baseValue: 0,
    styles: ({ current }: any) => {
      const v = current.indicatorData?.value ?? 0
      return { style: 'fill', color: v >= 1.5 ? '#bfb48f' : v >= 1 ? 'rgba(191,180,143,0.55)' : 'rgba(86,78,88,0.65)' }
    }
  }],
  calc: (data, { calcParams }) => {
    const v = vols(data), avg = simpleMovingAverage(v, positiveInt(calcParams[0], 20))
    return data.map((_, i) => !avg[i] ? {} : { value: v[i] / avg[i]! })
  }
})

export const averageDailyRange = ind('ADR', {
  shortName: 'Avg Daily Range', params: [14], minValue: 0, figures: [['value', 'ADR: ', '#bfb48f']],
  calc: (data, { calcParams }) => toSingle(simpleMovingAverage(data.map(b => b.high - b.low), positiveInt(calcParams[0], 14)))
})

const volIndex = (name: 'NVI' | 'PVI', shortName: string, color: string, cmp: (a: number, b: number) => boolean) => ind(name, {
  shortName, figures: [['value', `${name}: `, color]],
  calc: data => {
    let val = 1000
    return data.map((b, i) => {
      if (i > 0 && cmp(b.volume ?? 0, data[i - 1].volume ?? 0) && data[i - 1].close !== 0) {
        val += val * ((b.close - data[i - 1].close) / data[i - 1].close)
      }
      return { value: val }
    })
  }
})

export const negativeVolumeIndex = volIndex('NVI', 'Neg Volume Index', '#26a69a', (a, b) => a < b)
export const positiveVolumeIndex = volIndex('PVI', 'Pos Volume Index', '#ef5350', (a, b) => a > b)

const eighthWaveIndicators: IndicatorTemplate<any>[] = [
  guppyMultipleMovingAverage, timeWeightedAveragePrice, vwapBands, pivotPointsHighLow,
  standardErrorBands, fairValueGaps, squeezeMomentum, rsiDivergence, bullBearPower,
  balanceOfPower, acceleratorOscillator, bbTrend, priceMomentumOscillator,
  percentageVolumeOscillator, relativeVolume, averageDailyRange, negativeVolumeIndex, positiveVolumeIndex
]
export default eighthWaveIndicators
