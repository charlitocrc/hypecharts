import type { KLineData } from 'klinecharts'

export type PinePhase = 'lex' | 'parse' | 'compile' | 'runtime'

export class PineError extends Error {
  readonly phase: PinePhase
  readonly line: number
  readonly column: number
  readonly code: string

  constructor (
    message: string,
    phase: PinePhase,
    line = 1,
    column = 1,
    code = 'PINE_ERROR'
  ) {
    super(`[Pine ${phase} L${line}:${column}] ${message}`)
    this.name = 'PineError'
    this.phase = phase
    this.line = line
    this.column = column
    this.code = code
  }
}

export interface SourceLoc {
  line: number
  column: number
}

// ---------------------------------------------------------------------------
// Lexer tokens
// ---------------------------------------------------------------------------

export type TokenType =
  | 'NUMBER'
  | 'STRING'
  | 'COLOR'
  | 'IDENT'
  | 'BOOL'
  | 'NA'
  | 'KEYWORD'
  | 'OP'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACKET'
  | 'RBRACKET'
  | 'COMMA'
  | 'DOT'
  | 'QUESTION'
  | 'COLON'
  | 'ASSIGN'
  | 'REASSIGN'
  | 'ARROW'
  | 'NEWLINE'
  | 'INDENT'
  | 'DEDENT'
  | 'EOF'

export interface Token {
  type: TokenType
  value: string
  line: number
  column: number
}

// ---------------------------------------------------------------------------
// AST Nodes (Tier 1 + forward-compatible hooks for Tiers 2 & 3)
// ---------------------------------------------------------------------------

export interface ProgramNode {
  kind: 'Program'
  version: number
  body: StmtNode[]
}

export type StmtNode =
  | VarDeclStmt
  | TupleDeclStmt
  | ReassignStmt
  | FieldReassignStmt
  | FuncDeclStmt
  | TypeDeclStmt
  | EnumDeclStmt
  | ImportStmt
  | IfStmt
  | ForStmt
  | ForInStmt
  | WhileStmt
  | SwitchStmt
  | BreakStmt
  | ContinueStmt
  | ExprStmt

export interface VarDeclStmt {
  kind: 'VarDecl'
  storage: 'let' | 'var' | 'varip'
  typeAnnotation?: string
  name: string
  init: ExprNode
  loc: SourceLoc
}

export interface TupleDeclStmt {
  kind: 'TupleDecl'
  names: string[]
  init: ExprNode
  loc: SourceLoc
}

export interface ReassignStmt {
  kind: 'Reassign'
  name: string
  operator: ':=' | '+=' | '-=' | '*=' | '/=' | '%='
  value: ExprNode
  loc: SourceLoc
}

export interface FieldReassignStmt {
  kind: 'FieldReassign'
  object: ExprNode
  property: string
  operator: ':=' | '+=' | '-=' | '*=' | '/=' | '%='
  value: ExprNode
  loc: SourceLoc
}

export interface FuncParam {
  name: string
  typeAnnotation?: string
  defaultValue?: ExprNode
}

export interface FuncDeclStmt {
  kind: 'FuncDecl'
  name: string
  params: FuncParam[]
  body: StmtNode[]
  isMethod?: boolean
  isExport?: boolean
  loc: SourceLoc
}

export interface TypeFieldDef {
  name: string
  typeAnnotation?: string
  defaultValue?: ExprNode
}

export interface TypeDeclStmt {
  kind: 'TypeDecl'
  name: string
  fields: TypeFieldDef[]
  isExport?: boolean
  loc: SourceLoc
}

export interface EnumDeclStmt {
  kind: 'EnumDecl'
  name: string
  members: Array<{ name: string; title?: string }>
  isExport?: boolean
  loc: SourceLoc
}

export interface ImportStmt {
  kind: 'Import'
  path: string
  alias: string
  loc: SourceLoc
}

export interface ForStmt {
  kind: 'ForStmt'
  iterator: string
  start: ExprNode
  end: ExprNode
  step?: ExprNode
  body: StmtNode[]
  loc: SourceLoc
}

export interface ForInStmt {
  kind: 'ForInStmt'
  indexName?: string
  valueName: string
  iterable: ExprNode
  body: StmtNode[]
  loc: SourceLoc
}

export interface WhileStmt {
  kind: 'WhileStmt'
  test: ExprNode
  body: StmtNode[]
  loc: SourceLoc
}

export interface SwitchCase {
  /** Undefined means the default (`=> ...`) branch */
  test?: ExprNode
  body: StmtNode[]
}

export interface SwitchStmt {
  kind: 'SwitchStmt'
  discriminant?: ExprNode
  cases: SwitchCase[]
  loc: SourceLoc
}

export interface BreakStmt {
  kind: 'BreakStmt'
  loc: SourceLoc
}

export interface ContinueStmt {
  kind: 'ContinueStmt'
  loc: SourceLoc
}

export interface IfBranch {
  test: ExprNode
  body: StmtNode[]
}

export interface IfStmt {
  kind: 'IfStmt'
  branches: IfBranch[]
  alternate?: StmtNode[]
  loc: SourceLoc
}

export interface ExprStmt {
  kind: 'ExprStmt'
  expr: ExprNode
  loc: SourceLoc
}

export type ExprNode =
  | NumberLiteral
  | StringLiteral
  | BoolLiteral
  | ColorLiteral
  | NaLiteral
  | IdentExpr
  | MemberExpr
  | UnaryExpr
  | BinaryExpr
  | TernaryExpr
  | CallExpr
  | SubscriptExpr
  | IfExpr
  | ForExpr
  | ForInExpr
  | WhileExpr
  | SwitchExpr
  | TupleExpr

export interface NumberLiteral {
  kind: 'NumberLiteral'
  value: number
  loc: SourceLoc
}

export interface StringLiteral {
  kind: 'StringLiteral'
  value: string
  loc: SourceLoc
}

export interface BoolLiteral {
  kind: 'BoolLiteral'
  value: boolean
  loc: SourceLoc
}

export interface ColorLiteral {
  kind: 'ColorLiteral'
  value: string
  loc: SourceLoc
}

export interface NaLiteral {
  kind: 'NaLiteral'
  loc: SourceLoc
}

export interface IdentExpr {
  kind: 'Ident'
  name: string
  loc: SourceLoc
}

export interface MemberExpr {
  kind: 'Member'
  object: ExprNode
  property: string
  loc: SourceLoc
}

export interface UnaryExpr {
  kind: 'Unary'
  operator: '+' | '-' | 'not'
  argument: ExprNode
  loc: SourceLoc
}

export interface BinaryExpr {
  kind: 'Binary'
  operator: '+' | '-' | '*' | '/' | '%' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'and' | 'or'
  left: ExprNode
  right: ExprNode
  loc: SourceLoc
}

export interface TernaryExpr {
  kind: 'Ternary'
  test: ExprNode
  consequent: ExprNode
  alternate: ExprNode
  loc: SourceLoc
}

export interface CallArg {
  name?: string
  value: ExprNode
}

export interface CallExpr {
  kind: 'Call'
  callee: ExprNode
  args: CallArg[]
  callSiteId: number
  loc: SourceLoc
}

export interface SubscriptExpr {
  kind: 'Subscript'
  target: ExprNode
  index: ExprNode
  callSiteId: number
  loc: SourceLoc
}

export interface IfExpr {
  kind: 'IfExpr'
  branches: IfBranch[]
  alternate?: StmtNode[]
  loc: SourceLoc
}

export interface ForExpr {
  kind: 'ForExpr'
  iterator: string
  start: ExprNode
  end: ExprNode
  step?: ExprNode
  body: StmtNode[]
  loc: SourceLoc
}

export interface ForInExpr {
  kind: 'ForInExpr'
  indexName?: string
  valueName: string
  iterable: ExprNode
  body: StmtNode[]
  loc: SourceLoc
}

export interface WhileExpr {
  kind: 'WhileExpr'
  test: ExprNode
  body: StmtNode[]
  loc: SourceLoc
}

export interface SwitchExpr {
  kind: 'SwitchExpr'
  discriminant?: ExprNode
  cases: SwitchCase[]
  loc: SourceLoc
}

export interface TupleExpr {
  kind: 'Tuple'
  elements: ExprNode[]
  loc: SourceLoc
}

// ---------------------------------------------------------------------------
// Runtime Values & Script Outputs
// ---------------------------------------------------------------------------

export interface PineColor {
  readonly __pineType: 'color'
  readonly rgba: string
}

export interface PineHandle {
  readonly __pineType: 'plot' | 'hline' | 'line' | 'box' | 'label' | 'table' | 'array' | 'matrix' | 'map'
  readonly id: number
}

export interface PineObject {
  readonly __pineType: 'udt'
  readonly typeName: string
  readonly fields: Record<string, PineValue>
}

export interface PineEnumValue {
  readonly __pineType: 'enum'
  readonly enumName: string
  readonly member: string
  readonly title: string
}

export interface PineTuple {
  readonly __pineType: 'tuple'
  readonly items: PineValue[]
}

export type PineValue =
  | number
  | boolean
  | string
  | null
  | PineColor
  | PineHandle
  | PineObject
  | PineEnumValue
  | PineTuple

export type PineInputType = 'int' | 'float' | 'bool' | 'string' | 'source' | 'color'

export interface PineInputDef {
  id: string
  index: number
  type: PineInputType
  title: string
  defval: number | boolean | string
  minval?: number
  maxval?: number
  step?: number
  options?: Array<number | string>
  group?: string
  tooltip?: string
}

export interface PineStrategyConfig {
  initialCapital: number
  defaultQtyType: 'fixed' | 'cash' | 'percent_of_equity'
  defaultQtyValue: number
  commissionType: 'percent' | 'cash_per_contract' | 'cash_per_order'
  commissionValue: number
  slippage: number
  pyramiding: number
}

export interface PineScriptMeta {
  kind: 'indicator' | 'strategy' | 'library'
  title: string
  shorttitle: string
  overlay: boolean
  precision?: number
  format?: string
  version: number
  strategyConfig?: PineStrategyConfig
}

export type PinePlotStyle =
  | 'line'
  | 'stepline'
  | 'histogram'
  | 'columns'
  | 'circles'
  | 'cross'
  | 'area'
  | 'linebr'

export interface PinePlotOutput {
  id: number
  key: string
  title: string
  style: PinePlotStyle
  linewidth: number
  offset: number
  histbase: number
  defaultColor: string
  values: Array<number | undefined>
  colors: Array<string | undefined>
}

export type PineHlineStyle = 'solid' | 'dashed' | 'dotted'

export interface PineHlineOutput {
  id: number
  price: number
  title: string
  color: string
  linestyle: PineHlineStyle
  linewidth: number
}

export interface PineFillOutput {
  targetType: 'plot' | 'hline'
  id1: number
  id2: number
  title: string
  defaultColor: string
  colors: Array<string | undefined>
}

export interface PineBgColorOutput {
  title: string
  offset: number
  colors: Array<string | undefined>
}

export type PineShapeLocation = 'abovebar' | 'belowbar' | 'top' | 'bottom' | 'absolute'

export interface PinePlotShapeOutput {
  kind: 'shape' | 'char'
  title: string
  style: string
  char?: string
  location: PineShapeLocation
  text?: string
  size: string
  offset: number
  defaultColor: string
  defaultTextColor: string
  /** Value per bar: boolean or numeric (for location.absolute) */
  values: Array<number | boolean | undefined>
  colors: Array<string | undefined>
  textColors: Array<string | undefined>
}

export interface PineAlertConditionOutput {
  title: string
  message: string
  triggers: boolean[]
}

// ---------------------------------------------------------------------------
// Tier 2: Drawing Objects (line, box, label, table)
// ---------------------------------------------------------------------------

export interface PineLineObject {
  id: number
  x1: number
  y1: number
  x2: number
  y2: number
  xloc: 'bar_index' | 'bar_time'
  extend: 'none' | 'left' | 'right' | 'both'
  color: string
  style: 'solid' | 'dashed' | 'dotted' | 'arrow_left' | 'arrow_right' | 'arrow_both'
  width: number
  deleted?: boolean
}

export interface PineBoxObject {
  id: number
  left: number
  top: number
  right: number
  bottom: number
  xloc: 'bar_index' | 'bar_time'
  extend: 'none' | 'left' | 'right' | 'both'
  borderColor: string
  borderWidth: number
  borderStyle: 'solid' | 'dashed' | 'dotted'
  bgcolor: string
  text: string
  textColor: string
  textSize: string
  textHalign: 'left' | 'center' | 'right'
  textValign: 'top' | 'center' | 'bottom'
  deleted?: boolean
}

export interface PineLabelObject {
  id: number
  x: number
  y: number
  text: string
  xloc: 'bar_index' | 'bar_time'
  yloc: 'price' | 'abovebar' | 'belowbar'
  color: string
  style: string
  textcolor: string
  size: string
  textalign: 'left' | 'center' | 'right'
  deleted?: boolean
}

export interface PineTableCell {
  text: string
  bgcolor?: string
  textColor?: string
  textHalign?: 'left' | 'center' | 'right'
  textValign?: 'top' | 'center' | 'bottom'
  textSize?: string
}

export interface PineTableObject {
  id: number
  position: string
  columns: number
  rows: number
  bgcolor?: string
  frameColor?: string
  frameWidth: number
  borderColor?: string
  borderWidth: number
  cells: Array<Array<PineTableCell | null>>
  deleted?: boolean
}

// ---------------------------------------------------------------------------
// Tier 2: Strategy Backtest Report
// ---------------------------------------------------------------------------

export interface PineStrategyTrade {
  id: string
  direction: 'long' | 'short'
  entryBarIndex: number
  entryTime: number
  entryPrice: number
  exitBarIndex: number
  exitTime: number
  exitPrice: number
  qty: number
  commission: number
  pnl: number
  pnlPercent: number
  entryComment: string
  exitComment: string
}

export interface PineStrategyMarker {
  barIndex: number
  time: number
  price: number
  action: 'entry_long' | 'entry_short' | 'exit_long' | 'exit_short'
  id: string
  qty: number
  comment: string
  pnl?: number
}

export interface PineStrategyMetrics {
  initialCapital: number
  finalEquity: number
  netProfit: number
  netProfitPercent: number
  grossProfit: number
  grossLoss: number
  profitFactor: number
  maxDrawdown: number
  maxDrawdownPercent: number
  totalTrades: number
  winningTrades: number
  losingTrades: number
  evenTrades: number
  winRate: number
  avgTrade: number
  avgWin: number
  avgLoss: number
  sharpeRatio: number
}

export interface PineStrategyReport {
  config: PineStrategyConfig
  trades: PineStrategyTrade[]
  markers: PineStrategyMarker[]
  equityCurve: number[]
  metrics: PineStrategyMetrics
}

export interface PineLogEntry {
  barIndex: number
  time: number
  level: 'info' | 'warning' | 'error'
  message: string
}

export interface PineDiagnostic {
  level: 'warning' | 'info'
  message: string
  line?: number
  column?: number
}

export interface CompiledPineScript {
  source: string
  ast: ProgramNode
  meta: PineScriptMeta
  inputs: PineInputDef[]
  diagnostics: PineDiagnostic[]
}

export interface PineRunOptions {
  /** Override input values by input title, id, or positional index */
  inputs?: Record<string, number | boolean | string> | Array<number | boolean | string>
  /** Maximum AST evaluation steps before aborting (sandbox protection). Default: 5_000_000 */
  maxSteps?: number
  /** Maximum user function call recursion depth. Default: 64 */
  maxCallDepth?: number
  /** Symbol ticker exposed as syminfo.ticker */
  ticker?: string
  /** Timeframe string exposed as timeframe.period */
  timeframe?: string
  /**
   * Optional pre-fetched bar series for `request.security(symbol, timeframe, expr)`.
   * Looked up by `"SYMBOL|TIMEFRAME"`, `"SYMBOL"`, or `"TIMEFRAME"`.
   * Same-symbol higher timeframes are automatically aggregated from chart bars when omitted.
   */
  securityData?: Record<string, KLineData[]>
  /** Maximum drawing objects per type before oldest is evicted. Default: 500 */
  maxDrawings?: number
  /**
   * Pre-registered Pine library sources for `import user/Lib/1 as alias`.
   * Looked up by full path (`"user/Lib/1"`) or library name (`"Lib"`).
   */
  libraries?: Record<string, string>
  /** @internal Live-tick runtime state for PineLiveSession (var rollback vs varip persistence) */
  _liveContext?: {
    varipStore: Map<string, PineValue>
    isConfirmed: boolean
    isRealtime: boolean
    isNew: boolean
  }
}

export interface PineExecutionResult {
  meta: PineScriptMeta
  inputs: PineInputDef[]
  plots: PinePlotOutput[]
  hlines: PineHlineOutput[]
  fills: PineFillOutput[]
  bgcolors: PineBgColorOutput[]
  shapes: PinePlotShapeOutput[]
  alertConditions: PineAlertConditionOutput[]
  lines: PineLineObject[]
  boxes: PineBoxObject[]
  labels: PineLabelObject[]
  tables: PineTableObject[]
  strategy?: PineStrategyReport
  logs: PineLogEntry[]
  diagnostics: PineDiagnostic[]
  barCount: number
  stepsUsed: number
  durationMs: number
}

export interface PineTemplateOptions {
  /** Override registered indicator name (defaults to sanitized shorttitle/title) */
  name?: string
  /** Optional default run options (maxSteps, ticker, timeframe, etc.) */
  runOptions?: Omit<PineRunOptions, 'inputs'>
  /** Optional callback invoked on each recalculation with full execution result */
  onExecute?: (result: PineExecutionResult, bars: KLineData[]) => void
  /** Optional callback invoked if runtime execution throws */
  onError?: (error: PineError) => void
}
