import { IndicatorSeries, type IndicatorDrawCallback, type IndicatorTemplate, type KLineData } from 'klinecharts'

const PIVOT_BARS = 5, SCAN_BARS = 600, CUP_MIN_BARS = 20, SHOULDER_TOL = 0.25, FLAT_TOL = 0.1
const CUP_LOWER_THIRD = 0.45, CUP_RIM_CLOSE = 0.25, RIM_BARS = 3, RANGE_MAX_H = 0.5

export type PatternStatus = 'awaiting' | 'reached' | 'failed' | 'indefinable' | 'formed'
export interface PatternPoint { i: number; price: number; label?: string; tentative?: boolean }
export interface ChartPattern {
  name: string; label: string; direction: 1 | -1 | 0; status: PatternStatus; dotted: boolean; bowl?: boolean
  points: PatternPoint[]; lines: Array<[PatternPoint, PatternPoint]>; breakIndex?: number; target?: number; showTarget: boolean
}
export interface ChartPatternRow { patterns?: ChartPattern[] }
interface Pivot extends PatternPoint { kind: 'H' | 'L' }
interface View { data: KLineData[]; pivots: Pivot[]; inProgress: boolean; flip: boolean }
type Level = (i: number) => number
interface WatchSpec {
  up?: Level; down?: Level; guard?: (b: KLineData, i: number) => boolean | 'failed'
  height: number; stopUp?: number; stopDown?: number; maxWait: number; reversal?: boolean
}
interface Outcome { status: PatternStatus; endIndex: number; breakIndex?: number; breakLevel?: number; target?: number }
type Raw = Pick<ChartPattern, 'points' | 'lines' | 'breakIndex' | 'target' | 'status' | 'dotted' | 'bowl'>
type Detector = (view: View, inputs: number[]) => Raw[]

const pivotAt = (d: KLineData[], i: number, bars: number, kind: 'H' | 'L'): boolean => {
  if (i < bars || i + bars >= d.length) return false
  for (let k = i - bars; k <= i + bars; k++) {
    if (kind === 'H' ? d[k].high > d[i].high : d[k].low < d[i].low) return false
  }
  return true
}

export const findPivots = (data: KLineData[], inProgress = false, bars = PIVOT_BARS): Pivot[] => {
  const pivots: Pivot[] = []
  const add = (kind: 'H' | 'L', i: number): void => {
    const price = kind === 'H' ? data[i].high : data[i].low, last = pivots[pivots.length - 1]
    if (last?.kind !== kind) pivots.push({ i, price, kind })
    else if (kind === 'H' ? price > last.price : price < last.price) pivots[pivots.length - 1] = { i, price, kind }
  }
  for (let i = bars; i + bars < data.length; i++) {
    const order: Array<'H' | 'L'> = pivots[pivots.length - 1]?.kind === 'H' ? ['L', 'H'] : ['H', 'L']
    for (const kind of order) if (pivotAt(data, i, bars, kind)) add(kind, i)
  }
  const last = pivots[pivots.length - 1]
  if (inProgress && last && last.i + 1 < data.length) {
    const kind = last.kind === 'H' ? 'L' : 'H'
    let best = last.i + 1
    for (let i = last.i + 2; i < data.length; i++) {
      if (kind === 'H' ? data[i].high > data[best].high : data[i].low < data[best].low) best = i
    }
    pivots.push({ i: best, price: kind === 'H' ? data[best].high : data[best].low, kind, tentative: true })
  }
  return pivots
}

const lineThrough = (a: PatternPoint, b: PatternPoint): Level => {
  const m = (b.price - a.price) / (b.i - a.i)
  return i => a.price + m * (i - a.i)
}
const seg = (lv: Level, from: number, to: number): [PatternPoint, PatternPoint] => [{ i: from, price: lv(from) }, { i: to, price: lv(to) }]
const closesInside = ({ data }: View, from: number, to: number, up: Level, lo: Level, tol = 0): boolean => {
  for (let i = from; i <= to; i++) if (data[i].close > up(i) + tol || data[i].close < lo(i) - tol) return false
  return true
}

const watch = (view: View, from: number, spec: WatchSpec): Outcome | null => {
  const { data } = view
  let dir = 0, breakIndex = -1, breakLevel = 0, target = 0
  for (let i = from + 1; i < data.length; i++) {
    const b = data[i]
    if (dir === 0) {
      if (i - from > spec.maxWait) return null
      if (spec.up && b.close > spec.up(i)) { dir = 1; breakLevel = spec.up(i) }
      else if (spec.down && b.close < spec.down(i)) { dir = -1; breakLevel = spec.down(i) }
      else {
        const g = spec.guard?.(b, i)
        if (g === 'failed') return { status: 'failed', endIndex: i }
        if (g === true) return null
        continue
      }
      breakIndex = i; target = breakLevel + dir * spec.height
      continue
    }
    const hitT = dir > 0 ? b.high >= target : b.low <= target
    const stop = dir > 0 ? spec.stopUp : spec.stopDown
    const hitS = stop !== undefined && (dir > 0 ? b.low <= stop : b.high >= stop)
    const out = { breakIndex, breakLevel, target, endIndex: breakIndex }
    if (hitT && hitS) return { status: 'indefinable', ...out }
    if (hitT) return { status: 'reached', ...out }
    if (hitS) return { status: 'failed', ...out }
  }
  if (dir !== 0) return { status: 'awaiting', breakIndex, breakLevel, target, endIndex: breakIndex }
  return spec.reversal && !view.inProgress ? null : { status: 'awaiting', endIndex: data.length - 1 }
}

const raw = (pts: Array<PatternPoint | undefined>, lines: Array<[PatternPoint, PatternPoint]>, o: Outcome, rev = false): Raw => {
  const present = pts.filter((p): p is PatternPoint => p !== undefined), unb = o.breakIndex === undefined
  return {
    points: unb || o.breakLevel === undefined ? present : [...present, { i: o.breakIndex!, price: o.breakLevel }],
    lines, status: o.status, breakIndex: o.breakIndex, target: o.target,
    dotted: present.some(p => p.tentative) || (rev && unb)
  }
}

const trendOk = (pivots: Pivot[], k: number, h: number, pct: number): boolean =>
  pct <= 0 || (pivots[k - 1] !== undefined && pivots[k].price - pivots[k - 1].price >= pct / 100 * h)

const doubleTop: Detector = (view, [trend, second, dev]) => {
  const { pivots } = view, out: Raw[] = []
  for (let k = 0; k + 2 < pivots.length; k++) {
    const [a, m, b] = [pivots[k], pivots[k + 1], pivots[k + 2]]
    if (a.kind !== 'H') continue
    const h = Math.max(a.price, b.price) - m.price
    if (Math.abs(a.price - b.price) > dev / 100 * h) continue
    const rise = (b.price - a.price) * (view.flip ? -1 : 1)
    if ((second === 1 && rise <= 0) || (second === 2 && rise >= 0) || !trendOk(pivots, k, h, trend)) continue
    const o = watch(view, b.i, { down: () => m.price, guard: bar => bar.close > b.price, height: h, stopDown: b.price, maxWait: b.i - a.i, reversal: true })
    if (o) out.push(raw([pivots[k - 1], a, m, b], [seg(() => m.price, m.i, o.endIndex)], o, true))
  }
  return out
}

const tripleTop: Detector = (view, [trend, tops, minima]) => {
  const { pivots } = view, out: Raw[] = []
  for (let k = 0; k + 4 < pivots.length; k++) {
    const [a, m, b, n, c] = pivots.slice(k, k + 5)
    if (a.kind !== 'H') continue
    const hi = Math.max(a.price, b.price, c.price), neck = Math.min(m.price, n.price), h = hi - neck
    if (hi - Math.min(a.price, b.price, c.price) > tops / 100 * h || Math.abs(m.price - n.price) > minima / 100 * h || !trendOk(pivots, k, h, trend)) continue
    const o = watch(view, c.i, { down: () => neck, guard: bar => bar.close > c.price, height: h, stopDown: c.price, maxWait: c.i - a.i, reversal: true })
    if (o) out.push(raw([pivots[k - 1], a, m, b, n, c], [seg(() => neck, m.i, o.endIndex)], o, true))
  }
  return out
}

const headAndShoulders: Detector = (view, [trend]) => {
  const { pivots } = view, out: Raw[] = []
  for (let k = 0; k + 4 < pivots.length; k++) {
    const [l, m, head, n, r] = pivots.slice(k, k + 5)
    if (l.kind !== 'H' || head.price <= l.price || head.price <= r.price) continue
    const neck = lineThrough(m, n), h = head.price - neck(head.i)
    if (h <= 0 || Math.abs(l.price - r.price) > SHOULDER_TOL * h || l.price <= neck(l.i) || r.price <= neck(r.i) || !trendOk(pivots, k, h, trend)) continue
    const o = watch(view, r.i, { down: neck, guard: bar => bar.close > r.price, height: h, stopDown: r.price, maxWait: r.i - l.i, reversal: true })
    if (o) out.push(raw([pivots[k - 1], l, m, head, n, r], [seg(neck, m.i, o.endIndex)], o, true))
  }
  return out
}

const flag: Detector = (view, [dev, rollback]) => {
  const { pivots } = view, out: Raw[] = []
  for (let k = 0; k + 4 < pivots.length; k++) {
    const [s, p2, p3, p4, p5] = pivots.slice(k, k + 5)
    if (s.kind !== 'L') continue
    const pole = p2.price - s.price, up = lineThrough(p2, p4)
    if (pole <= 0 || p4.price > p2.price) continue
    const h = up(p3.i) - p3.price, lo: Level = i => up(i) - h, tol = dev / 100 * h
    if (h <= 0 || Math.abs(p5.price - lo(p5.i)) > tol || p2.price - Math.min(p3.price, p5.price) > rollback / 100 * pole || !closesInside(view, p2.i, p5.i, up, lo, tol)) continue
    const o = watch(view, p5.i, { up, guard: (b, i) => b.close < lo(i) - tol ? 'failed' : false, height: pole, stopUp: p5.price, maxWait: p5.i - p2.i })
    if (o) out.push(raw([s, p2, p3, p4, p5], [seg(up, p2.i, o.endIndex), seg(lo, p3.i, o.endIndex)], o))
  }
  return out
}

const pennant: Detector = (view, [rollback]) => {
  const { pivots } = view, out: Raw[] = []
  for (let k = 0; k + 4 < pivots.length; k++) {
    const [s, p2, p3, p4, p5] = pivots.slice(k, k + 5)
    if (s.kind !== 'L') continue
    const pole = p2.price - s.price
    if (pole <= 0 || p4.price >= p2.price || p5.price <= p3.price || p2.price - p3.price > rollback / 100 * pole) continue
    const up = lineThrough(p2, p4), lo = lineThrough(p3, p5)
    if (up(p5.i) <= lo(p5.i) || !closesInside(view, p2.i, p5.i, up, lo)) continue
    const o = watch(view, p5.i, { up, guard: (b, i) => b.close < lo(i) ? 'failed' : up(i) <= lo(i), height: pole, stopUp: p5.price, maxWait: p5.i - p2.i })
    if (o) out.push(raw([s, p2, p3, p4, p5], [seg(up, p2.i, o.endIndex), seg(lo, p3.i, o.endIndex)], o))
  }
  return out
}

const risingWedge: Detector = (view, [ratio]) => {
  const { pivots } = view, out: Raw[] = []
  for (let k = 0; k + 3 < pivots.length; k++) {
    const four = pivots.slice(k, k + 4), [h1, h2] = four.filter(p => p.kind === 'H'), [l1, l2] = four.filter(p => p.kind === 'L')
    const up = lineThrough(h1, h2), lo = lineThrough(l1, l2), from = four[0].i, to = four[3].i
    const sw = up(from) - lo(from), ew = up(to) - lo(to), flat = FLAT_TOL * sw
    if (sw <= 0 || ew <= 0 || (sw - ew) / sw < ratio / 100 || up(to) - up(from) <= flat || lo(to) - lo(from) <= flat || !closesInside(view, from, to, up, lo)) continue
    const o = watch(view, to, { down: lo, guard: (b, i) => b.close > up(i) ? 'failed' : up(i) <= lo(i), height: sw, stopDown: h2.price, maxWait: to - from })
    if (o) out.push(raw(four, [seg(up, h1.i, o.endIndex), seg(lo, l1.i, o.endIndex)], o))
  }
  return out
}

const triangle: Detector = (view, [dev]) => {
  const { pivots } = view, out: Raw[] = []
  for (let k = 0; k + 4 < pivots.length; k++) {
    const five = pivots.slice(k, k + 5), [p1, p2, p3, p4, p5] = five
    const outer = lineThrough(p1, p5), inner = lineThrough(p2, p4)
    const up = p1.kind === 'H' ? outer : inner, lo = p1.kind === 'H' ? inner : outer
    const w: Level = i => up(i) - lo(i), sw = w(p1.i), ew = w(p5.i), flat = FLAT_TOL * sw
    if (sw <= 0 || ew <= 0 || ew >= sw || Math.abs(p3.price - outer(p3.i)) > dev / 100 * w(p3.i)) continue
    if (up(p5.i) - up(p1.i) > flat || lo(p5.i) - lo(p1.i) < -flat || !closesInside(view, p1.i, p5.i, up, lo, dev / 100 * ew)) continue
    const o = watch(view, p5.i, { up, down: lo, guard: (_, i) => w(i) <= 0, height: sw, stopUp: (p5.kind === 'L' ? p5 : p4).price, stopDown: (p5.kind === 'H' ? p5 : p4).price, maxWait: p5.i - p1.i })
    if (o) {
      const [first, second] = p1.kind === 'H' ? [p1, p2] : [p2, p1]
      out.push(raw(five, [seg(up, first.i, o.endIndex), seg(lo, second.i, o.endIndex)], o))
    }
  }
  return out
}

const rectangle: Detector = (view, [dev]) => {
  const { pivots } = view, out: Raw[] = []
  for (let k = 0; k + 3 < pivots.length; k++) {
    const four = pivots.slice(k, k + 4), [h1, h2] = four.filter(p => p.kind === 'H'), [l1, l2] = four.filter(p => p.kind === 'L')
    const top = (h1.price + h2.price) / 2, bot = (l1.price + l2.price) / 2, h = top - bot, tol = dev / 100 * h
    const from = four[0].i, to = four[3].i
    if (h <= 0 || Math.abs(h1.price - top) > tol || Math.abs(l1.price - bot) > tol || h > RANGE_MAX_H * Math.abs(top + bot) / 2) continue
    if (!closesInside(view, from, to, () => top, () => bot, tol)) continue
    const o = watch(view, to, { up: () => top, down: () => bot, height: h, stopUp: l2.price, stopDown: h2.price, maxWait: to - from })
    if (o) out.push(raw(four, [seg(() => top, from, o.endIndex), seg(() => bot, from, o.endIndex)], o))
  }
  return out
}

const cupAndHandle: Detector = (view, [dev, hRb, cRb]) => {
  const { pivots, data } = view, out: Raw[] = []
  for (let k = 0; k < pivots.length; k++) {
    const left = pivots[k]
    if (left.kind !== 'H') continue
    let bot = pivots[k + 1]
    for (let j = k + 2; j + 1 < pivots.length; j += 2) {
      const right = pivots[j]
      if (pivots[j - 1].price < bot.price) bot = pivots[j - 1]
      const h = left.price - bot.price
      if (h <= 0) break
      const tol = dev / 100 * h
      if (right.price > left.price + tol) break
      const w = right.i - left.i, ctr = (bot.i - left.i) / w
      if (left.price - right.price > tol || w < CUP_MIN_BARS || ctr < 0.3 || ctr > 0.7) continue
      if (cRb > 0 && (!pivots[k - 1] || h > cRb / 100 * (left.price - pivots[k - 1].price))) continue
      let lo3 = 0
      for (let i = left.i; i <= right.i; i++) if (data[i].close < bot.price + h / 3) lo3++
      const rimOk = (rim: PatternPoint) => rim.price - Math.max(...data.slice(Math.max(0, rim.i - RIM_BARS), rim.i + RIM_BARS + 1).map(b => b.close)) <= CUP_RIM_CLOSE * h
      if (lo3 / (w + 1) < CUP_LOWER_THIRD || !rimOk(left) || !rimOk(right) || !closesInside(view, left.i, right.i, () => Math.max(left.price, right.price), () => bot.price)) continue
      const handle = pivots[j + 1], rb = hRb / 100 * h
      if (handle.i - right.i > w || right.price - handle.price > rb) continue
      const o = watch(view, handle.i, { up: () => right.price, guard: b => b.close < right.price - rb ? 'failed' : false, height: h, stopUp: handle.price, maxWait: w })
      if (o) { out.push({ ...raw([left, bot, right, handle], [seg(() => right.price, right.i, o.endIndex)], o), bowl: true }); break }
    }
  }
  return out
}

const wLen = (a: PatternPoint, b: PatternPoint, pct: boolean) => Math.abs(b.price - a.price) / (pct ? Math.abs(a.price) : 1)
const ewRaw = (pts: PatternPoint[], labels: string[]): Raw => ({
  points: pts.map((p, i) => ({ ...p, label: labels[i] })), lines: [], status: 'formed', dotted: pts.some(p => p.tentative)
})
const impulse = ({ pivots }: View, pct: boolean): Raw[] => {
  const out: Raw[] = []
  for (let k = 0; k + 5 < pivots.length; k++) {
    const [p0, p1, p2, p3, p4, p5] = pivots.slice(k, k + 6)
    if (p0.kind !== 'L' || p2.price <= p0.price || p3.price <= p1.price || p4.price <= p1.price) continue
    const w3 = wLen(p2, p3, pct)
    if (w3 >= wLen(p0, p1, pct) || w3 >= wLen(p4, p5, pct)) out.push(ewRaw([p0, p1, p2, p3, p4, p5], ['0', '1', '2', '3', '4', '5']))
  }
  return out
}
const zigzagWave = (view: View, pct: boolean): Raw[] => {
  const { pivots } = view, sub = findPivots(view.data, false, 1), out: Raw[] = []
  const sw = (a: PatternPoint, b: PatternPoint) => sub.filter(p => p.i > a.i && p.i < b.i).length + 1
  for (let k = 0; k + 3 < pivots.length; k++) {
    const [s, a, b, c] = pivots.slice(k, k + 4)
    if (s.kind === 'H' && wLen(a, b, pct) < wLen(s, a, pct) && c.price < a.price && sw(s, a) >= 5 && sw(a, b) >= 3 && sw(b, c) >= 5) {
      out.push(ewRaw([s, a, b, c], ['0', 'a', 'b', 'c']))
    }
  }
  return out
}

const mirror = (b: KLineData): KLineData => ({ ...b, open: -b.open, high: -b.low, low: -b.high, close: -b.close })
const scanWindow = (d: KLineData[]) => { const base = Math.max(0, d.length - SCAN_BARS); return { bars: d.slice(base), base } }
const EMPTY_ROW: ChartPatternRow = Object.freeze({})

interface ViewCache { key: string; normalPivots: Pivot[]; flippedBars?: KLineData[]; flippedPivots?: Pivot[] }
const viewCache = new WeakMap<object, ViewCache>()
const viewKey = (d: KLineData[], ip: boolean): string => {
  const n = d.length, f = d[0], p = d[n - 2], l = d[n - 1]
  return ip ? `${n}:${f?.timestamp}:${p?.timestamp}:${l?.timestamp}:${l?.high}:${l?.low}:1`
    : `${n}:${f?.timestamp}:${p?.timestamp}:${p?.high}:${p?.low}:${l?.timestamp}:0`
}
const unflipRaw = (found: Raw[]): Raw[] => {
  const uf = (p: PatternPoint): PatternPoint => ({ ...p, price: -p.price })
  return found.map(x => ({ ...x, points: x.points.map(uf), lines: x.lines.map(([a, b]) => [uf(a), uf(b)]), target: x.target === undefined ? undefined : -x.target }))
}
const runWithView = (v: View, fn: (v: View) => Raw[]) => { const f = fn(v); return v.flip ? unflipRaw(f) : f }
const buildViews = (owner: object, data: KLineData[], bars: KLineData[], ip: boolean, needFlip: boolean): { normal: View; flipped?: View } => {
  const key = viewKey(data, ip)
  let e = viewCache.get(owner)
  if (!e || e.key !== key) { e = { key, normalPivots: findPivots(bars, ip) }; viewCache.set(owner, e) }
  const normal: View = { data: bars, pivots: e.normalPivots, inProgress: ip, flip: false }
  if (!needFlip) return { normal }
  if (!e.flippedBars || !e.flippedPivots) { e.flippedBars = bars.map(mirror); e.flippedPivots = findPivots(e.flippedBars, ip) }
  else if (bars.length) e.flippedBars[bars.length - 1] = mirror(bars[bars.length - 1])
  return { normal, flipped: { data: e.flippedBars, pivots: e.flippedPivots, inProgress: ip, flip: true } }
}
const runView = (bars: KLineData[], flip: boolean, ip: boolean, fn: (v: View) => Raw[]) => {
  const data = flip ? bars.map(mirror) : bars
  return runWithView({ data, pivots: findPivots(data, ip), inProgress: ip, flip }, fn)
}

const finish = (item: Raw, label: string, name: string, direction: 1 | -1 | 0): ChartPattern => ({ ...item, name, label, direction, showTarget: item.target !== undefined })
const firstBar = (p: ChartPattern) => p.points[0].i
const lastBar = (p: ChartPattern) => p.points[p.points.length - 1].i

export const resolveOverlaps = (patterns: ChartPattern[]): ChartPattern[] => {
  const rank = (p: ChartPattern) => p.status === 'awaiting' ? 0 : p.status === 'indefinable' ? 2 : 1
  const ordered = patterns.map((p, o) => ({ p, o })).sort((a, b) => rank(a.p) - rank(b.p) || (lastBar(b.p) - firstBar(b.p)) - (lastBar(a.p) - firstBar(a.p)) || a.o - b.o)
  const kept: ChartPattern[] = []
  for (const { p } of ordered) if (kept.every(o => lastBar(p) < firstBar(o) || firstBar(p) > lastBar(o))) kept.push(p)
  return kept.sort((a, b) => firstBar(a) - firstBar(b))
}

export const applyDisplayInputs = (patterns: ChartPattern[], show: number, targets: number): ChartPattern[] => {
  let shown = show === 1 ? patterns.filter(p => p.status === 'awaiting' || p.status === 'reached') : show >= 2 ? patterns.filter(p => p.status === 'awaiting') : patterns
  if (show === 3) shown = shown.slice().sort((a, b) => firstBar(b) - firstBar(a)).slice(0, 1)
  return shown.map(p => ({
    ...p,
    showTarget: p.target !== undefined && (targets === 0 || (targets === 1 && p.status === 'awaiting') || (targets === 2 && (p.status === 'awaiting' || p.status === 'reached')))
  }))
}

const toRows = (len: number, base: number, patterns: ChartPattern[]): ChartPatternRow[] => {
  const rows = new Array<ChartPatternRow>(len).fill(EMPTY_ROW)
  const sh = (p: PatternPoint): PatternPoint => ({ ...p, i: p.i + base })
  for (const p of patterns) {
    const moved: ChartPattern = { ...p, points: p.points.map(sh), lines: p.lines.map(([a, b]) => [sh(a), sh(b)]), breakIndex: p.breakIndex === undefined ? undefined : p.breakIndex + base }
    const idx = lastBar(moved), row = rows[idx]
    rows[idx] = row === EMPTY_ROW ? { patterns: [moved] } : { patterns: [...(row.patterns ?? []), moved] }
  }
  return rows
}

const STATUS_TEXT: Record<PatternStatus, string> = { awaiting: 'Awaiting', reached: 'Reached', failed: 'Failed', indefinable: 'Indefinable', formed: '' }

const drawPatterns: IndicatorDrawCallback = ({ ctx, indicator, visibleRange, xAxis, yAxis }) => {
  const rows = indicator.result as ChartPatternRow[], offset = Number((indicator as { offset?: number }).offset) || 0
  const x = (i: number) => xAxis.convertToPixel(i + offset), y = (p: number) => yAxis.convertToPixel(p)
  ctx.save(); ctx.font = '11px sans-serif'; ctx.textAlign = 'center'
  for (let r = Math.max(0, rows.length - SCAN_BARS); r < rows.length; r++) {
    for (const pat of rows[r].patterns ?? []) {
      const end = lastBar(pat), span = end - firstBar(pat)
      if (firstBar(pat) > visibleRange.to || end + span < visibleRange.from) continue
      ctx.strokeStyle = ctx.fillStyle = pat.direction > 0 ? '#26a69a' : pat.direction < 0 ? '#ef5350' : '#42a5f5'
      ctx.lineWidth = 1.5; ctx.setLineDash(pat.dotted ? [2, 3] : []); ctx.beginPath()
      if (pat.bowl) {
        const [a, b, c] = pat.points, by = y(b.price), lw = x(b.i) - x(a.i), rw = x(c.i) - x(b.i)
        ctx.moveTo(x(a.i), y(a.price))
        ctx.bezierCurveTo(x(a.i) + 0.15 * lw, by, x(b.i) - 0.5 * lw, by, x(b.i), by)
        ctx.bezierCurveTo(x(b.i) + 0.5 * rw, by, x(c.i) - 0.15 * rw, by, x(c.i), y(c.price))
      } else ctx.moveTo(x(pat.points[0].i), y(pat.points[0].price))
      pat.points.slice(pat.bowl ? 3 : 1).forEach(pt => ctx.lineTo(x(pt.i), y(pt.price)))
      ctx.stroke(); ctx.lineWidth = 1
      for (const [a, b] of pat.lines) { ctx.beginPath(); ctx.moveTo(x(a.i), y(a.price)); ctx.lineTo(x(b.i), y(b.price)); ctx.stroke() }
      const isHi = (idx: number) => pat.points[idx].price >= (pat.points[idx - 1] ?? pat.points[idx + 1]).price
      pat.points.forEach((pt, idx) => { if (pt.label !== undefined) ctx.fillText(pt.label, x(pt.i), y(pt.price) + (isHi(idx) ? -6 : 14)) })
      const li = pat.points.length - 1, last = pat.points[li], st = STATUS_TEXT[pat.status]
      ctx.fillText(st ? `${pat.label} · ${st}` : pat.label, x(last.i), y(last.price) + (isHi(li) ? -18 : 26))
      if (pat.showTarget && pat.target !== undefined) {
        ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x(end), y(pat.target)); ctx.lineTo(x(end + Math.max(span / 2, 10)), y(pat.target)); ctx.stroke()
        ctx.fillText('Target', x(end + Math.max(span / 4, 5)), y(pat.target) - 4)
      }
    }
  }
  ctx.restore()
  return false
}

type Def = [name: string, label: string, dir: 1 | -1 | 0, flip: boolean, detect: Detector, defaults: number[]]
const DEFS: Def[] = [
  ['CPBFLAG', 'Bullish Flag', 1, false, flag, [25, 50]],
  ['CPBRFLAG', 'Bearish Flag', -1, true, flag, [25, 50]],
  ['CPBPEN', 'Bullish Pennant', 1, false, pennant, [50]],
  ['CPBRPEN', 'Bearish Pennant', -1, true, pennant, [50]],
  ['CPDT', 'Double Top', -1, false, doubleTop, [50, 0, 10]],
  ['CPDB', 'Double Bottom', 1, true, doubleTop, [50, 0, 10]],
  ['CPTT', 'Triple Top', -1, false, tripleTop, [50, 10, 25]],
  ['CPTB', 'Triple Bottom', 1, true, tripleTop, [50, 10, 25]],
  ['CPHS', 'Head and Shoulders', -1, false, headAndShoulders, [50]],
  ['CPIHS', 'Inverse Head and Shoulders', 1, true, headAndShoulders, [50]],
  ['CPRW', 'Rising Wedge', -1, false, risingWedge, [30]],
  ['CPFW', 'Falling Wedge', 1, true, risingWedge, [30]],
  ['CPTRI', 'Triangle', 0, false, triangle, [20]],
  ['CPRECT', 'Rectangle', 0, false, rectangle, [10]],
  ['CPCUP', 'Cup and Handle', 1, false, cupAndHandle, [10, 33, 0]],
  ['CPICUP', 'Inverted Cup and Handle', -1, true, cupAndHandle, [10, 33, 0]]
]

const num = (v: unknown, fb: number) => { const n = Number(v); return Number.isFinite(n) ? n : fb }
const shell = { series: IndicatorSeries.Price, shouldOhlc: true, figures: [], draw: drawPatterns }
const visible = (found: ChartPattern[], hideFailed: unknown, show: unknown, targets: unknown) =>
  applyDisplayInputs(resolveOverlaps(num(hideFailed, 0) === 1 ? found.filter(p => p.status !== 'failed') : found), num(show, 0), num(targets, 0))

const single = ([name, label, dir, flip, detect, defs]: Def): IndicatorTemplate<ChartPatternRow> => ({
  ...shell, name, shortName: label, calcParams: [0, 0, 0, ...defs, 0],
  calc: (data, { calcParams: [show, targets, ip, ...rest] }) => {
    const { bars, base } = scanWindow(data)
    const found = runView(bars, flip, num(ip, 0) === 1, v => detect(v, defs.map((d, i) => num(rest[i], d)))).map(x => finish(x, label, name, dir))
    return toRows(data.length, base, visible(found, rest[defs.length], show, targets))
  }
})

const singles = Object.fromEntries(DEFS.map(d => [d[0], single(d)]))
export const chartBullishFlag = singles.CPBFLAG, chartBearishFlag = singles.CPBRFLAG
export const chartBullishPennant = singles.CPBPEN, chartBearishPennant = singles.CPBRPEN
export const chartDoubleTop = singles.CPDT, chartDoubleBottom = singles.CPDB
export const chartTripleTop = singles.CPTT, chartTripleBottom = singles.CPTB
export const chartHeadAndShoulders = singles.CPHS, chartInverseHeadAndShoulders = singles.CPIHS
export const chartRisingWedge = singles.CPRW, chartFallingWedge = singles.CPFW
export const chartTriangle = singles.CPTRI, chartRectangle = singles.CPRECT
export const chartCupAndHandle = singles.CPCUP, chartInvertedCupAndHandle = singles.CPICUP

export const allChartPatterns: IndicatorTemplate<ChartPatternRow> = {
  ...shell, name: 'CPALL', shortName: 'All Chart Patterns', calcParams: [0, 0, 0, 0],
  calc: (data, indicator) => {
    const [show, targets, ipParam, hideFailed] = indicator.calcParams
    const { bars, base } = scanWindow(data)
    const { normal, flipped } = buildViews(indicator, data, bars, num(ipParam, 0) === 1, true)
    const found: ChartPattern[] = []
    for (const [name, label, dir, flip, detect, defs] of DEFS) {
      for (const item of runWithView(flip ? flipped! : normal, v => detect(v, defs))) found.push(finish(item, label, name, dir))
    }
    return toRows(data.length, base, visible(found, hideFailed, show, targets))
  }
}

export const elliottWave: IndicatorTemplate<ChartPatternRow> = {
  ...shell, name: 'CPEW', shortName: 'Elliott Wave', calcParams: [0, 0, 0],
  calc: (data, { calcParams: [inv, lt, ip] }) => {
    const inverted = num(inv, 0) === 1, pct = num(lt, 0) === 1, inProg = num(ip, 0) === 1
    const { bars, base } = scanWindow(data)
    return toRows(data.length, base, resolveOverlaps([
      ...runView(bars, inverted, inProg, v => impulse(v, pct)).map(x => finish(x, 'Impulse', 'CPEW', inverted ? -1 : 1)),
      ...runView(bars, inverted, inProg, v => zigzagWave(v, pct)).map(x => finish(x, 'Zigzag', 'CPEW', inverted ? 1 : -1))
    ]))
  }
}

const indicators: IndicatorTemplate<ChartPatternRow>[] = [allChartPatterns, ...DEFS.map(d => singles[d[0]]), elliottWave]
export default indicators
