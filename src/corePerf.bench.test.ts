import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import type { KLineData } from 'klinecharts'
import { sessionVolumeProfile } from './indicator/volume-profile'
import chartPatternIndicators from './indicator/chart-patterns'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const VENDOR_PATH = join(ROOT, 'vendor', 'klinecharts.js')

function generateBars (count: number, stepMs = 60_000, startTs = 1_700_000_000_000): KLineData[] {
  const bars: KLineData[] = new Array(count)
  let price = 42_000
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.07) * 180 + Math.cos(i * 0.019) * 320
    const delta = ((i * 7919) % 101 - 50) * 1.4
    const open = price
    const close = Math.max(100, open + delta + wave * 0.02)
    const high = Math.max(open, close) + Math.abs(((i * 3571) % 37) * 1.5) + 5
    const low = Math.max(50, Math.min(open, close) - Math.abs(((i * 2903) % 37) * 1.5) - 5)
    const volume = 10 + ((i * 104729) % 500)
    bars[i] = { timestamp: startTs + i * stepMs, open, high, low, close, volume }
    price = close
  }
  return bars
}

function loadVendorInternals () {
  const source = readFileSync(VENDOR_PATH, 'utf-8')
  const body = source.slice(source.indexOf("'use strict';"), source.lastIndexOf('}));'))
  const win = {
    requestAnimationFrame (cb: () => void) { return setTimeout(cb, 0) as unknown as number },
    cancelAnimationFrame (id: number) { clearTimeout(id as unknown as ReturnType<typeof setTimeout>) }
  }
  // eslint-disable-next-line no-new-func
  return new Function('exports', 'window', `
    ${body}
    return {
      DrawWidget: DrawWidget,
      ChartImp: ChartImp,
      IndicatorStore: IndicatorStore,
      IndicatorImp: IndicatorImp,
      getIndicatorClass: getIndicatorClass
    };
  `)({}, win)
}

interface BenchResult {
  drawWidgetReflows: number
  drawWidgetMs: number
  liveTicks200Ms: number
  liveTicksCalcCalls: number
  liveTicksMeasureWidthCalls: number
  batch90Ms: number
  batch90CalcCalls: number
  batch90ViewportCalls: number
  svp50DrawsMs: number
  chartPatterns50TicksMs: number
  bundleEsmBytes: number
  bundleUmdBytes: number
}

const results: Partial<BenchResult> = {}

describe('core performance benchmark', () => {
  it('B1: DrawWidget.updateImp layout reflows across 4 panes x 2000 frames', () => {
    const { DrawWidget } = loadVendorInternals()
    const UpdateLevelAll = 4
    let layoutReads = 0
    let styleLeftWrites = 0

    const makeWidget = () => {
      const canvas = { offsetWidth: 800, offsetHeight: 400, style: {}, width: 800, height: 400 }
      const ctx = { clearRect () {}, scale () {} }
      const widget: any = Object.create(DrawWidget.prototype)
      Object.assign(widget, {
        _mainRequestAnimationId: -1,
        _overlayRequestAnimationId: -1,
        _mainPending: false,
        _overlayPending: false,
        _mainPendingWidth: 0,
        _mainPendingHeight: 0,
        _overlayPendingWidth: 0,
        _overlayPendingHeight: 0,
        _mainCanvas: canvas,
        _overlayCanvas: canvas,
        _mainCtx: ctx,
        _overlayCtx: ctx,
        _optimalUpdateMain () {},
        _optimalUpdateOverlay () {}
      })
      let leftVal = ''
      let widthVal = '800px'
      let heightVal = '400px'
      const style = {
        get left () { return leftVal },
        set left (v: string) { styleLeftWrites++; leftVal = v },
        get width () { return widthVal },
        set width (v: string) { widthVal = v },
        get height () { return heightVal },
        set height (v: string) { heightVal = v }
      }
      const container = {
        style,
        get offsetWidth () { layoutReads++; return 800 },
        get offsetHeight () { layoutReads++; return 400 }
      }
      return { widget, container }
    }

    const widgets = Array.from({ length: 8 }, makeWidget)
    const bounding = { width: 800, height: 400, left: 0 }

    const t0 = performance.now()
    for (let f = 0; f < 2000; f++) {
      for (let w = 0; w < widgets.length; w++) {
        widgets[w].widget.updateImp(UpdateLevelAll, widgets[w].container, bounding)
      }
    }
    const elapsed = performance.now() - t0
    results.drawWidgetReflows = layoutReads
    results.drawWidgetMs = Number(elapsed.toFixed(2))
    expect(styleLeftWrites).toBeGreaterThanOrEqual(0)
  })

  it('B2: 200 live ticks on 5000 bars with 5 active indicators (MA, EMA, BOLL, RSI, MACD)', async () => {
    const { ChartImp, IndicatorStore, getIndicatorClass } = loadVendorInternals()
    const bars = generateBars(5000)

    const indicatorNames = ['MA', 'EMA', 'BOLL', 'RSI', 'MACD']
    const instances = new Map<string, any>()
    let calcCalls = 0
    for (const name of indicatorNames) {
      const Clazz = getIndicatorClass(name)
      const inst = new Clazz()
      inst.name = name
      const origCalc = inst.calc.bind(inst)
      inst.calc = (dataList: KLineData[], indicator: any) => {
        calcCalls++
        return origCalc(dataList, indicator)
      }
      await inst.calcIndicator(bars)
      instances.set(name, inst)
    }
    calcCalls = 0

    let measureWidthCalls = 0
    let viewportCalls = 0
    const chartStore = {
      _dataList: bars,
      getDataList () { return this._dataList },
      addData (data: KLineData, pos: number) {
        if (pos >= this._dataList.length) this._dataList.push(data)
        else this._dataList[pos] = data
      },
      getIndicatorStore () { return indicatorStore }
    }
    const indicatorStore = Object.create(IndicatorStore.prototype)
    indicatorStore._chartStore = chartStore
    indicatorStore._instances = new Map([['candle_pane', instances]])

    const chart = Object.create(ChartImp.prototype)
    chart._chartStore = chartStore
    chart.adjustPaneViewport = (_h: boolean, measureW: boolean) => {
      viewportCalls++
      if (measureW) measureWidthCalls++
    }

    const baseLast = { ...bars[bars.length - 1] }
    const t0 = performance.now()
    for (let i = 0; i < 200; i++) {
      const nextClose = baseLast.close + ((i % 7) - 3) * 0.5
      chart.updateData({
        ...baseLast,
        close: nextClose,
        high: Math.max(baseLast.high, nextClose),
        low: Math.min(baseLast.low, nextClose),
        volume: (baseLast.volume ?? 0) + 1
      })
      // Let microtask queue settle as in real browser between ticks
      await Promise.resolve()
      await Promise.resolve()
    }
    await new Promise(r => setTimeout(r, 10))
    const elapsed = performance.now() - t0

    results.liveTicks200Ms = Number(elapsed.toFixed(2))
    results.liveTicksCalcCalls = calcCalls
    results.liveTicksMeasureWidthCalls = measureWidthCalls
    expect(viewportCalls).toBeGreaterThan(0)
  })

  it('B3: 90-bar catch-up batch on 5000 bars with 5 active indicators', async () => {
    const { ChartImp, IndicatorStore, getIndicatorClass } = loadVendorInternals()
    const bars = generateBars(5000)

    const indicatorNames = ['MA', 'EMA', 'BOLL', 'RSI', 'MACD']
    const instances = new Map<string, any>()
    let calcCalls = 0
    for (const name of indicatorNames) {
      const Clazz = getIndicatorClass(name)
      const inst = new Clazz()
      inst.name = name
      const origCalc = inst.calc.bind(inst)
      inst.calc = (dataList: KLineData[], indicator: any) => {
        calcCalls++
        return origCalc(dataList, indicator)
      }
      await inst.calcIndicator(bars)
      instances.set(name, inst)
    }
    calcCalls = 0

    let viewportCalls = 0
    const chartStore = {
      _dataList: bars,
      getDataList () { return this._dataList },
      addData (data: KLineData, pos: number) {
        if (pos >= this._dataList.length) this._dataList.push(data)
        else this._dataList[pos] = data
      },
      getIndicatorStore () { return indicatorStore }
    }
    const indicatorStore = Object.create(IndicatorStore.prototype)
    indicatorStore._chartStore = chartStore
    indicatorStore._instances = new Map([['candle_pane', instances]])

    const chart = Object.create(ChartImp.prototype)
    chart._chartStore = chartStore
    chart.adjustPaneViewport = () => { viewportCalls++ }

    const last = bars[bars.length - 1]
    const carryBars: KLineData[] = Array.from({ length: 90 }, (_, k) => ({
      timestamp: last.timestamp + (k + 1) * 1000,
      open: last.close, high: last.close, low: last.close, close: last.close, volume: 0
    }))

    const t0 = performance.now()
    if (typeof chart.updateDataBatch === 'function') {
      chart.updateDataBatch(carryBars)
    } else {
      for (const bar of carryBars) chart.updateData(bar)
    }
    await new Promise(r => setTimeout(r, 20))
    const elapsed = performance.now() - t0

    results.batch90Ms = Number(elapsed.toFixed(2))
    results.batch90CalcCalls = calcCalls
    results.batch90ViewportCalls = viewportCalls
    expect(bars.length).toBe(5090)
  })

  it('B4: SVP draw across 30 UTC sessions on 10,000 bars (50 range shifts)', () => {
    // 10,000 5m bars ≈ 34.7 days
    const bars = generateBars(10_000, 5 * 60_000)
    const noopCtx = {
      fillRect () {},
      beginPath () {},
      moveTo () {},
      lineTo () {},
      stroke () {},
      fillText () {},
      save () {},
      restore () {}
    } as unknown as CanvasRenderingContext2D
    const xAxis = { convertToPixel: (i: number) => i * 2 } as any
    const yAxis = { convertToPixel: (p: number) => 500 - (p - 40_000) * 0.05 } as any
    const indicator = {
      name: 'SVP',
      calcParams: [24, 70, 70, 0, 1, 1, 0],
      extendData: {}
    } as any

    const t0 = performance.now()
    for (let s = 0; s < 50; s++) {
      const from = 1000 + s * 10
      const to = from + 8000 // ~27 sessions visible
      sessionVolumeProfile.draw!({
        ctx: noopCtx,
        kLineDataList: bars,
        indicator,
        visibleRange: { from, to } as any,
        bounding: { width: 1200, height: 600, left: 0, right: 1200, top: 0, bottom: 600 },
        barSpace: { bar: 4, halfBar: 2, gapBar: 3, halfGapBar: 1.5 },
        xAxis,
        yAxis
      } as any)
    }
    const elapsed = performance.now() - t0
    results.svp50DrawsMs = Number(elapsed.toFixed(2))
    expect(elapsed).toBeGreaterThanOrEqual(0)
  })

  it('B5: Chart Patterns (CPALL) over 2000 bars on 50 intra-bar ticks', () => {
    const allPatterns = chartPatternIndicators.find(ind => ind.name === 'CPALL')!
    expect(allPatterns).toBeDefined()
    const bars = generateBars(2000)
    const indicator = { name: 'CPALL', calcParams: allPatterns.calcParams } as any

    // Prime once
    allPatterns.calc(bars, indicator)

    const last = bars[bars.length - 1]
    const mid = (last.high + last.low) / 2
    const t0 = performance.now()
    for (let i = 0; i < 50; i++) {
      // Intra-bar wiggle staying strictly inside [low, high]
      bars[bars.length - 1] = {
        ...last,
        close: mid + ((i % 5) - 2) * 0.1,
        volume: (last.volume ?? 0) + i
      }
      allPatterns.calc(bars, indicator)
    }
    const elapsed = performance.now() - t0
    results.chartPatterns50TicksMs = Number(elapsed.toFixed(2))
    expect(elapsed).toBeGreaterThanOrEqual(0)
  })

  it('B6: Record bundle sizes & emit benchmark summary', () => {
    const esmPath = join(ROOT, 'dist', 'klinecharts-pro.js')
    const umdPath = join(ROOT, 'dist', 'klinecharts-pro.umd.js')
    results.bundleEsmBytes = existsSync(esmPath) ? statSync(esmPath).size : 0
    results.bundleUmdBytes = existsSync(umdPath) ? statSync(umdPath).size : 0

    const outPath = process.env.BENCH_OUT
    if (outPath) {
      writeFileSync(outPath, JSON.stringify(results, null, 2))
    }

    const basePath = process.env.BENCH_BASELINE
    if (basePath && existsSync(basePath)) {
      const before = JSON.parse(readFileSync(basePath, 'utf-8')) as BenchResult
      const rows = (Object.keys(results) as Array<keyof BenchResult>).map(k => {
        const b = before[k]
        const a = results[k]!
        const diff = b > 0 ? `${(((a - b) / b) * 100).toFixed(1)}%` : 'n/a'
        return { metric: k, before: b, after: a, delta: diff }
      })
      console.table(rows)
    } else {
      console.log('BENCH_RESULTS:', JSON.stringify(results, null, 2))
    }
    expect(results.drawWidgetReflows).toBeTypeOf('number')
  })
})
