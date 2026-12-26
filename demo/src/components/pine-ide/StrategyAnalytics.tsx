import { useMemo, useState } from 'react'
import {
  executePineScript,
  type CompiledPineScript,
  type KLineData,
  type PineInputDef,
  type PineStrategyReport,
  type PineStrategyTrade
} from '../../../../src'

// ---------------------------------------------------------------------------
// Interactive Equity + Drawdown + Buy & Hold Benchmark Chart
// ---------------------------------------------------------------------------

interface EquityChartProps {
  report: PineStrategyReport
  bars: KLineData[]
}

export function InteractiveEquityChart ({ report, bars }: EquityChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const curve = report.equityCurve
  const initCap = report.config.initialCapital

  const { ddCurve, bhCurve, minEq, maxEq } = useMemo(() => {
    const dd: number[] = []
    let peak = initCap
    for (const eq of curve) {
      if (eq > peak) peak = eq
      dd.push(peak > 0 ? ((peak - eq) / peak) * 100 : 0)
    }
    const bh: number[] = []
    const firstClose = bars[0]?.close || 1
    for (let i = 0; i < curve.length; i++) {
      const c = bars[i]?.close ?? firstClose
      bh.push(initCap * (c / firstClose))
    }
    const all = [...curve, ...bh]
    return {
      ddCurve: dd,
      bhCurve: bh,
      minEq: all.length ? Math.min(...all) : initCap,
      maxEq: all.length ? Math.max(...all) : initCap
    }
  }, [bars, curve, initCap])

  if (curve.length < 2) return null

  const w = 640
  const h = 92
  const pad = 4
  const span = maxEq - minEq || 1
  const maxDd = Math.max(1, ...ddCurve)

  const toX = (i: number) => pad + (i / (curve.length - 1)) * (w - pad * 2)
  const toY = (v: number) => h - pad - ((v - minEq) / span) * (h - pad * 2)

  const eqPts = curve.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ')
  const bhPts = bhCurve.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ')
  const ddPts = ddCurve.map((v, i) => `${toX(i).toFixed(1)},${(pad + (v / maxDd) * (h * 0.35)).toFixed(1)}`).join(' ')
  const ddArea = `${pad},${pad} ${ddPts} ${w - pad},${pad}`
  const isUp = curve[curve.length - 1] >= curve[0]
  const stroke = isUp ? 'var(--up)' : 'var(--down)'

  const idx = hoverIdx !== null ? Math.max(0, Math.min(curve.length - 1, hoverIdx)) : curve.length - 1

  return (
    <div className="sc-ide-equity-box">
      <div className="sc-ide-equity-label">
        <span>
          Equity: <strong>{curve[idx].toFixed(2)}</strong>
          {' · '}Buy &amp; Hold: <strong>{bhCurve[idx]?.toFixed(2) ?? '—'}</strong>
          {' · '}DD: <strong className="neg">-{ddCurve[idx]?.toFixed(2) ?? '0.00'}%</strong>
        </span>
        <span>Bar #{idx}</span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        className="sc-ide-equity-svg"
        onMouseMove={e => {
          const rect = e.currentTarget.getBoundingClientRect()
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
          setHoverIdx(Math.round(ratio * (curve.length - 1)))
        }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <polygon points={ddArea} fill="var(--down)" fillOpacity={0.14} />
        <polyline points={bhPts} fill="none" stroke="var(--dim)" strokeWidth={1.1} strokeDasharray="3 3" />
        <polyline points={eqPts} fill="none" stroke={stroke} strokeWidth={1.8} />
        {hoverIdx !== null && (
          <line x1={toX(idx)} y1={0} x2={toX(idx)} y2={h} stroke="var(--khaki)" strokeWidth={1} strokeDasharray="2 2" />
        )}
      </svg>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Export Helpers (CSV / JSON)
// ---------------------------------------------------------------------------

export function downloadTradesCsv (trades: PineStrategyTrade[], title: string): void {
  const header = 'Index,Id,Direction,EntryBar,EntryTime,EntryPrice,ExitBar,ExitTime,ExitPrice,Qty,Commission,PnL,PnLPercent,EntryComment,ExitComment'
  const rows = trades.map((t, i) => [
    i + 1, `"${t.id}"`, t.direction, t.entryBarIndex, new Date(t.entryTime).toISOString(),
    t.entryPrice.toFixed(4), t.exitBarIndex, new Date(t.exitTime).toISOString(),
    t.exitPrice.toFixed(4), t.qty.toFixed(4), t.commission.toFixed(4),
    t.pnl.toFixed(4), t.pnlPercent.toFixed(4), `"${t.entryComment}"`, `"${t.exitComment}"`
  ].join(','))
  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' })
  triggerDownload(blob, `${title.replace(/\W+/g, '_')}_trades.csv`)
}

export function downloadTradesJson (report: PineStrategyReport, title: string): void {
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
  triggerDownload(blob, `${title.replace(/\W+/g, '_')}_report.json`)
}

export function triggerDownload (blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------------------------------------------------------------------------
// Strategy Parameter Sweep / Optimizer Heatmap
// ---------------------------------------------------------------------------

interface OptimizerProps {
  compiled: CompiledPineScript | null
  bars: KLineData[]
  baseOverrides: Record<string, number | boolean | string>
  libraries: Record<string, string>
  onApplyParams: (overrides: Record<string, number | boolean | string>) => void
}

interface SweepCell {
  v1: number
  v2?: number
  netProfit: number
  sharpe: number
  profitFactor: number
  trades: number
}

export function StrategyOptimizer ({ compiled, bars, baseOverrides, libraries, onApplyParams }: OptimizerProps) {
  const numericInputs = useMemo<PineInputDef[]>(
    () => (compiled?.inputs ?? []).filter(i => i.type === 'int' || i.type === 'float'),
    [compiled]
  )

  const [p1Id, setP1Id] = useState<string>(() => numericInputs[0]?.id ?? '')
  const [p1Min, setP1Min] = useState(5)
  const [p1Max, setP1Max] = useState(15)
  const [p1Step, setP1Step] = useState(2)

  const [p2Id, setP2Id] = useState<string>(() => numericInputs[1]?.id ?? '')
  const [p2Min, setP2Min] = useState(15)
  const [p2Max, setP2Max] = useState(35)
  const [p2Step, setP2Step] = useState(5)

  const [metric, setMetric] = useState<'netProfit' | 'sharpe' | 'profitFactor'>('netProfit')
  const [running, setRunning] = useState(false)
  const [results, setResults] = useState<{ vals1: number[]; vals2: number[]; grid: SweepCell[] } | null>(null)

  const resolvedP1 = numericInputs.find(i => i.id === p1Id) ?? numericInputs[0]
  const resolvedP2 = p2Id ? numericInputs.find(i => i.id === p2Id) : undefined

  const runSweep = async () => {
    if (!compiled || compiled.meta.kind !== 'strategy' || !resolvedP1 || bars.length === 0) return
    setRunning(true)
    const vals1: number[] = []
    for (let v = p1Min; v <= p1Max + 1e-9 && vals1.length < 15; v += Math.max(0.0001, p1Step)) {
      vals1.push(Number(v.toFixed(4)))
    }
    const vals2: number[] = []
    if (resolvedP2 && resolvedP2.id !== resolvedP1.id) {
      for (let v = p2Min; v <= p2Max + 1e-9 && vals2.length < 15; v += Math.max(0.0001, p2Step)) {
        vals2.push(Number(v.toFixed(4)))
      }
    }

    const grid: SweepCell[] = []
    const pairs: Array<[number, number | undefined]> = vals2.length > 0
      ? vals1.flatMap(v1 => vals2.map(v2 => [v1, v2] as [number, number]))
      : vals1.map(v1 => [v1, undefined])

    // Run in small async chunks so the UI remains 60fps responsive
    for (let i = 0; i < pairs.length; i++) {
      const [v1, v2] = pairs[i]
      const inputs = { ...baseOverrides, [resolvedP1.id]: v1 }
      if (resolvedP2 && v2 !== undefined) inputs[resolvedP2.id] = v2
      try {
        const res = executePineScript(compiled, bars, { inputs, libraries, maxSteps: 1_500_000 })
        const m = res.strategy?.metrics
        grid.push({
          v1,
          v2,
          netProfit: m?.netProfit ?? 0,
          sharpe: m?.sharpeRatio ?? 0,
          profitFactor: m ? (Number.isFinite(m.profitFactor) ? m.profitFactor : 10) : 0,
          trades: m?.totalTrades ?? 0
        })
      } catch {
        grid.push({ v1, v2, netProfit: 0, sharpe: 0, profitFactor: 0, trades: 0 })
      }
      if (i % 6 === 5) {
        await new Promise(r => setTimeout(r, 0))
      }
    }

    setResults({ vals1, vals2, grid })
    setRunning(false)
  }

  if (!compiled || compiled.meta.kind !== 'strategy') {
    return (
      <div className="sc-ide-empty">
        Load a <code>strategy(...)</code> script with <code>input.int</code> / <code>input.float</code> parameters to run a parameter sweep.
      </div>
    )
  }

  if (numericInputs.length === 0) {
    return (
      <div className="sc-ide-empty">
        Add at least one numeric <code>input.int</code> or <code>input.float</code> to optimize.
      </div>
    )
  }

  const maxAbs = results
    ? Math.max(0.001, ...results.grid.map(c => Math.abs(c[metric])))
    : 1

  const cellBg = (val: number): string => {
    const intensity = Math.min(0.65, Math.abs(val) / maxAbs * 0.55 + 0.08)
    return val >= 0
      ? `rgba(45, 192, 142, ${intensity.toFixed(2)})`
      : `rgba(249, 40, 85, ${intensity.toFixed(2)})`
  }

  return (
    <div className="sc-ide-opt">
      <div className="sc-ide-opt-controls">
        <div className="sc-ide-opt-row">
          <span>Param 1:</span>
          <select className="sc-ide-select" value={resolvedP1?.id ?? ''} onChange={e => setP1Id(e.target.value)}>
            {numericInputs.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}
          </select>
          <input type="number" className="sc-ide-numinput sm" value={p1Min} onChange={e => setP1Min(Number(e.target.value))} title="Min" />
          <span>to</span>
          <input type="number" className="sc-ide-numinput sm" value={p1Max} onChange={e => setP1Max(Number(e.target.value))} title="Max" />
          <span>step</span>
          <input type="number" className="sc-ide-numinput sm" value={p1Step} onChange={e => setP1Step(Number(e.target.value))} title="Step" />
        </div>

        <div className="sc-ide-opt-row">
          <span>Param 2:</span>
          <select className="sc-ide-select" value={p2Id} onChange={e => setP2Id(e.target.value)}>
            <option value="">(None — 1D sweep)</option>
            {numericInputs.filter(i => i.id !== resolvedP1?.id).map(i => <option key={i.id} value={i.id}>{i.title}</option>)}
          </select>
          {resolvedP2 && (
            <>
              <input type="number" className="sc-ide-numinput sm" value={p2Min} onChange={e => setP2Min(Number(e.target.value))} title="Min" />
              <span>to</span>
              <input type="number" className="sc-ide-numinput sm" value={p2Max} onChange={e => setP2Max(Number(e.target.value))} title="Max" />
              <span>step</span>
              <input type="number" className="sc-ide-numinput sm" value={p2Step} onChange={e => setP2Step(Number(e.target.value))} title="Step" />
            </>
          )}
          <select className="sc-ide-select" value={metric} onChange={e => setMetric(e.target.value as any)}>
            <option value="netProfit">Net Profit</option>
            <option value="sharpe">Sharpe</option>
            <option value="profitFactor">Profit Factor</option>
          </select>
          <button type="button" className="sc-ide-btn primary" disabled={running} onClick={() => { void runSweep() }}>
            {running ? 'Sweeping…' : 'Run Sweep'}
          </button>
        </div>
      </div>

      {results && (
        <div className="sc-ide-heatmap-wrap">
          <table className="sc-ide-heatmap">
            <thead>
              <tr>
                <th>{resolvedP1?.title}{resolvedP2 ? ` \\ ${resolvedP2.title}` : ''}</th>
                {results.vals2.length > 0
                  ? results.vals2.map(v2 => <th key={v2}>{v2}</th>)
                  : <th>{metric}</th>}
              </tr>
            </thead>
            <tbody>
              {results.vals1.map(v1 => (
                <tr key={v1}>
                  <th>{v1}</th>
                  {results.vals2.length > 0
                    ? results.vals2.map(v2 => {
                        const cell = results.grid.find(c => c.v1 === v1 && c.v2 === v2)!
                        return (
                          <td
                            key={v2}
                            style={{ background: cellBg(cell[metric]) }}
                            title={`${resolvedP1.title}=${v1}, ${resolvedP2!.title}=${v2} · Net ${cell.netProfit.toFixed(2)} · ${cell.trades} trades (click to apply)`}
                            onClick={() => onApplyParams({ ...baseOverrides, [resolvedP1.id]: v1, [resolvedP2!.id]: v2 })}
                          >
                            {cell[metric].toFixed(metric === 'netProfit' ? 0 : 2)}
                          </td>
                        )
                      })
                    : (() => {
                        const cell = results.grid.find(c => c.v1 === v1)!
                        return (
                          <td
                            style={{ background: cellBg(cell[metric]) }}
                            title={`${resolvedP1.title}=${v1} · Net ${cell.netProfit.toFixed(2)} · ${cell.trades} trades (click to apply)`}
                            onClick={() => onApplyParams({ ...baseOverrides, [resolvedP1.id]: v1 })}
                          >
                            {cell[metric].toFixed(2)} ({cell.trades}t)
                          </td>
                        )
                      })()}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
