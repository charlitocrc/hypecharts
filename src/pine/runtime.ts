import type { KLineData } from 'klinecharts'
import { bucketStart } from '../aggregate'
import { PineCollectionStore } from './collections'
import { PineDrawingStore } from './drawings'
import { parsePine } from './parser'
import { alignSecuritySeries, parsePineTimeframe, resolveSecurityBars } from './security'
import { DEFAULT_STRATEGY_CONFIG, PineStrategyBroker } from './strategy'
import {
  PINE_NAMESPACES,
  arg,
  evalColorBuiltin,
  evalMathBuiltin,
  evalTaBuiltin,
  isNa,
  isPineColor,
  isPineTuple,
  makeColor,
  makeTuple,
  toBool,
  toColorString,
  toNum,
  toStr,
  type ResolvedArgs
} from './stdlib'
import {
  PineError,
  type CallExpr,
  type CompiledPineScript,
  type EnumDeclStmt,
  type ExprNode,
  type FuncDeclStmt,
  type PineAlertConditionOutput,
  type PineBgColorOutput,
  type PineDiagnostic,
  type PineEnumValue,
  type PineExecutionResult,
  type PineFillOutput,
  type PineHandle,
  type PineHlineOutput,
  type PineHlineStyle,
  type PineInputDef,
  type PineInputType,
  type PineLogEntry,
  type PineObject,
  type PinePlotOutput,
  type PinePlotShapeOutput,
  type PinePlotStyle,
  type PineRunOptions,
  type PineScriptMeta,
  type PineShapeLocation,
  type PineValue,
  type ProgramNode,
  type StmtNode,
  type SwitchCase,
  type TypeDeclStmt
} from './types'

const DEFAULT_PLOT_COLORS = [
  '#2196f3', '#ff9800', '#26a69a', '#ef5350', '#ab47bc', '#ffeb3b', '#00bcd4', '#e91e63'
]

const SOURCE_NAMES = new Set(['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'volume'])

// ---------------------------------------------------------------------------
// Static literal evaluator for compile-time metadata & input extraction
// ---------------------------------------------------------------------------

function tryEvalStatic (expr: ExprNode): PineValue | undefined {
  switch (expr.kind) {
    case 'NumberLiteral': return expr.value
    case 'StringLiteral': return expr.value
    case 'BoolLiteral': return expr.value
    case 'ColorLiteral': return makeColor(expr.value)
    case 'NaLiteral': return null
    case 'Ident': {
      if (SOURCE_NAMES.has(expr.name)) return expr.name
      return undefined
    }
    case 'Unary': {
      const v = tryEvalStatic(expr.argument)
      if (typeof v === 'number') {
        if (expr.operator === '-') return -v
        if (expr.operator === '+') return +v
      }
      if (typeof v === 'boolean' && expr.operator === 'not') return !v
      return undefined
    }
    case 'Member': {
      const fullPath = getCalleePath(expr)
      if (fullPath) {
        const dotIdx = fullPath.indexOf('.')
        if (dotIdx > 0) {
          const nsName = fullPath.slice(0, dotIdx)
          const propPath = fullPath.slice(dotIdx + 1)
          const ns = PINE_NAMESPACES[nsName]
          if (ns && propPath in ns) return ns[propPath]
        }
      }
      return undefined
    }
    case 'Call': {
      const name = getCalleePath(expr.callee)
      if (name === 'color.new' || name === 'color.rgb') {
        const pos: PineValue[] = []
        const named: Record<string, PineValue> = {}
        for (const a of expr.args) {
          const val = tryEvalStatic(a.value)
          if (val === undefined) return undefined
          if (a.name) named[a.name] = val
          else pos.push(val)
        }
        return evalColorBuiltin(name.slice(6), { pos, named })
      }
      return undefined
    }
    default:
      return undefined
  }
}

function getCalleePath (callee: ExprNode): string | null {
  if (callee.kind === 'Ident') return callee.name
  if (callee.kind === 'Member') {
    const parent = getCalleePath(callee.object)
    return parent ? `${parent}.${callee.property}` : null
  }
  return null
}

function resolveStaticArgs (call: CallExpr): ResolvedArgs {
  const pos: PineValue[] = []
  const named: Record<string, PineValue> = {}
  for (const a of call.args) {
    const v = tryEvalStatic(a.value)
    const resolved = v === undefined ? null : v
    if (a.name) named[a.name] = resolved
    else pos.push(resolved)
  }
  return { pos, named }
}

function extractMetaAndInputs (ast: ProgramNode): {
  meta: PineScriptMeta
  inputs: PineInputDef[]
} {
  const meta: PineScriptMeta = {
    kind: 'indicator',
    title: 'Pine Script',
    shorttitle: 'PINE',
    overlay: false,
    version: ast.version
  }
  const inputs: PineInputDef[] = []

  const scanCall = (call: CallExpr, assignedName?: string): void => {
    const path = getCalleePath(call.callee)
    if (!path) return

    if (path === 'indicator' || path === 'study' || path === 'strategy' || path === 'library') {
      const a = resolveStaticArgs(call)
      if (path === 'library') {
        meta.kind = 'library'
      } else if (path === 'strategy') {
        meta.kind = 'strategy'
        const initCap = toNum(arg(a, -1, 'initial_capital'))
        const qtyTypeRaw = arg(a, -1, 'default_qty_type')
        const qtyVal = toNum(arg(a, -1, 'default_qty_value'))
        const commTypeRaw = arg(a, -1, 'commission_type')
        const commVal = toNum(arg(a, -1, 'commission_value'))
        const slip = toNum(arg(a, -1, 'slippage'))
        const pyr = toNum(arg(a, -1, 'pyramiding'))
        meta.strategyConfig = {
          initialCapital: initCap !== null && initCap > 0 ? initCap : DEFAULT_STRATEGY_CONFIG.initialCapital,
          defaultQtyType: (qtyTypeRaw === 'cash' || qtyTypeRaw === 'percent_of_equity' || qtyTypeRaw === 'fixed')
            ? qtyTypeRaw
            : DEFAULT_STRATEGY_CONFIG.defaultQtyType,
          defaultQtyValue: qtyVal !== null && qtyVal > 0 ? qtyVal : DEFAULT_STRATEGY_CONFIG.defaultQtyValue,
          commissionType: (commTypeRaw === 'cash_per_contract' || commTypeRaw === 'cash_per_order' || commTypeRaw === 'percent')
            ? commTypeRaw
            : DEFAULT_STRATEGY_CONFIG.commissionType,
          commissionValue: commVal !== null && commVal >= 0 ? commVal : DEFAULT_STRATEGY_CONFIG.commissionValue,
          slippage: slip !== null && slip >= 0 ? slip : DEFAULT_STRATEGY_CONFIG.slippage,
          pyramiding: pyr !== null && pyr >= 1 ? Math.floor(pyr) : DEFAULT_STRATEGY_CONFIG.pyramiding
        }
      }
      const titleVal = arg(a, 0, 'title')
      if (typeof titleVal === 'string' && titleVal.length > 0) {
        meta.title = titleVal
        meta.shorttitle = titleVal
      }
      const shortVal = arg(a, 1, 'shorttitle')
      if (typeof shortVal === 'string' && shortVal.length > 0) {
        meta.shorttitle = shortVal
      }
      const overlayVal = arg(a, 2, 'overlay')
      if (typeof overlayVal === 'boolean') {
        meta.overlay = overlayVal
      }
      const precVal = toNum(arg(a, 4, 'precision'))
      if (precVal !== null && precVal >= 0) {
        meta.precision = Math.floor(precVal)
      }
      const fmtVal = arg(a, 3, 'format')
      if (typeof fmtVal === 'string') {
        meta.format = fmtVal
      }
      return
    }

    if (
      path === 'input' ||
      path === 'input.int' ||
      path === 'input.float' ||
      path === 'input.bool' ||
      path === 'input.string' ||
      path === 'input.source' ||
      path === 'input.color'
    ) {
      const a = resolveStaticArgs(call)
      const defRaw = arg(a, 0, 'defval')
      let type: PineInputType = 'float'
      if (path === 'input.int') type = 'int'
      else if (path === 'input.float') type = 'float'
      else if (path === 'input.bool') type = 'bool'
      else if (path === 'input.string') type = 'string'
      else if (path === 'input.source') type = 'source'
      else if (path === 'input.color') type = 'color'
      else {
        if (typeof defRaw === 'boolean') type = 'bool'
        else if (typeof defRaw === 'string') type = SOURCE_NAMES.has(defRaw) ? 'source' : 'string'
        else if (isPineColor(defRaw)) type = 'color'
        else if (typeof defRaw === 'number' && Number.isInteger(defRaw)) type = 'int'
        else type = 'float'
      }

      let defval: number | boolean | string = 0
      if (type === 'bool') defval = toBool(defRaw)
      else if (type === 'string') defval = typeof defRaw === 'string' ? defRaw : ''
      else if (type === 'source') defval = typeof defRaw === 'string' ? defRaw : 'close'
      else if (type === 'color') defval = toColorString(defRaw) ?? '#2196f3'
      else defval = toNum(defRaw) ?? 0

      const titleRaw = arg(a, 1, 'title')
      const index = inputs.length
      const title = typeof titleRaw === 'string' && titleRaw.length > 0
        ? titleRaw
        : (assignedName ?? `Input ${index + 1}`)
      const id = assignedName ?? `input_${index}`

      const minval = toNum(arg(a, -1, 'minval')) ?? undefined
      const maxval = toNum(arg(a, -1, 'maxval')) ?? undefined
      const step = toNum(arg(a, -1, 'step')) ?? undefined
      const groupRaw = arg(a, -1, 'group')
      const tooltipRaw = arg(a, -1, 'tooltip')

      inputs.push({
        id,
        index,
        type,
        title,
        defval,
        minval,
        maxval,
        step,
        group: typeof groupRaw === 'string' ? groupRaw : undefined,
        tooltip: typeof tooltipRaw === 'string' ? tooltipRaw : undefined
      })
    }
  }

  for (const stmt of ast.body) {
    if (stmt.kind === 'ExprStmt' && stmt.expr.kind === 'Call') {
      scanCall(stmt.expr)
    } else if (stmt.kind === 'VarDecl' && stmt.init.kind === 'Call') {
      scanCall(stmt.init, stmt.name)
    }
  }

  return { meta, inputs }
}

export function compilePineScript (source: string): CompiledPineScript {
  const { ast, diagnostics } = parsePine(source)
  const { meta, inputs } = extractMetaAndInputs(ast)
  return { source, ast, meta, inputs, diagnostics }
}

// ---------------------------------------------------------------------------
// Sandboxed Bar-by-Bar Runtime
// ---------------------------------------------------------------------------

interface Scope {
  vars: Map<string, PineValue>
  parent: Scope | null
}

function barSeriesValue (bars: KLineData[], idx: number, name: string): PineValue {
  if (idx < 0 || idx >= bars.length) return null
  const b = bars[idx]
  switch (name) {
    case 'open': return b.open
    case 'high': return b.high
    case 'low': return b.low
    case 'close': return b.close
    case 'volume': return b.volume ?? 0
    case 'hl2': return (b.high + b.low) / 2
    case 'hlc3': return (b.high + b.low + b.close) / 3
    case 'ohlc4': return (b.open + b.high + b.low + b.close) / 4
    case 'hlcc4': return (b.high + b.low + b.close + b.close) / 4
    case 'time': return b.timestamp
    case 'bar_index': return idx
    default: return null
  }
}

// Loop control-flow signals
class BreakSignal {}
class ContinueSignal {}

function pineValuesEqual (lv: PineValue, rv: PineValue): boolean {
  if (isNa(lv) && isNa(rv)) return true
  if (isNa(lv) || isNa(rv)) return false
  if (isPineColor(lv) && isPineColor(rv)) return lv.rgba === rv.rgba
  if (
    typeof lv === 'object' && lv !== null && '__pineType' in lv && lv.__pineType === 'enum' &&
    typeof rv === 'object' && rv !== null && '__pineType' in rv && rv.__pineType === 'enum'
  ) {
    return lv.enumName === rv.enumName && lv.member === rv.member
  }
  return lv === rv
}

function isPineObject (v: PineValue | undefined): v is PineObject {
  return typeof v === 'object' && v !== null && '__pineType' in v && v.__pineType === 'udt'
}

function isPineHandle (v: PineValue | undefined): v is PineHandle {
  return typeof v === 'object' && v !== null && '__pineType' in v &&
    (v.__pineType === 'plot' || v.__pineType === 'hline' || v.__pineType === 'line' ||
      v.__pineType === 'box' || v.__pineType === 'label' || v.__pineType === 'table' ||
      v.__pineType === 'array' || v.__pineType === 'matrix' || v.__pineType === 'map')
}

export function executePineScript (
  compiledOrSource: CompiledPineScript | string,
  bars: KLineData[],
  options: PineRunOptions = {}
): PineExecutionResult {
  const compiled = typeof compiledOrSource === 'string'
    ? compilePineScript(compiledOrSource)
    : compiledOrSource

  const maxSteps = options.maxSteps ?? 5_000_000
  const maxCallDepth = options.maxCallDepth ?? 64
  const barCount = bars.length

  const diagnostics: PineDiagnostic[] = [...compiled.diagnostics]
  const meta: PineScriptMeta = { ...compiled.meta }

  // Precompute built-in ta series (ta.tr, ta.obv, ta.accdist, ta.vwap)
  const builtinTr = new Array<number | null>(barCount)
  const builtinObv = new Array<number>(barCount)
  const builtinAccdist = new Array<number>(barCount)
  const builtinVwap = new Array<number>(barCount)
  let obvAcc = 0
  let adAcc = 0
  let vwapDay = -1
  let vwapPV = 0
  let vwapV = 0

  for (let i = 0; i < barCount; i++) {
    const b = bars[i]
    const vol = b.volume ?? 0
    if (i === 0) {
      builtinTr[i] = null
      obvAcc = 0
    } else {
      const pc = bars[i - 1].close
      builtinTr[i] = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc))
      if (b.close > pc) obvAcc += vol
      else if (b.close < pc) obvAcc -= vol
    }
    builtinObv[i] = obvAcc

    const hl = b.high - b.low
    const mfm = hl === 0 ? 0 : ((b.close - b.low) - (b.high - b.close)) / hl
    adAcc += mfm * vol
    builtinAccdist[i] = adAcc

    const dayKey = Math.floor(b.timestamp / 86_400_000)
    if (dayKey !== vwapDay) {
      vwapDay = dayKey
      vwapPV = 0
      vwapV = 0
    }
    const tp = (b.high + b.low + b.close) / 3
    vwapPV += tp * vol
    vwapV += vol
    builtinVwap[i] = vwapV > 0 ? vwapPV / vwapV : tp
  }

  // Output collectors keyed by call-site ID
  const plotsBySite = new Map<number, PinePlotOutput>()
  const plots: PinePlotOutput[] = []
  const hlinesBySite = new Map<number, PineHlineOutput>()
  const hlines: PineHlineOutput[] = []
  const fillsBySite = new Map<number, PineFillOutput>()
  const fills: PineFillOutput[] = []
  const bgBySite = new Map<number, PineBgColorOutput>()
  const bgcolors: PineBgColorOutput[] = []
  const shapesBySite = new Map<number, PinePlotShapeOutput>()
  const shapes: PinePlotShapeOutput[] = []
  const alertsBySite = new Map<number, PineAlertConditionOutput>()
  const alertConditions: PineAlertConditionOutput[] = []
  const logs: PineLogEntry[] = []
  const startTimeMs = typeof performance !== 'undefined' ? performance.now() : Date.now()

  // Persistent state across bars
  const callSiteStates = new Map<string, Record<string, any>>()
  const subscriptHistory = new Map<string, PineValue[]>()
  const varPersistence = new Map<string, PineValue>()
  const liveVarip = options._liveContext?.varipStore
  const historyVarip = liveVarip ? new Map<string, PineValue>() : null
  const activeVaripRef = { map: historyVarip ?? new Map<string, PineValue>() }
  const topVarHistory = new Map<string, PineValue[]>()
  const userFunctions = new Map<string, FuncDeclStmt>()
  const userMethods = new Map<string, FuncDeclStmt>()
  const userTypes = new Map<string, TypeDeclStmt>()
  const userEnums = new Map<string, EnumDeclStmt>()

  // Tier 2 & 3: Strategy broker, drawings, collections, and request.security cache
  const broker = meta.kind === 'strategy' ? new PineStrategyBroker(meta.strategyConfig) : null
  const drawings = new PineDrawingStore(options.maxDrawings ?? 500)
  const collections = new PineCollectionStore()
  const securityCache = new Map<string, PineValue[]>()
  const importedLibraries = new Set<string>()

  // Input resolution map
  const inputOrderBySite = new Map<number, number>()
  let nextInputSiteIdx = 0

  const getOverrideInput = (idx: number): number | boolean | string | undefined => {
    const def = compiled.inputs[idx]
    if (!options.inputs) return undefined
    if (Array.isArray(options.inputs)) {
      return idx < options.inputs.length ? options.inputs[idx] : undefined
    }
    if (def) {
      if (def.id in options.inputs) return options.inputs[def.id]
      if (def.title in options.inputs) return options.inputs[def.title]
    }
    return undefined
  }

  let stepsUsed = 0
  let callDepth = 0
  let callPathPrefix = ''
  let currentBar = 0

  const tickStep = (line: number, column: number): void => {
    stepsUsed++
    if (stepsUsed > maxSteps) {
      throw new PineError(
        `Execution exceeded step budget (${maxSteps} steps). Possible infinite recursion or overly expensive script.`,
        'runtime',
        line,
        column,
        'STEP_LIMIT_EXCEEDED'
      )
    }
  }

  const getState = (key: string): Record<string, any> => {
    let s = callSiteStates.get(key)
    if (!s) {
      s = {}
      callSiteStates.set(key, s)
    }
    return s
  }

  const lookupVar = (scope: Scope, name: string): { found: boolean; value: PineValue } => {
    let cur: Scope | null = scope
    while (cur) {
      if (cur.vars.has(name)) {
        return { found: true, value: cur.vars.get(name)! }
      }
      cur = cur.parent
    }
    return { found: false, value: null }
  }

  const assignVar = (scope: Scope, name: string, val: PineValue): boolean => {
    let cur: Scope | null = scope
    while (cur) {
      if (cur.vars.has(name)) {
        cur.vars.set(name, val)
        return true
      }
      cur = cur.parent
    }
    return false
  }

  const evalBuiltinIdentifier = (name: string, barIdx: number): PineValue | undefined => {
    if (SOURCE_NAMES.has(name) || name === 'time' || name === 'bar_index') {
      return barSeriesValue(bars, barIdx, name)
    }
    if (name === 'last_bar_index') return Math.max(0, barCount - 1)
    if (name === 'timenow') return barCount > 0 ? bars[barCount - 1].timestamp : Date.now()
    return undefined
  }

  const evalMember = (expr: ExprNode & { kind: 'Member' }, scope: Scope, barIdx: number): PineValue => {
    const fullPath = getCalleePath(expr)
    if (fullPath) {
      const dotIdx = fullPath.indexOf('.')
      if (dotIdx > 0) {
        const nsName = fullPath.slice(0, dotIdx)
        const prop = fullPath.slice(dotIdx + 1)

        if (nsName === 'strategy') {
          const ns = PINE_NAMESPACES.strategy
          if (prop in ns) return ns[prop]
          if (broker) {
            const mark = barIdx >= 0 && barIdx < barCount ? bars[barIdx].close : 0
            return broker.getProperty(prop, mark)
          }
          return 0
        }

        if (nsName === 'ta') {
          if (prop === 'tr') return barIdx >= 0 && barIdx < barCount ? builtinTr[barIdx] : null
          if (prop === 'obv') return barIdx >= 0 && barIdx < barCount ? builtinObv[barIdx] : null
          if (prop === 'accdist') return barIdx >= 0 && barIdx < barCount ? builtinAccdist[barIdx] : null
          if (prop === 'vwap') return barIdx >= 0 && barIdx < barCount ? builtinVwap[barIdx] : null
        }

        if (nsName === 'barstate') {
          const isLastBar = barIdx === barCount - 1
          const live = options._liveContext
          if (prop === 'isfirst') return barIdx === 0
          if (prop === 'islast') return isLastBar
          if (prop === 'isconfirmed') return isLastBar && live ? live.isConfirmed : true
          if (prop === 'ishistory') return isLastBar && live ? !live.isRealtime : barIdx < barCount - 1
          if (prop === 'isrealtime') return isLastBar && live ? live.isRealtime : isLastBar
          if (prop === 'isnew') return isLastBar && live ? live.isNew : true
          return false
        }

        if (nsName === 'syminfo') {
          if (prop === 'ticker' || prop === 'tickerid') return options.ticker ?? 'CHART'
          if (prop === 'mintick') return 0.01
          if (prop === 'pointvalue') return 1
          return ''
        }

        if (nsName === 'timeframe') {
          if (prop === 'period') return options.timeframe ?? '15'
          if (prop === 'multiplier') return parseInt(options.timeframe ?? '15', 10) || 1
          if (prop === 'isintraday') return true
          if (prop === 'isdaily') return (options.timeframe ?? '').toLowerCase() === '1d'
          if (prop === 'isweekly') return (options.timeframe ?? '').toLowerCase() === '1w'
          if (prop === 'ismonthly') return (options.timeframe ?? '').toLowerCase() === '1m'
          return false
        }

        const ns = PINE_NAMESPACES[nsName]
        if (ns && prop in ns) return ns[prop]

        // Tier 3: Enum member lookup (`Direction.bull`)
        const enumDecl = userEnums.get(nsName)
        if (enumDecl) {
          const member = enumDecl.members.find(m => m.name === prop)
          if (member) {
            const ev: PineEnumValue = {
              __pineType: 'enum',
              enumName: nsName,
              member: member.name,
              title: member.title ?? member.name
            }
            return ev
          }
        }
      }
    }
    // Tier 3: UDT field read (`obj.field`)
    const objVal = evalExpr(expr.object, scope)
    if (isPineObject(objVal)) {
      return expr.property in objVal.fields ? objVal.fields[expr.property] : null
    }
    return null
  }

  const invokeUserFunction = (
    fnDecl: FuncDeclStmt,
    pos: PineValue[],
    named: Record<string, PineValue>,
    scope: Scope,
    callSiteId: number,
    loc: { line: number; column: number }
  ): PineValue => {
    if (callDepth >= maxCallDepth) {
      throw new PineError(
        `Maximum function call depth (${maxCallDepth}) exceeded in '${fnDecl.name}'`,
        'runtime',
        loc.line,
        loc.column,
        'CALL_DEPTH_EXCEEDED'
      )
    }
    const fnScope: Scope = { vars: new Map(), parent: scope }
    for (let i = 0; i < fnDecl.params.length; i++) {
      const param: FuncDeclStmt['params'][number] = fnDecl.params[i]
      let val: PineValue
      if (param.name in named) val = named[param.name]
      else if (i < pos.length) val = pos[i]
      else if (param.defaultValue) val = evalExpr(param.defaultValue, scope)
      else val = null
      fnScope.vars.set(param.name, val)
    }
    const prevPrefix = callPathPrefix
    callPathPrefix = `${prevPrefix}/${fnDecl.name}@${callSiteId}`
    callDepth++
    let result: PineValue = null
    try {
      for (const stmt of fnDecl.body) {
        result = evalStmt(stmt, fnScope, false)
      }
    } finally {
      callDepth--
      callPathPrefix = prevPrefix
    }
    return result
  }

  const evalCall = (expr: CallExpr, scope: Scope): PineValue => {
    const path = getCalleePath(expr.callee)
    const stateKey = `${callPathPrefix}#${expr.callSiteId}`

    // Tier 3: Dot-method dispatch (`receiver.method(...)`) when receiver is a runtime variable/expression
    if (expr.callee.kind === 'Member') {
      const prop = expr.callee.property
      const isStaticNamespace =
        expr.callee.object.kind === 'Ident' && (
          expr.callee.object.name === 'ta' ||
          expr.callee.object.name === 'math' ||
          expr.callee.object.name === 'color' ||
          expr.callee.object.name === 'str' ||
          expr.callee.object.name === 'input' ||
          expr.callee.object.name === 'request' ||
          expr.callee.object.name === 'timeframe' ||
          expr.callee.object.name === 'strategy' ||
          expr.callee.object.name === 'line' ||
          expr.callee.object.name === 'box' ||
          expr.callee.object.name === 'label' ||
          expr.callee.object.name === 'table' ||
          expr.callee.object.name === 'array' ||
          expr.callee.object.name === 'matrix' ||
          expr.callee.object.name === 'map' ||
          expr.callee.object.name === 'log' ||
          userTypes.has(expr.callee.object.name) ||
          importedLibraries.has(expr.callee.object.name)
        )

      if (!isStaticNamespace) {
        const receiver = evalExpr(expr.callee.object, scope)
        const pos: PineValue[] = [receiver]
        const named: Record<string, PineValue> = {}
        for (const a of expr.args) {
          const val = evalExpr(a.value, scope)
          if (a.name) named[a.name] = val
          else pos.push(val)
        }
        const mArgs: ResolvedArgs = { pos, named }

        // UDT built-in `copy()`
        if (isPineObject(receiver) && prop === 'copy') {
          return { __pineType: 'udt', typeName: receiver.typeName, fields: { ...receiver.fields } }
        }
        // Built-in handle method syntax (`arr.push(x)`, `m.get(k)`, `ln.set_xy2(...)`, etc.)
        if (isPineHandle(receiver)) {
          if (receiver.__pineType === 'array') return collections.handleArray(prop, mArgs)
          if (receiver.__pineType === 'matrix') return collections.handleMatrix(prop, mArgs)
          if (receiver.__pineType === 'map') return collections.handleMap(prop, mArgs)
          if (receiver.__pineType === 'line') return drawings.handleLine(prop, mArgs)
          if (receiver.__pineType === 'box') return drawings.handleBox(prop, mArgs)
          if (receiver.__pineType === 'label') return drawings.handleLabel(prop, mArgs)
          if (receiver.__pineType === 'table') return drawings.handleTable(prop, mArgs)
        }
        // User-declared `method` dispatch
        const methodDecl = userMethods.get(prop)
        if (methodDecl) {
          return invokeUserFunction(methodDecl, pos, named, scope, expr.callSiteId, expr.loc)
        }
      }
    }

    if (!path) {
      throw new PineError('Unsupported dynamic call target', 'runtime', expr.loc.line, expr.loc.column, 'INVALID_CALL')
    }

    // Tier 2: request.security(symbol, timeframe, expression, gaps, lookahead)
    // Handled before eager argument evaluation so `expression` evaluates on the target security's bars!
    if (path === 'request.security') {
      let aligned = securityCache.get(stateKey)
      if (!aligned) {
        const findArgNode = (idx: number, name: string): ExprNode | undefined => {
          const namedArg = expr.args.find(a => a.name === name)
          if (namedArg) return namedArg.value
          const positional = expr.args.filter(a => !a.name)
          return idx < positional.length ? positional[idx].value : undefined
        }
        const symNode = findArgNode(0, 'symbol')
        const tfNode = findArgNode(1, 'timeframe')
        const exprNode = findArgNode(2, 'expression')
        const gapsNode = findArgNode(3, 'gaps')
        const lookaheadNode = findArgNode(4, 'lookahead')

        const symVal = symNode ? toStr(evalExpr(symNode, scope)) : ''
        const tfVal = tfNode ? toStr(evalExpr(tfNode, scope)) : ''
        const gapsVal = gapsNode && toStr(evalExpr(gapsNode, scope)) === 'gaps_on' ? 'gaps_on' : 'gaps_off'
        const lookVal = lookaheadNode && toStr(evalExpr(lookaheadNode, scope)) === 'lookahead_on' ? 'lookahead_on' : 'lookahead_off'

        const { bars: secBars, period } = resolveSecurityBars(
          symVal,
          tfVal,
          bars,
          options.ticker ?? 'CHART',
          options.securityData
        )

        if (!exprNode || secBars.length === 0) {
          aligned = new Array<PineValue>(barCount).fill(null)
        } else {
          // Run expression AST on secBars in an isolated sub-runtime with the same user functions & inputs
          const subValues = evaluateExpressionSeries(
            exprNode,
            secBars,
            Array.from(userFunctions.values()),
            {
              ...options,
              ticker: symVal || options.ticker,
              timeframe: tfVal || options.timeframe,
              maxSteps: Math.max(10_000, maxSteps - stepsUsed)
            }
          )
          aligned = alignSecuritySeries(bars, secBars, subValues, period, gapsVal, lookVal)
        }
        securityCache.set(stateKey, aligned)
      }
      return currentBar < aligned.length ? aligned[currentBar] : null
    }

    // Resolve arguments
    const pos: PineValue[] = []
    const named: Record<string, PineValue> = {}
    for (const a of expr.args) {
      const val = evalExpr(a.value, scope)
      if (a.name) named[a.name] = val
      else pos.push(val)
    }
    const rArgs: ResolvedArgs = { pos, named }

    // Script declaration no-op at runtime (already extracted at compile time)
    if (path === 'indicator' || path === 'study' || path === 'strategy' || path === 'library') {
      return null
    }

    // Tier 3: UDT constructor `TypeName.new(...)` (including `alias.TypeName.new(...)`)
    if (path.endsWith('.new')) {
      const typeKey = path.slice(0, -4)
      const typeDecl = userTypes.get(typeKey)
      if (typeDecl) {
        const fields: Record<string, PineValue> = {}
        for (let i = 0; i < typeDecl.fields.length; i++) {
          const f: TypeDeclStmt['fields'][number] = typeDecl.fields[i]
          if (f.name in named) fields[f.name] = named[f.name]
          else if (i < pos.length) fields[f.name] = pos[i]
          else if (f.defaultValue) fields[f.name] = evalExpr(f.defaultValue, scope)
          else fields[f.name] = null
        }
        const obj: PineObject = { __pineType: 'udt', typeName: typeDecl.name, fields }
        return obj
      }
    }

    // Tier 3: Collection namespaces (array.*, matrix.*, map.*)
    if (path.startsWith('array.')) return collections.handleArray(path.slice(6), rArgs)
    if (path.startsWith('matrix.')) return collections.handleMatrix(path.slice(7), rArgs)
    if (path.startsWith('map.')) return collections.handleMap(path.slice(4), rArgs)

    // Internal request.security capture hook
    if (path === '__capture_sec') {
      const val = arg(rArgs, 0)
      activeSecurityCapture?.(currentBar, val)
      return val
    }

    // Tier 2: timeframe.change(tf)
    if (path === 'timeframe.change') {
      const tfStr = toStr(arg(rArgs, 0, 'timeframe', ''))
      const period = parsePineTimeframe(tfStr)
      if (!period || currentBar < 0 || currentBar >= barCount) return false
      const curBucket = bucketStart(bars[currentBar].timestamp, period)
      const st = getState(stateKey)
      const changed = st.prevBucket !== undefined && st.prevBucket !== curBucket
      st.prevBucket = curBucket
      return changed
    }

    // Tier 2: strategy.* calls
    if (path.startsWith('strategy.')) {
      if (!broker) return null
      return broker.handleCall(path.slice(9), rArgs)
    }

    // Tier 2: drawing objects (line.*, box.*, label.*, table.*)
    if (path.startsWith('line.')) return drawings.handleLine(path.slice(5), rArgs)
    if (path.startsWith('box.')) return drawings.handleBox(path.slice(4), rArgs)
    if (path.startsWith('label.')) return drawings.handleLabel(path.slice(6), rArgs)
    if (path.startsWith('table.')) return drawings.handleTable(path.slice(6), rArgs)

    // Input functions
    if (
      path === 'input' ||
      path === 'input.int' ||
      path === 'input.float' ||
      path === 'input.bool' ||
      path === 'input.string' ||
      path === 'input.source' ||
      path === 'input.color'
    ) {
      let inputIdx = inputOrderBySite.get(expr.callSiteId)
      if (inputIdx === undefined) {
        inputIdx = nextInputSiteIdx++
        inputOrderBySite.set(expr.callSiteId, inputIdx)
      }
      const override = getOverrideInput(inputIdx)
      if (override !== undefined) {
        if (path === 'input.source' && typeof override === 'string' && SOURCE_NAMES.has(override)) {
          return barSeriesValue(bars, currentBar, override)
        }
        if (path === 'input.color' && typeof override === 'string') {
          return makeColor(override)
        }
        if (path === 'input.bool') return Boolean(override)
        if (path === 'input.int') return Math.round(Number(override))
        if (path === 'input.float') return Number(override)
        return override
      }
      return arg(rArgs, 0, 'defval')
    }

    // Core builtins
    if (path === 'na') return isNa(arg(rArgs, 0))
    if (path === 'nz') {
      const v = arg(rArgs, 0, 'source')
      const rep = arg(rArgs, 1, 'replacement', 0)
      return isNa(v) ? rep : v
    }
    if (path === 'fixnan') {
      const v = arg(rArgs, 0, 'source')
      const st = getState(stateKey)
      if (!isNa(v)) st.last = v
      return st.last ?? null
    }
    if (path === 'float') return toNum(arg(rArgs, 0))
    if (path === 'int') {
      const n = toNum(arg(rArgs, 0))
      return n === null ? null : Math.trunc(n)
    }
    if (path === 'bool') return toBool(arg(rArgs, 0))
    if (path === 'string' || path === 'str.tostring') return toStr(arg(rArgs, 0))
    if (path === 'str.length') return toStr(arg(rArgs, 0)).length
    if (path === 'str.contains') return toStr(arg(rArgs, 0)).includes(toStr(arg(rArgs, 1)))
    if (path === 'str.tonumber') {
      const n = Number(toStr(arg(rArgs, 0)))
      return Number.isFinite(n) ? n : null
    }
    if (path === 'str.format') {
      const fmt = toStr(arg(rArgs, 0, 'formatString', ''))
      return fmt.replace(/\{(\d+)(?:,[^}]*)?\}/g, (_m, idxStr) => {
        const idx = Number(idxStr) + 1
        return idx < rArgs.pos.length ? toStr(rArgs.pos[idx]) : ''
      })
    }
    if (path === 'log.info' || path === 'log.warning' || path === 'log.error') {
      if (logs.length < 500) {
        const rawMsg = toStr(arg(rArgs, 0, 'message', ''))
        const formatted = rArgs.pos.length > 1
          ? rawMsg.replace(/\{(\d+)(?:,[^}]*)?\}/g, (_m, idxStr) => {
              const idx = Number(idxStr) + 1
              return idx < rArgs.pos.length ? toStr(rArgs.pos[idx]) : ''
            })
          : rawMsg
        const level = path === 'log.error' ? 'error' : path === 'log.warning' ? 'warning' : 'info'
        logs.push({
          barIndex: currentBar,
          time: bars[currentBar]?.timestamp ?? 0,
          level,
          message: formatted
        })
      }
      return null
    }
    if (path === 'color') {
      const c = toColorString(arg(rArgs, 0))
      return c ? makeColor(c) : null
    }

    // Namespace builtins
    if (path.startsWith('math.')) {
      return evalMathBuiltin(path.slice(5), rArgs)
    }
    if (path.startsWith('color.')) {
      return evalColorBuiltin(path.slice(6), rArgs)
    }
    if (path.startsWith('ta.')) {
      return evalTaBuiltin(
        path.slice(3),
        rArgs,
        { bars, barIndex: currentBar, getState },
        stateKey
      )
    }

    // Chart output functions
    if (path === 'plot') {
      let plotOut = plotsBySite.get(expr.callSiteId)
      const val = toNum(arg(rArgs, 0, 'series'))
      const colStr = toColorString(arg(rArgs, 2, 'color'))
      if (!plotOut) {
        const id = plots.length
        const titleRaw = arg(rArgs, 1, 'title')
        const title = typeof titleRaw === 'string' && titleRaw.length > 0 ? titleRaw : `Plot ${id + 1}`
        const lw = Math.max(1, Math.round(toNum(arg(rArgs, 3, 'linewidth', 1)) ?? 1))
        const styleRaw = arg(rArgs, 4, 'style', 'line')
        const style = (typeof styleRaw === 'string' ? styleRaw : 'line') as PinePlotStyle
        const offset = Math.round(toNum(arg(rArgs, -1, 'offset', 0)) ?? 0)
        const histbase = toNum(arg(rArgs, -1, 'histbase', 0)) ?? 0
        const defaultColor = colStr ?? DEFAULT_PLOT_COLORS[id % DEFAULT_PLOT_COLORS.length]
        plotOut = {
          id,
          key: `p${id}`,
          title,
          style,
          linewidth: lw,
          offset,
          histbase,
          defaultColor,
          values: new Array<number | undefined>(barCount),
          colors: new Array<string | undefined>(barCount)
        }
        plotsBySite.set(expr.callSiteId, plotOut)
        plots.push(plotOut)
      }
      plotOut.values[currentBar] = val === null ? undefined : val
      plotOut.colors[currentBar] = colStr
      const handle: PineHandle = { __pineType: 'plot', id: plotOut.id }
      return handle
    }

    if (path === 'hline') {
      let hlineOut = hlinesBySite.get(expr.callSiteId)
      if (!hlineOut) {
        const id = hlines.length
        const price = toNum(arg(rArgs, 0, 'price')) ?? 0
        const titleRaw = arg(rArgs, 1, 'title')
        const title = typeof titleRaw === 'string' && titleRaw.length > 0 ? titleRaw : `HLine ${id + 1}`
        const color = toColorString(arg(rArgs, 2, 'color')) ?? '#787b86'
        const lsRaw = arg(rArgs, 3, 'linestyle', 'dashed')
        const linestyle = (typeof lsRaw === 'string' ? lsRaw : 'dashed') as PineHlineStyle
        const linewidth = Math.max(1, Math.round(toNum(arg(rArgs, 4, 'linewidth', 1)) ?? 1))
        hlineOut = { id, price, title, color, linestyle, linewidth }
        hlinesBySite.set(expr.callSiteId, hlineOut)
        hlines.push(hlineOut)
      }
      const handle: PineHandle = { __pineType: 'hline', id: hlineOut.id }
      return handle
    }

    if (path === 'fill') {
      const h1 = arg(rArgs, 0, 'plot1') ?? arg(rArgs, 0, 'hline1')
      const h2 = arg(rArgs, 1, 'plot2') ?? arg(rArgs, 1, 'hline2')
      const colStr = toColorString(arg(rArgs, 2, 'color'))
      if (
        h1 && typeof h1 === 'object' && '__pineType' in h1 &&
        h2 && typeof h2 === 'object' && '__pineType' in h2 &&
        (h1.__pineType === 'plot' || h1.__pineType === 'hline') &&
        h1.__pineType === h2.__pineType
      ) {
        let fillOut = fillsBySite.get(expr.callSiteId)
        if (!fillOut) {
          const titleRaw = arg(rArgs, 3, 'title')
          fillOut = {
            targetType: h1.__pineType,
            id1: h1.id,
            id2: h2.id,
            title: typeof titleRaw === 'string' ? titleRaw : '',
            defaultColor: colStr ?? 'rgba(33, 150, 243, 0.15)',
            colors: new Array<string | undefined>(barCount)
          }
          fillsBySite.set(expr.callSiteId, fillOut)
          fills.push(fillOut)
        }
        fillOut.colors[currentBar] = colStr
      }
      return null
    }

    if (path === 'bgcolor') {
      const colStr = toColorString(arg(rArgs, 0, 'color'))
      let bgOut = bgBySite.get(expr.callSiteId)
      if (!bgOut) {
        const titleRaw = arg(rArgs, -1, 'title')
        const offset = Math.round(toNum(arg(rArgs, -1, 'offset', 0)) ?? 0)
        bgOut = {
          title: typeof titleRaw === 'string' ? titleRaw : '',
          offset,
          colors: new Array<string | undefined>(barCount)
        }
        bgBySite.set(expr.callSiteId, bgOut)
        bgcolors.push(bgOut)
      }
      bgOut.colors[currentBar] = colStr
      return null
    }

    if (path === 'plotshape' || path === 'plotchar') {
      const isChar = path === 'plotchar'
      const rawVal = arg(rArgs, 0, 'series')
      const colStr = toColorString(arg(rArgs, -1, 'color'))
      const txtColStr = toColorString(arg(rArgs, -1, 'textcolor'))
      let shapeOut = shapesBySite.get(expr.callSiteId)
      if (!shapeOut) {
        const titleRaw = arg(rArgs, 1, 'title')
        const styleOrChar = isChar
          ? toStr(arg(rArgs, 2, 'char', '★'))
          : toStr(arg(rArgs, 2, 'style', 'xcross'))
        const locRaw = arg(rArgs, 3, 'location', 'abovebar')
        const textRaw = arg(rArgs, -1, 'text')
        const sizeRaw = arg(rArgs, -1, 'size', 'small')
        const offset = Math.round(toNum(arg(rArgs, -1, 'offset', 0)) ?? 0)
        shapeOut = {
          kind: isChar ? 'char' : 'shape',
          title: typeof titleRaw === 'string' ? titleRaw : '',
          style: isChar ? 'char' : styleOrChar,
          char: isChar ? styleOrChar : undefined,
          location: (typeof locRaw === 'string' ? locRaw : 'abovebar') as PineShapeLocation,
          text: typeof textRaw === 'string' ? textRaw : undefined,
          size: typeof sizeRaw === 'string' ? sizeRaw : 'small',
          offset,
          defaultColor: colStr ?? '#2196f3',
          defaultTextColor: txtColStr ?? '#ffffff',
          values: new Array<number | boolean | undefined>(barCount),
          colors: new Array<string | undefined>(barCount),
          textColors: new Array<string | undefined>(barCount)
        }
        shapesBySite.set(expr.callSiteId, shapeOut)
        shapes.push(shapeOut)
      }
      if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
        shapeOut.values[currentBar] = rawVal
      } else if (typeof rawVal === 'boolean') {
        shapeOut.values[currentBar] = rawVal ? true : undefined
      } else {
        shapeOut.values[currentBar] = undefined
      }
      shapeOut.colors[currentBar] = colStr
      shapeOut.textColors[currentBar] = txtColStr
      return null
    }

    if (path === 'alertcondition') {
      const cond = toBool(arg(rArgs, 0, 'condition'))
      let alertOut = alertsBySite.get(expr.callSiteId)
      if (!alertOut) {
        const titleRaw = arg(rArgs, 1, 'title', 'Alert')
        const msgRaw = arg(rArgs, 2, 'message', '')
        alertOut = {
          title: typeof titleRaw === 'string' ? titleRaw : 'Alert',
          message: typeof msgRaw === 'string' ? msgRaw : '',
          triggers: new Array<boolean>(barCount).fill(false)
        }
        alertsBySite.set(expr.callSiteId, alertOut)
        alertConditions.push(alertOut)
      }
      alertOut.triggers[currentBar] = cond
      return null
    }

    // User-defined function call
    const fnDecl: FuncDeclStmt | undefined = userFunctions.get(path)
    if (fnDecl) {
      return invokeUserFunction(fnDecl, pos, named, scope, expr.callSiteId, expr.loc)
    }

    throw new PineError(
      `Unknown function '${path}'`,
      'runtime',
      expr.loc.line,
      expr.loc.column,
      'UNKNOWN_FUNCTION'
    )
  }

  const evalExpr = (expr: ExprNode, scope: Scope): PineValue => {
    tickStep(expr.loc.line, expr.loc.column)

    switch (expr.kind) {
      case 'NumberLiteral': return expr.value
      case 'StringLiteral': return expr.value
      case 'BoolLiteral': return expr.value
      case 'ColorLiteral': return makeColor(expr.value)
      case 'NaLiteral': return null

      case 'Ident': {
        const found = lookupVar(scope, expr.name)
        if (found.found) return found.value
        const builtin = evalBuiltinIdentifier(expr.name, currentBar)
        if (builtin !== undefined) return builtin
        return null
      }

      case 'Member':
        return evalMember(expr, scope, currentBar)

      case 'Unary': {
        const v = evalExpr(expr.argument, scope)
        if (expr.operator === 'not') return !toBool(v)
        const n = toNum(v)
        if (n === null) return null
        return expr.operator === '-' ? -n : +n
      }

      case 'Binary': {
        if (expr.operator === 'and') {
          const l = toBool(evalExpr(expr.left, scope))
          return l ? toBool(evalExpr(expr.right, scope)) : false
        }
        if (expr.operator === 'or') {
          const l = toBool(evalExpr(expr.left, scope))
          return l ? true : toBool(evalExpr(expr.right, scope))
        }
        const lv = evalExpr(expr.left, scope)
        const rv = evalExpr(expr.right, scope)

        if (expr.operator === '+' && (typeof lv === 'string' || typeof rv === 'string')) {
          return toStr(lv) + toStr(rv)
        }
        if (expr.operator === '==' || expr.operator === '!=') {
          const eq = pineValuesEqual(lv, rv)
          return expr.operator === '==' ? eq : !eq
        }

        const ln = toNum(lv)
        const rn = toNum(rv)
        if (ln === null || rn === null) {
          // Comparisons with na return false; arithmetic with na returns na
          if (expr.operator === '<' || expr.operator === '<=' || expr.operator === '>' || expr.operator === '>=') {
            return false
          }
          return null
        }

        switch (expr.operator) {
          case '+': return ln + rn
          case '-': return ln - rn
          case '*': return ln * rn
          case '/': return rn === 0 ? null : ln / rn
          case '%': return rn === 0 ? null : ln % rn
          case '<': return ln < rn
          case '<=': return ln <= rn
          case '>': return ln > rn
          case '>=': return ln >= rn
        }
      }

      case 'Ternary': {
        const cond = toBool(evalExpr(expr.test, scope))
        return cond ? evalExpr(expr.consequent, scope) : evalExpr(expr.alternate, scope)
      }

      case 'Call':
        return evalCall(expr, scope)

      case 'Subscript': {
        const offsetRaw = toNum(evalExpr(expr.index, scope))
        const offset = offsetRaw === null ? -1 : Math.floor(offsetRaw)

        // Fast path for built-in series identifiers (`close[1]`, `high[2]`)
        if (expr.target.kind === 'Ident') {
          const name = expr.target.name
          const found = lookupVar(scope, name)
          if (!found.found && (SOURCE_NAMES.has(name) || name === 'time' || name === 'bar_index')) {
            if (offset < 0 || currentBar - offset < 0) return null
            return barSeriesValue(bars, currentBar - offset, name)
          }
          // Fast path for top-level variables with recorded history
          if (callDepth === 0 && topVarHistory.has(name)) {
            if (offset < 0) return null
            if (offset === 0) return found.value
            const hist = topVarHistory.get(name)!
            const idx = currentBar - offset
            return idx >= 0 && idx < hist.length ? hist[idx] : null
          }
        }

        // General path: evaluate target on every bar and record per-call-site history
        const curVal = evalExpr(expr.target, scope)
        const histKey = `${callPathPrefix}#sub:${expr.callSiteId}`
        let hist = subscriptHistory.get(histKey)
        if (!hist) {
          hist = new Array<PineValue>(barCount).fill(null)
          subscriptHistory.set(histKey, hist)
        }
        hist[currentBar] = curVal
        if (offset < 0) return null
        const targetIdx = currentBar - offset
        return targetIdx >= 0 && targetIdx < hist.length ? hist[targetIdx] : null
      }

      case 'IfExpr': {
        for (const br of expr.branches) {
          if (toBool(evalExpr(br.test, scope))) {
            const child: Scope = { vars: new Map(), parent: scope }
            let last: PineValue = null
            for (const s of br.body) last = evalStmt(s, child, false)
            return last
          }
        }
        if (expr.alternate) {
          const child: Scope = { vars: new Map(), parent: scope }
          let last: PineValue = null
          for (const s of expr.alternate) last = evalStmt(s, child, false)
          return last
        }
        return null
      }

      case 'ForExpr':
        return evalForLoop(expr.iterator, expr.start, expr.end, expr.step, expr.body, scope)

      case 'ForInExpr':
        return evalForInLoop(expr.indexName, expr.valueName, expr.iterable, expr.body, scope)

      case 'WhileExpr':
        return evalWhileLoop(expr.test, expr.body, scope)

      case 'SwitchExpr':
        return evalSwitch(expr.discriminant, expr.cases, scope)

      case 'Tuple':
        return makeTuple(expr.elements.map(e => evalExpr(e, scope)))
    }
  }

  const evalForLoop = (
    iterator: string,
    startExpr: ExprNode,
    endExpr: ExprNode,
    stepExpr: ExprNode | undefined,
    body: StmtNode[],
    scope: Scope
  ): PineValue => {
    const startVal = toNum(evalExpr(startExpr, scope))
    const endVal = toNum(evalExpr(endExpr, scope))
    if (startVal === null || endVal === null) return null
    const stepRaw = stepExpr ? toNum(evalExpr(stepExpr, scope)) : (startVal <= endVal ? 1 : -1)
    if (stepRaw === null || stepRaw === 0) return null
    let last: PineValue = null
    const ascending = stepRaw > 0
    for (let i = startVal; ascending ? i <= endVal : i >= endVal; i += stepRaw) {
      tickStep(startExpr.loc.line, startExpr.loc.column)
      const iterScope: Scope = { vars: new Map([[iterator, i]]), parent: scope }
      try {
        for (const s of body) last = evalStmt(s, iterScope, false)
      } catch (sig) {
        if (sig instanceof BreakSignal) break
        if (sig instanceof ContinueSignal) continue
        throw sig
      }
    }
    return last
  }

  const evalForInLoop = (
    indexName: string | undefined,
    valueName: string,
    iterableExpr: ExprNode,
    body: StmtNode[],
    scope: Scope
  ): PineValue => {
    const iterVal = evalExpr(iterableExpr, scope)
    const items = collections.getArrayValues(iterVal)
    if (!items) return null
    let last: PineValue = null
    for (let i = 0; i < items.length; i++) {
      tickStep(iterableExpr.loc.line, iterableExpr.loc.column)
      const iterScope: Scope = { vars: new Map([[valueName, items[i]]]), parent: scope }
      if (indexName) iterScope.vars.set(indexName, i)
      try {
        for (const s of body) last = evalStmt(s, iterScope, false)
      } catch (sig) {
        if (sig instanceof BreakSignal) break
        if (sig instanceof ContinueSignal) continue
        throw sig
      }
    }
    return last
  }

  const evalWhileLoop = (testExpr: ExprNode, body: StmtNode[], scope: Scope): PineValue => {
    let last: PineValue = null
    while (toBool(evalExpr(testExpr, scope))) {
      tickStep(testExpr.loc.line, testExpr.loc.column)
      const iterScope: Scope = { vars: new Map(), parent: scope }
      try {
        for (const s of body) last = evalStmt(s, iterScope, false)
      } catch (sig) {
        if (sig instanceof BreakSignal) break
        if (sig instanceof ContinueSignal) continue
        throw sig
      }
    }
    return last
  }

  const evalSwitch = (
    discriminant: ExprNode | undefined,
    cases: SwitchCase[],
    scope: Scope
  ): PineValue => {
    const discVal = discriminant ? evalExpr(discriminant, scope) : undefined
    for (const c of cases) {
      let matched = false
      if (!c.test) {
        matched = true
      } else if (discriminant) {
        matched = pineValuesEqual(discVal!, evalExpr(c.test, scope))
      } else {
        matched = toBool(evalExpr(c.test, scope))
      }
      if (matched) {
        const child: Scope = { vars: new Map(), parent: scope }
        let last: PineValue = null
        for (const s of c.body) last = evalStmt(s, child, false)
        return last
      }
    }
    return null
  }

  const recordTopVar = (name: string, val: PineValue): void => {
    let hist = topVarHistory.get(name)
    if (!hist) {
      hist = new Array<PineValue>(barCount).fill(null)
      topVarHistory.set(name, hist)
    }
    hist[currentBar] = val
  }

  const evalStmt = (stmt: StmtNode, scope: Scope, isTopLevel: boolean): PineValue => {
    tickStep(stmt.loc.line, stmt.loc.column)

    switch (stmt.kind) {
      case 'FuncDecl': {
        if (stmt.isMethod) userMethods.set(stmt.name, stmt)
        else userFunctions.set(stmt.name, stmt)
        return null
      }

      case 'TypeDecl': {
        userTypes.set(stmt.name, stmt)
        return null
      }

      case 'EnumDecl': {
        userEnums.set(stmt.name, stmt)
        return null
      }

      case 'Import': {
        if (!importedLibraries.has(stmt.alias)) {
          const libs = options.libraries ?? {}
          const lastSeg = stmt.path.split('/').filter(Boolean).pop() ?? stmt.path
          const libSource = libs[stmt.path] ?? libs[lastSeg]
          if (!libSource) {
            throw new PineError(
              `Imported library '${stmt.path}' was not provided in options.libraries.`,
              'runtime',
              stmt.loc.line,
              stmt.loc.column,
              'MISSING_LIBRARY'
            )
          }
          const libCompiled = compilePineScript(libSource)
          for (const libStmt of libCompiled.ast.body) {
            if (libStmt.kind === 'FuncDecl' && libStmt.isExport) {
              if (libStmt.isMethod) userMethods.set(libStmt.name, libStmt)
              else userFunctions.set(`${stmt.alias}.${libStmt.name}`, libStmt)
            } else if (libStmt.kind === 'TypeDecl' && libStmt.isExport) {
              userTypes.set(`${stmt.alias}.${libStmt.name}`, libStmt)
            } else if (libStmt.kind === 'EnumDecl' && libStmt.isExport) {
              userEnums.set(`${stmt.alias}.${libStmt.name}`, libStmt)
            }
          }
          importedLibraries.add(stmt.alias)
        }
        return null
      }

      case 'VarDecl': {
        let val: PineValue
        if (stmt.storage === 'var' || stmt.storage === 'varip') {
          const store = stmt.storage === 'varip' ? activeVaripRef.map : varPersistence
          const persistKey = `${callPathPrefix}#${stmt.storage}:${stmt.name}@${stmt.loc.line}:${stmt.loc.column}`
          if (!store.has(persistKey)) {
            val = evalExpr(stmt.init, scope)
            store.set(persistKey, val)
          } else {
            val = store.get(persistKey)!
          }
          scope.vars.set(stmt.name, val)
          scope.vars.set(`__persist:${stmt.name}`, persistKey)
          scope.vars.set(`__persistKind:${stmt.name}`, stmt.storage)
        } else {
          val = evalExpr(stmt.init, scope)
          scope.vars.set(stmt.name, val)
        }
        if (isTopLevel) recordTopVar(stmt.name, val)
        return val
      }

      case 'TupleDecl': {
        const res = evalExpr(stmt.init, scope)
        const items = isPineTuple(res) ? res.items : [res]
        for (let i = 0; i < stmt.names.length; i++) {
          const name = stmt.names[i]
          if (name === '_') continue
          const v = i < items.length ? items[i] : null
          scope.vars.set(name, v)
          if (isTopLevel) recordTopVar(name, v)
        }
        return res
      }

      case 'Reassign': {
        const rhs = evalExpr(stmt.value, scope)
        let nextVal: PineValue = rhs
        if (stmt.operator !== ':=') {
          const prev = lookupVar(scope, stmt.name).value
          const ln = toNum(prev)
          const rn = toNum(rhs)
          if (ln === null || rn === null) {
            nextVal = null
          } else {
            switch (stmt.operator) {
              case '+=': nextVal = ln + rn; break
              case '-=': nextVal = ln - rn; break
              case '*=': nextVal = ln * rn; break
              case '/=': nextVal = rn === 0 ? null : ln / rn; break
              case '%=': nextVal = rn === 0 ? null : ln % rn; break
            }
          }
        }
        if (!assignVar(scope, stmt.name, nextVal)) {
          throw new PineError(
            `Cannot reassign undeclared variable '${stmt.name}'`,
            'runtime',
            stmt.loc.line,
            stmt.loc.column,
            'UNDECLARED_VARIABLE'
          )
        }
        // Update var / varip persistence if this variable is persistent
        const persistKey = lookupVar(scope, `__persist:${stmt.name}`).value
        const persistKind = lookupVar(scope, `__persistKind:${stmt.name}`).value
        if (typeof persistKey === 'string') {
          if (persistKind === 'varip') activeVaripRef.map.set(persistKey, nextVal)
          else varPersistence.set(persistKey, nextVal)
        }
        if (isTopLevel) recordTopVar(stmt.name, nextVal)
        return nextVal
      }

      case 'FieldReassign': {
        const objVal = evalExpr(stmt.object, scope)
        const rhs = evalExpr(stmt.value, scope)
        if (!isPineObject(objVal)) {
          throw new PineError(
            `Cannot assign field '${stmt.property}' on non-object value`,
            'runtime',
            stmt.loc.line,
            stmt.loc.column,
            'INVALID_FIELD_ASSIGN'
          )
        }
        let nextVal: PineValue = rhs
        if (stmt.operator !== ':=') {
          const ln = toNum(objVal.fields[stmt.property])
          const rn = toNum(rhs)
          if (ln === null || rn === null) {
            nextVal = null
          } else {
            switch (stmt.operator) {
              case '+=': nextVal = ln + rn; break
              case '-=': nextVal = ln - rn; break
              case '*=': nextVal = ln * rn; break
              case '/=': nextVal = rn === 0 ? null : ln / rn; break
              case '%=': nextVal = rn === 0 ? null : ln % rn; break
            }
          }
        }
        objVal.fields[stmt.property] = nextVal
        return nextVal
      }

      case 'ForStmt':
        return evalForLoop(stmt.iterator, stmt.start, stmt.end, stmt.step, stmt.body, scope)

      case 'ForInStmt':
        return evalForInLoop(stmt.indexName, stmt.valueName, stmt.iterable, stmt.body, scope)

      case 'WhileStmt':
        return evalWhileLoop(stmt.test, stmt.body, scope)

      case 'SwitchStmt':
        return evalSwitch(stmt.discriminant, stmt.cases, scope)

      case 'BreakStmt':
        throw new BreakSignal()

      case 'ContinueStmt':
        throw new ContinueSignal()

      case 'IfStmt': {
        for (const br of stmt.branches) {
          if (toBool(evalExpr(br.test, scope))) {
            const child: Scope = { vars: new Map(), parent: scope }
            let last: PineValue = null
            for (const s of br.body) last = evalStmt(s, child, false)
            return last
          }
        }
        if (stmt.alternate) {
          const child: Scope = { vars: new Map(), parent: scope }
          let last: PineValue = null
          for (const s of stmt.alternate) last = evalStmt(s, child, false)
          return last
        }
        return null
      }

      case 'ExprStmt':
        return evalExpr(stmt.expr, scope)
    }
  }

  // Execute program bar-by-bar
  // Note: when running inside PineLiveSession, `varip` state is shared ONLY on the forming bar
  // while historical bars replay with fresh local `varip` so historical values don't double-increment.
  for (currentBar = 0; currentBar < barCount; currentBar++) {
    if (liveVarip && currentBar === barCount - 1) {
      // Seed liveVarip with any keys initialized during history if not yet present
      for (const [k, v] of historyVarip!) {
        if (!liveVarip.has(k)) liveVarip.set(k, v)
      }
      activeVaripRef.map = liveVarip
    }
    if (broker) broker.processBar(bars[currentBar], currentBar)
    const barScope: Scope = { vars: new Map(), parent: null }
    for (const stmt of compiled.ast.body) {
      evalStmt(stmt, barScope, true)
    }
    if (broker) broker.recordBarClose(bars[currentBar])
  }

  const drawingSnapshot = drawings.snapshot()

  const durationMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTimeMs

  return {
    meta,
    inputs: compiled.inputs,
    plots,
    hlines,
    fills,
    bgcolors,
    shapes,
    alertConditions,
    lines: drawingSnapshot.lines,
    boxes: drawingSnapshot.boxes,
    labels: drawingSnapshot.labels,
    tables: drawingSnapshot.tables,
    strategy: broker ? broker.buildReport() : undefined,
    logs,
    diagnostics,
    barCount,
    stepsUsed,
    durationMs
  }
}

/**
 * Evaluates a single AST expression across a target bar series (used by `request.security`).
 * Preserves tuple returns, `ta.*` statefulness, and user-defined functions.
 */
function evaluateExpressionSeries (
  exprNode: ExprNode,
  secBars: KLineData[],
  userFuncs: FuncDeclStmt[],
  options: PineRunOptions
): PineValue[] {
  const captured: PineValue[] = new Array<PineValue>(secBars.length).fill(null)
  const syntheticCompiled: CompiledPineScript = {
    source: '',
    ast: {
      kind: 'Program',
      version: 5,
      body: [
        ...userFuncs,
        {
          kind: 'ExprStmt',
          expr: {
            kind: 'Call',
            callee: { kind: 'Ident', name: '__capture_sec', loc: exprNode.loc },
            args: [{ value: exprNode }],
            callSiteId: 999_999,
            loc: exprNode.loc
          },
          loc: exprNode.loc
        }
      ]
    },
    meta: { kind: 'indicator', title: 'sec', shorttitle: 'sec', overlay: false, version: 5 },
    inputs: [],
    diagnostics: []
  }

  // Run using internal capture hook
  executeWithCapture(syntheticCompiled, secBars, options, (idx, val) => {
    captured[idx] = val
  })
  return captured
}

// Internal hook for request.security expression series capture
let activeSecurityCapture: ((barIndex: number, val: PineValue) => void) | null = null

function executeWithCapture (
  compiled: CompiledPineScript,
  bars: KLineData[],
  options: PineRunOptions,
  onCapture: (barIndex: number, val: PineValue) => void
): void {
  const prev = activeSecurityCapture
  activeSecurityCapture = onCapture
  try {
    executePineScript(compiled, bars, options)
  } finally {
    activeSecurityCapture = prev
  }
}
