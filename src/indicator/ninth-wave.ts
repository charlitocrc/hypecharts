import type { IndicatorTemplate } from 'klinecharts'
import {
  closes, guideLines, highs, ind, lows, optionalEma, positiveInt, positiveNumber,
  rollingExtrema, rollingLeastSquares, rsiSeries, simpleMovingAverage, vols, type Value
} from './math'

const RIBBON_PERIODS = [10, 20, 30, 40, 50, 60]
const RIBBON_COLORS = ['#26a69a', '#4db6ac', '#80cbc4', '#ffb74d', '#ff8a65', '#ef5350']

export const movingAverageRibbon = ind<Record<string, number | undefined>>('MA_RIBBON', {
  shortName: 'MA Ribbon', price: true, params: RIBBON_PERIODS,
  figures: RIBBON_PERIODS.map((p, i) => [`ema${i + 1}`, `EMA${p}: `, RIBBON_COLORS[i]]),
  calc: (data, { calcParams }) => {
    const c = closes(data)
    const ps = (calcParams.length ? calcParams : RIBBON_PERIODS).map((p, i) => positiveInt(p, RIBBON_PERIODS[i] ?? 20))
    const series = ps.map(p => optionalEma(c, p))
    return data.map((_, i) => {
      const row: Record<string, number | undefined> = {}
      for (let k = 0; k < ps.length; k++) if (series[k][i] !== undefined) row[`ema${k + 1}`] = series[k][i]
      return row
    })
  }
})

export const movingAverageHamming = ind('MA_HAMMING', {
  shortName: 'MA Hamming', price: true, params: [9],
  figures: [['value', 'Hamming: ', '#2962ff']],
  calc: (data, { calcParams }) => {
    const n = positiveInt(calcParams[0], 9)
    const c = closes(data)
    const weights = n === 1
      ? [1]
      : Array.from({ length: n }, (_, k) => 0.54 - 0.46 * Math.cos((2 * Math.PI * k) / (n - 1)))
    const wSum = weights.reduce((a, b) => a + b, 0)
    return data.map((_, i) => {
      if (i < n - 1) return {}
      let acc = 0
      for (let k = 0; k < n; k++) acc += c[i - n + 1 + k] * weights[k]
      return { value: acc / wSum }
    })
  }
})

export const movingAverageChannel = ind('MA_CHANNEL', {
  shortName: 'MA Channel', price: true, params: [20],
  figures: [
    ['upper', 'Upper: ', '#26a69a'],
    ['middle', 'Mid: ', '#787b86'],
    ['lower', 'Lower: ', '#ef5350']
  ],
  calc: (data, { calcParams }) => {
    const n = positiveInt(calcParams[0], 20)
    const hi = simpleMovingAverage(highs(data), n)
    const lo = simpleMovingAverage(lows(data), n)
    return data.map((_, i) =>
      hi[i] === undefined || lo[i] === undefined
        ? {}
        : { upper: hi[i], middle: (hi[i]! + lo[i]!) / 2, lower: lo[i] }
    )
  }
})

export const majorityRule = ind('MAJORITY_RULE', {
  shortName: 'Majority Rule', params: [14], precision: 2,
  figures: [['value', 'MR: ', '#2962ff']],
  draw: guideLines([50]),
  calc: (data, { calcParams }) => {
    const n = positiveInt(calcParams[0], 14)
    const c = closes(data)
    const up = c.map((v, i) => (i > 0 && v > c[i - 1] ? 1 : 0))
    let sum = 0
    return data.map((_, i) => {
      sum += up[i]
      if (i >= n) sum -= up[i - n]
      return i < n ? {} : { value: (sum / n) * 100 }
    })
  }
})

const chopZoneColor = (angle: number): string => {
  if (angle >= 5) return '#26c6da'
  if (angle >= 3.57) return '#2e7d32'
  if (angle >= 2.14) return '#66bb6a'
  if (angle >= 0.71) return '#a5d6a7'
  if (angle <= -5) return '#b71c1c'
  if (angle <= -3.57) return '#e53935'
  if (angle <= -2.14) return '#ef5350'
  if (angle <= -0.71) return '#ef9a9a'
  return '#fdd835'
}

export const chopZone = ind<{ value?: number; angle?: number }>('CHOP_ZONE', {
  shortName: 'Chop Zone', params: [30, 34], precision: 2,
  figures: [{
    key: 'value', title: 'Chop: ', type: 'bar', baseValue: 0,
    styles: ({ current }: any) => ({
      style: 'fill',
      color: chopZoneColor(((current.indicatorData as any)?.angle as number) ?? 0)
    })
  }],
  calc: (data, { calcParams }) => {
    const rangeLen = positiveInt(calcParams[0], 30)
    const emaLen = positiveInt(calcParams[1], 34)
    const ema = optionalEma(closes(data), emaLen)
    const hi = rollingExtrema(highs(data), rangeLen, 'max')
    const lo = rollingExtrema(lows(data), rangeLen, 'min')
    return data.map((_, i) => {
      if (i === 0 || ema[i] === undefined || ema[i - 1] === undefined || hi[i] === undefined || lo[i] === undefined) return {}
      const span = hi[i]! - lo[i]!
      if (span <= 0) return { value: 1, angle: 0 }
      const yDiff = (ema[i]! - ema[i - 1]!) / (span / 100)
      const angle = (Math.atan(yDiff) * 180) / Math.PI
      return { value: 1, angle }
    })
  }
})

const rankValues = (arr: number[]): number[] => {
  const indexed = arr.map((v, idx) => ({ v, idx })).sort((a, b) => a.v - b.v)
  const ranks = new Array<number>(arr.length)
  for (let i = 0; i < indexed.length;) {
    let j = i
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++
    const avgRank = (i + j) / 2 + 1
    for (let k = i; k <= j; k++) ranks[indexed[k].idx] = avgRank
    i = j + 1
  }
  return ranks
}

export const rankCorrelationIndex = ind('RCI', {
  shortName: 'RCI', params: [9], precision: 2,
  figures: [['value', 'RCI: ', '#2962ff']],
  draw: guideLines([80, 0, -80]),
  calc: (data, { calcParams }) => {
    const n = Math.max(2, positiveInt(calcParams[0], 9))
    const c = closes(data)
    const denom = n * (n * n - 1)
    return data.map((_, i) => {
      if (i < n - 1) return {}
      const slice = c.slice(i - n + 1, i + 1)
      const pRanks = rankValues(slice)
      let d2 = 0
      for (let k = 0; k < n; k++) {
        const diff = (k + 1) - pRanks[k]
        d2 += diff * diff
      }
      return { value: (1 - (6 * d2) / denom) * 100 }
    })
  }
})

export const trendStrengthIndex = ind('TREND_STRENGTH', {
  shortName: 'Trend Strength', params: [14], precision: 3,
  figures: [['value', 'TSI: ', '#26a69a']],
  draw: guideLines([0]),
  calc: (data, { calcParams }) => {
    const n = Math.max(2, positiveInt(calcParams[0], 14))
    const c = closes(data)
    const meanX = (n - 1) / 2
    let varX = 0
    for (let k = 0; k < n; k++) varX += (k - meanX) ** 2
    return data.map((_, i) => {
      if (i < n - 1) return {}
      let sumY = 0
      for (let k = 0; k < n; k++) sumY += c[i - n + 1 + k]
      const meanY = sumY / n
      let cov = 0, varY = 0
      for (let k = 0; k < n; k++) {
        const dy = c[i - n + 1 + k] - meanY
        cov += (k - meanX) * dy
        varY += dy * dy
      }
      const den = Math.sqrt(varX * varY)
      return { value: den === 0 ? 0 : cov / den }
    })
  }
})

export const standardError = ind('STD_ERR', {
  shortName: 'Std Error', params: [21], precision: 4,
  figures: [['value', 'SE: ', '#ff9800']],
  calc: (data, { calcParams }) => {
    const n = Math.max(3, positiveInt(calcParams[0], 21))
    const c = closes(data)
    const fits = rollingLeastSquares(c, n)
    return data.map((_, i) => {
      const f = fits[i]
      if (f?.value === undefined || f.slope === undefined) return {}
      let ss = 0
      for (let k = 0; k < n; k++) {
        const pred = f.value - f.slope * (n - 1 - k)
        const r = c[i - n + 1 + k] - pred
        ss += r * r
      }
      return { value: Math.sqrt(ss / (n - 2)) }
    })
  }
})

export const accumulativeSwingIndex = ind('ASI', {
  shortName: 'ASI', params: [10], precision: 2,
  figures: [['value', 'ASI: ', '#2962ff']],
  draw: guideLines([0]),
  calc: (data, { calcParams }) => {
    const limit = positiveNumber(calcParams[0], 10)
    let asi = 0
    return data.map((b, i) => {
      if (i === 0) return { value: 0 }
      const p = data[i - 1]
      const hpc = Math.abs(b.high - p.close)
      const lpc = Math.abs(b.low - p.close)
      const hl = b.high - b.low
      const pco = Math.abs(p.close - p.open)
      const k = Math.max(hpc, lpc)
      let r = 0
      if (hpc >= lpc && hpc >= hl) r = hpc - 0.5 * lpc + 0.25 * pco
      else if (lpc >= hpc && lpc >= hl) r = lpc - 0.5 * hpc + 0.25 * pco
      else r = hl + 0.25 * pco
      const num = (b.close - p.close) + 0.5 * (b.close - b.open) + 0.25 * (p.close - p.open)
      const si = r > 0 ? 50 * (num / r) * (k / limit) : 0
      asi += si
      return { value: asi }
    })
  }
})

const cciSeries = (data: { high: number; low: number; close: number }[], n: number): Value[] => {
  const tp = data.map(b => (b.high + b.low + b.close) / 3)
  const sma = simpleMovingAverage(tp, n)
  return data.map((_, i) => {
    if (i < n - 1 || sma[i] === undefined) return undefined
    const m = sma[i]!
    let md = 0
    for (let k = 0; k < n; k++) md += Math.abs(tp[i - k] - m)
    md /= n
    return md === 0 ? 0 : (tp[i] - m) / (0.015 * md)
  })
}

export const woodiesCci = ind<{ hist?: number; cci?: number; turbo?: number }>('WOODIES_CCI', {
  shortName: 'Woodies CCI', params: [14, 6], precision: 2,
  figures: [
    {
      key: 'hist', title: 'Hist: ', type: 'bar', baseValue: 0,
      styles: ({ current }: any) => ({
        style: 'fill',
        color: ((current.indicatorData as any)?.hist ?? 0) >= 0 ? 'rgba(38,166,154,0.65)' : 'rgba(239,83,80,0.65)'
      })
    },
    ['cci', 'CCI: ', '#2962ff'],
    ['turbo', 'Turbo: ', '#ff9800']
  ],
  draw: guideLines([100, 0, -100]),
  calc: (data, { calcParams }) => {
    const trendLen = positiveInt(calcParams[0], 14)
    const turboLen = positiveInt(calcParams[1], 6)
    const trend = cciSeries(data, trendLen)
    const turbo = cciSeries(data, turboLen)
    return data.map((_, i) => ({
      ...(trend[i] !== undefined ? { hist: trend[i], cci: trend[i] } : {}),
      ...(turbo[i] !== undefined ? { turbo: turbo[i] } : {})
    }))
  }
})

const rocSeries = (c: number[], n: number): Value[] =>
  c.map((v, i) => (i < n || c[i - n] === 0 ? undefined : ((v - c[i - n]) / c[i - n]) * 100))

const optSma = (vals: Value[], n: number): Value[] => {
  let sum = 0, cnt = 0
  return vals.map((v, i) => {
    if (v !== undefined) { sum += v; cnt++ }
    if (i >= n && vals[i - n] !== undefined) { sum -= vals[i - n]!; cnt-- }
    return cnt === n ? sum / n : undefined
  })
}

export const pringSpecialK = ind('SPECIAL_K', {
  shortName: 'Special K', params: [9], precision: 2,
  figures: [
    ['value', 'Special K: ', '#2962ff'],
    ['signal', 'Signal: ', '#ff9800']
  ],
  draw: guideLines([0]),
  calc: (data, { calcParams }) => {
    const sigLen = positiveInt(calcParams[0], 9)
    const c = closes(data)
    const comps: Array<[number, number, number]> = [
      [10, 10, 1], [15, 10, 2], [20, 10, 3], [30, 15, 4],
      [40, 50, 1], [65, 65, 2], [75, 75, 3], [100, 100, 4]
    ]
    const smoothed = comps.map(([r, s, w]) => ({ w, arr: optSma(rocSeries(c, r), s) }))
    const sk: Value[] = data.map((_, i) => {
      let acc = 0, any = false
      for (const { w, arr } of smoothed) {
        if (arr[i] !== undefined) { acc += arr[i]! * w; any = true }
      }
      return any ? acc : undefined
    })
    const sig = optSma(sk, sigLen)
    return data.map((_, i) => ({
      ...(sk[i] !== undefined ? { value: sk[i] } : {}),
      ...(sig[i] !== undefined ? { signal: sig[i] } : {})
    }))
  }
})

export const performance = ind('PERFORMANCE', {
  shortName: 'Performance %', precision: 2,
  figures: [['value', 'Perf %: ', '#2962ff']],
  draw: guideLines([0]),
  calc: data => {
    const base = data[0]?.close
    if (!base) return data.map(() => ({}))
    return data.map(b => ({ value: ((b.close - base) / base) * 100 }))
  }
})

export const technicalRatings = ind<{ value?: number }>('TECH_RATINGS', {
  shortName: 'Tech Ratings', params: [14], precision: 2,
  figures: [{
    key: 'value', title: 'Rating: ', type: 'bar', baseValue: 0,
    styles: ({ current }: any) => {
      const v = (current.indicatorData as any)?.value ?? 0
      return { style: 'fill', color: v >= 0.1 ? '#26a69a' : v <= -0.1 ? '#ef5350' : '#787b86' }
    }
  }],
  draw: guideLines([0.5, 0, -0.5]),
  calc: (data, { calcParams }) => {
    const rsiLen = positiveInt(calcParams[0], 14)
    const c = closes(data)
    const e10 = optionalEma(c, 10)
    const e20 = optionalEma(c, 20)
    const e50 = optionalEma(c, 50)
    const rsi = rsiSeries(c, rsiLen)
    const e12 = optionalEma(c, 12)
    const e26 = optionalEma(c, 26)
    const macd: Value[] = c.map((_, i) => e12[i] !== undefined && e26[i] !== undefined ? e12[i]! - e26[i]! : undefined)
    const macdSig = optionalEma(macd, 9)
    return data.map((_, i) => {
      let score = 0, votes = 0
      for (const ma of [e10[i], e20[i], e50[i]]) {
        if (ma !== undefined) { score += c[i] > ma ? 1 : c[i] < ma ? -1 : 0; votes++ }
      }
      if (rsi[i] !== undefined) { score += rsi[i]! < 30 ? 1 : rsi[i]! > 70 ? -1 : 0; votes++ }
      if (macd[i] !== undefined && macdSig[i] !== undefined) {
        score += macd[i]! > macdSig[i]! ? 1 : macd[i]! < macdSig[i]! ? -1 : 0; votes++
      }
      if (i >= 10) { score += c[i] > c[i - 10] ? 1 : c[i] < c[i - 10] ? -1 : 0; votes++ }
      return votes === 0 ? {} : { value: score / votes }
    })
  }
})

export const cumulativeVolumeDelta = ind<{ delta?: number; cvd?: number }>('CVD', {
  shortName: 'CVD (OHLCV)', precision: 2,
  figures: [
    {
      key: 'delta', title: 'Delta: ', type: 'bar', baseValue: 0,
      styles: ({ current }: any) => ({
        style: 'fill',
        color: ((current.indicatorData as any)?.delta ?? 0) >= 0 ? 'rgba(38,166,154,0.55)' : 'rgba(239,83,80,0.55)'
      })
    },
    ['cvd', 'CVD: ', '#2962ff']
  ],
  draw: guideLines([0]),
  calc: data => {
    const v = vols(data)
    let cum = 0
    return data.map((b, i) => {
      const vol = v[i] ?? 0
      const span = b.high - b.low
      const delta = span > 0 ? vol * ((2 * b.close - b.high - b.low) / span) : (b.close >= b.open ? vol : -vol)
      cum += delta
      return { delta, cvd: cum }
    })
  }
})

export const ninthWaveIndicators: IndicatorTemplate[] = [
  movingAverageRibbon,
  movingAverageHamming,
  movingAverageChannel,
  majorityRule,
  chopZone,
  rankCorrelationIndex,
  trendStrengthIndex,
  standardError,
  accumulativeSwingIndex,
  woodiesCci,
  pringSpecialK,
  performance,
  technicalRatings,
  cumulativeVolumeDelta
]
