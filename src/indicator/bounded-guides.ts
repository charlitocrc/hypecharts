import type { IndicatorFigure, IndicatorTemplate } from 'klinecharts'
import { guideLines, positiveInt } from './math'

const ranged = (prefix: string, title: string, n: number): IndicatorFigure[] =>
  Array.from({ length: n }, (_, i) => ({ key: `${prefix}${i + 1}`, title: `${title}${i + 1}: `, type: 'line' }))

export const rsi: IndicatorTemplate<Record<string, number>> = {
  name: 'RSI', shortName: 'RSI', calcParams: [6, 12, 24],
  figures: ranged('rsi', 'RSI', 3),
  regenerateFigures: params => ranged('rsi', 'RSI', params.length),
  calc: (data, { calcParams }) => {
    const ps = calcParams.map(p => positiveInt(p, 6)), gains: number[] = [], losses: number[] = []
    return data.map((b, i) => {
      const row: Record<string, number> = {}, ch = b.close - (data[i - 1] ?? b).close
      ps.forEach((p, s) => {
        if (ch > 0) gains[s] = (gains[s] ?? 0) + ch
        else losses[s] = (losses[s] ?? 0) + Math.abs(ch)
        if (i >= p - 1) {
          row[`rsi${s + 1}`] = losses[s] === 0 ? 0 : 100 - 100 / (1 + gains[s] / losses[s])
          const ago = data[i - (p - 1)], agoCh = ago.close - (data[i - p] ?? ago).close
          if (agoCh > 0) gains[s] -= agoCh
          else losses[s] -= Math.abs(agoCh)
        }
      })
      return row
    })
  },
  draw: guideLines([20, 80])
}

export const wr: IndicatorTemplate<Record<string, number>> = {
  name: 'WR', shortName: 'WR', calcParams: [6, 10, 14],
  figures: ranged('wr', 'WR', 3),
  regenerateFigures: params => ranged('wr', 'WR', params.length),
  calc: (data, { calcParams }) => {
    const ps = calcParams.map(p => positiveInt(p, 6))
    return data.map((b, i) => {
      const row: Record<string, number> = {}
      ps.forEach((p, s) => {
        if (i < p - 1) return
        let hi = -Infinity, lo = Infinity
        for (let k = i - p + 1; k <= i; k++) { hi = Math.max(hi, data[k].high); lo = Math.min(lo, data[k].low) }
        row[`wr${s + 1}`] = hi === lo ? 0 : (b.close - hi) / (hi - lo) * 100
      })
      return row
    })
  },
  draw: guideLines([-20, -80])
}

export const kdj: IndicatorTemplate<{ k?: number; d?: number; j?: number }> = {
  name: 'KDJ', shortName: 'KDJ', calcParams: [9, 3, 3],
  figures: [{ key: 'k', title: 'K: ', type: 'line' }, { key: 'd', title: 'D: ', type: 'line' }, { key: 'j', title: 'J: ', type: 'line' }],
  calc: (data, { calcParams }) => {
    const [n, m1, m2] = calcParams.map(p => positiveInt(p, 9))
    const out: Array<{ k?: number; d?: number; j?: number }> = []
    data.forEach((b, i) => {
      const row: { k?: number; d?: number; j?: number } = {}
      if (i >= n - 1) {
        let hi = -Infinity, lo = Infinity
        for (let k = i - n + 1; k <= i; k++) { hi = Math.max(hi, data[k].high); lo = Math.min(lo, data[k].low) }
        const rsv = (b.close - lo) / (hi === lo ? 1 : hi - lo) * 100
        row.k = ((m1 - 1) * (out[i - 1]?.k ?? 50) + rsv) / m1
        row.d = ((m2 - 1) * (out[i - 1]?.d ?? 50) + row.k) / m2
        row.j = 3 * row.k - 2 * row.d
      }
      out.push(row)
    })
    return out
  },
  draw: guideLines([20, 80])
}
