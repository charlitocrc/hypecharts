import { lexPine } from './lexer'
import {
  PineError,
  type CallArg,
  type ExprNode,
  type FuncParam,
  type IfBranch,
  type PineDiagnostic,
  type ProgramNode,
  type SourceLoc,
  type StmtNode,
  type SwitchCase,
  type Token,
  type TokenType,
  type TypeFieldDef
} from './types'

const TYPE_QUALIFIERS = new Set(['const', 'simple', 'series'])
const BUILTIN_TYPE_NAMES = new Set([
  'int', 'float', 'bool', 'string', 'color', 'line', 'label', 'box', 'table',
  'plot', 'hline', 'array', 'matrix', 'map'
])

export interface ParseResult {
  ast: ProgramNode
  diagnostics: PineDiagnostic[]
}

export function parsePine (source: string): ParseResult {
  const { tokens, version, warnings } = lexPine(source)
  const diagnostics: PineDiagnostic[] = warnings.map(w => ({
    level: 'warning',
    message: w.message,
    line: w.line,
    column: w.column
  }))

  let pos = 0
  let nextCallSiteId = 1

  const peek = (offset = 0): Token => tokens[Math.min(pos + offset, tokens.length - 1)]
  const advance = (): Token => tokens[pos < tokens.length ? pos++ : tokens.length - 1]
  const locOf = (t: Token): SourceLoc => ({ line: t.line, column: t.column })

  const match = (type: TokenType, value?: string): boolean => {
    const t = peek()
    if (t.type !== type) return false
    if (value !== undefined && t.value !== value) return false
    pos++
    return true
  }

  const expect = (type: TokenType, value?: string, msg?: string): Token => {
    const t = peek()
    if (t.type !== type || (value !== undefined && t.value !== value)) {
      throw new PineError(
        msg ?? `Expected ${value ?? type}, got ${t.type}${t.value ? ` ('${t.value}')` : ''}`,
        'parse',
        t.line,
        t.column,
        'UNEXPECTED_TOKEN'
      )
    }
    return advance()
  }

  const skipNewlines = (): void => {
    while (peek().type === 'NEWLINE') advance()
  }

  // Consumes optional `<T, U>` generic type arguments, returning the stringified type
  const trySkipGenericArgs = (startOffset = 0): number | null => {
    if (peek(startOffset).type !== 'OP' || peek(startOffset).value !== '<') return null
    let i = startOffset + 1
    let depth = 1
    while (pos + i < tokens.length && depth > 0) {
      const t = tokens[pos + i]
      if (t.type === 'OP' && t.value === '<') depth++
      else if (t.type === 'OP' && t.value === '>') depth--
      else if (t.type === 'NEWLINE' || t.type === 'EOF') return null
      i++
    }
    return depth === 0 ? i : null
  }

  const consumeTypeAnnotation = (): string | undefined => {
    if (peek().type === 'KEYWORD' && TYPE_QUALIFIERS.has(peek().value)) {
      advance()
    }
    if (peek().type !== 'IDENT') return undefined
    // Check if this IDENT [+ optional <...>] is followed by another IDENT (the variable/param name)
    let afterType = 1
    const genEnd = trySkipGenericArgs(1)
    if (genEnd !== null) afterType = genEnd
    // Also support array suffix like `float[]`
    if (peek(afterType).type === 'LBRACKET' && peek(afterType + 1).type === 'RBRACKET') {
      afterType += 2
    }
    if (peek(afterType).type === 'IDENT') {
      const base = advance().value
      for (let k = 1; k < afterType; k++) advance()
      return base
    }
    return undefined
  }

  // Lookahead to detect `funcName(params) =>`
  const isFuncDeclAhead = (): boolean => {
    if (peek().type !== 'IDENT' || peek(1).type !== 'LPAREN') return false
    let i = 2
    let depth = 1
    while (pos + i < tokens.length && depth > 0) {
      const t = tokens[pos + i]
      if (t.type === 'LPAREN') depth++
      else if (t.type === 'RPAREN') depth--
      else if (t.type === 'EOF') return false
      i++
    }
    return pos + i < tokens.length && tokens[pos + i].type === 'ARROW'
  }

  // Lookahead to detect `[a, b, ...] = expr`
  const isTupleDeclAhead = (): boolean => {
    if (peek().type !== 'LBRACKET') return false
    let i = 1
    while (pos + i < tokens.length) {
      const t = tokens[pos + i]
      if (t.type === 'RBRACKET') {
        return pos + i + 1 < tokens.length && tokens[pos + i + 1].type === 'ASSIGN'
      }
      if (t.type !== 'IDENT' && t.type !== 'COMMA') return false
      i++
    }
    return false
  }

  // Lookahead to detect `[qualifier] [type[<...>]] name = expr`
  const isTypedVarDeclAhead = (): boolean => {
    let i = 0
    if (peek(i).type === 'KEYWORD' && TYPE_QUALIFIERS.has(peek(i).value)) {
      i++
    }
    if (peek(i).type === 'IDENT') {
      const isKnownOrCustomType = BUILTIN_TYPE_NAMES.has(peek(i).value) || i > 0 || trySkipGenericArgs(i + 1) !== null
      let next = i + 1
      const genEnd = trySkipGenericArgs(i + 1)
      if (genEnd !== null) next = genEnd
      if (peek(next).type === 'IDENT' && peek(next + 1).type === 'ASSIGN') {
        // Also allow custom PascalCase UDT type annotations like `Point p = Point.new(...)`
        if (isKnownOrCustomType || /^[A-Z]/.test(peek(i).value)) {
          return true
        }
      }
    }
    if (i > 0 && peek(i).type === 'IDENT' && peek(i + 1).type === 'ASSIGN') {
      return true
    }
    return false
  }

  const parseBlock = (): StmtNode[] => {
    skipNewlines()
    expect('INDENT', undefined, 'Expected indented block')
    const stmts: StmtNode[] = []
    skipNewlines()
    while (peek().type !== 'DEDENT' && peek().type !== 'EOF') {
      stmts.push(parseStatement())
      skipNewlines()
    }
    if (peek().type === 'DEDENT') advance()
    return stmts
  }

  const parseFuncDecl = (isMethod = false, isExport = false): StmtNode => {
    const nameTok = expect('IDENT', undefined, 'Expected function name')
    expect('LPAREN')
    const params: FuncParam[] = []
    while (peek().type !== 'RPAREN' && peek().type !== 'EOF') {
      const typeAnnotation = consumeTypeAnnotation()
      const pName = expect('IDENT', undefined, 'Expected parameter name').value
      let defaultValue: ExprNode | undefined
      if (match('ASSIGN')) {
        defaultValue = parseExpression()
      }
      params.push({ name: pName, typeAnnotation, defaultValue })
      if (!match('COMMA')) break
    }
    expect('RPAREN')
    expect('ARROW')

    let body: StmtNode[]
    if (peek().type === 'NEWLINE') {
      body = parseBlock()
    } else {
      const expr = parseExpression()
      body = [{ kind: 'ExprStmt', expr, loc: expr.loc }]
    }

    return {
      kind: 'FuncDecl',
      name: nameTok.value,
      params,
      body,
      isMethod,
      isExport,
      loc: locOf(nameTok)
    }
  }

  const parseTypeDecl = (isExport = false): StmtNode => {
    const typeTok = expect('KEYWORD', 'type')
    const nameTok = expect('IDENT', undefined, 'Expected type name')
    skipNewlines()
    expect('INDENT', undefined, 'Expected indented fields block for `type`')
    const fields: TypeFieldDef[] = []
    skipNewlines()
    while (peek().type !== 'DEDENT' && peek().type !== 'EOF') {
      const typeAnnotation = consumeTypeAnnotation()
      const fieldName = expect('IDENT', undefined, 'Expected field name').value
      let defaultValue: ExprNode | undefined
      if (match('ASSIGN')) {
        defaultValue = parseExpression()
      }
      fields.push({ name: fieldName, typeAnnotation, defaultValue })
      skipNewlines()
    }
    if (peek().type === 'DEDENT') advance()
    return {
      kind: 'TypeDecl',
      name: nameTok.value,
      fields,
      isExport,
      loc: locOf(typeTok)
    }
  }

  const parseEnumDecl = (isExport = false): StmtNode => {
    const enumTok = expect('KEYWORD', 'enum')
    const nameTok = expect('IDENT', undefined, 'Expected enum name')
    skipNewlines()
    expect('INDENT', undefined, 'Expected indented members block for `enum`')
    const members: Array<{ name: string; title?: string }> = []
    skipNewlines()
    while (peek().type !== 'DEDENT' && peek().type !== 'EOF') {
      const memberName = expect('IDENT', undefined, 'Expected enum member name').value
      let title: string | undefined
      if (match('ASSIGN')) {
        title = expect('STRING', undefined, 'Expected string title for enum member').value
      }
      members.push({ name: memberName, title })
      skipNewlines()
    }
    if (peek().type === 'DEDENT') advance()
    return {
      kind: 'EnumDecl',
      name: nameTok.value,
      members,
      isExport,
      loc: locOf(enumTok)
    }
  }

  const parseImportStmt = (): StmtNode => {
    const impTok = expect('KEYWORD', 'import')
    // Parse path like `user/LibName/1` or `LibName`
    let path = ''
    let lastSegment = ''
    while (
      peek().type === 'IDENT' ||
      peek().type === 'NUMBER' ||
      (peek().type === 'OP' && peek().value === '/')
    ) {
      const tok = advance()
      path += tok.value
      if (tok.type === 'IDENT') lastSegment = tok.value
    }
    let alias = lastSegment || path
    if (peek().type === 'KEYWORD' && peek().value === 'as') {
      advance()
      alias = expect('IDENT', undefined, 'Expected alias name after `as`').value
    }
    return { kind: 'Import', path, alias, loc: locOf(impTok) }
  }

  const parseVarDecl = (): StmtNode => {
    const startTok = peek()
    let storage: 'let' | 'var' | 'varip' = 'let'
    if (peek().type === 'KEYWORD' && (peek().value === 'var' || peek().value === 'varip')) {
      storage = advance().value as 'var' | 'varip'
    }
    const typeAnnotation = consumeTypeAnnotation()
    const nameTok = expect('IDENT', undefined, 'Expected variable name')
    expect('ASSIGN', undefined, 'Expected `=` in variable declaration')
    const init = parseExpression()
    return {
      kind: 'VarDecl',
      storage,
      typeAnnotation,
      name: nameTok.value,
      init,
      loc: locOf(startTok)
    }
  }

  const parseTupleDecl = (): StmtNode => {
    const startTok = expect('LBRACKET')
    const names: string[] = []
    while (peek().type !== 'RBRACKET' && peek().type !== 'EOF') {
      names.push(expect('IDENT', undefined, 'Expected identifier in tuple destructuring').value)
      if (!match('COMMA')) break
    }
    expect('RBRACKET')
    expect('ASSIGN')
    const init = parseExpression()
    return {
      kind: 'TupleDecl',
      names,
      init,
      loc: locOf(startTok)
    }
  }

  const parseIfBody = (): { branches: IfBranch[]; alternate?: StmtNode[]; loc: SourceLoc } => {
    const ifTok = expect('KEYWORD', 'if')
    const firstTest = parseExpression()
    const firstBody = parseBlock()
    const branches: IfBranch[] = [{ test: firstTest, body: firstBody }]
    let alternate: StmtNode[] | undefined

    while (true) {
      const saved = pos
      skipNewlines()
      if (peek().type === 'KEYWORD' && peek().value === 'else') {
        advance()
        if (peek().type === 'KEYWORD' && peek().value === 'if') {
          advance()
          const test = parseExpression()
          const body = parseBlock()
          branches.push({ test, body })
          continue
        } else {
          alternate = parseBlock()
          break
        }
      } else {
        pos = saved
        break
      }
    }

    return { branches, alternate, loc: locOf(ifTok) }
  }

  const parseForBody = ():
    | { isIn: false; iterator: string; start: ExprNode; end: ExprNode; step?: ExprNode; body: StmtNode[]; loc: SourceLoc }
    | { isIn: true; indexName?: string; valueName: string; iterable: ExprNode; body: StmtNode[]; loc: SourceLoc } => {
    const forTok = expect('KEYWORD', 'for')

    // `for [idx, val] in arr`
    if (match('LBRACKET')) {
      const indexName = expect('IDENT', undefined, 'Expected index variable name').value
      expect('COMMA')
      const valueName = expect('IDENT', undefined, 'Expected value variable name').value
      expect('RBRACKET')
      expect('KEYWORD', 'in', 'Expected `in` in `for ... in` loop')
      const iterable = parseExpression()
      const body = parseBlock()
      return { isIn: true, indexName, valueName, iterable, body, loc: locOf(forTok) }
    }

    const firstIdent = expect('IDENT', undefined, 'Expected loop variable name').value

    // `for val in arr`
    if (peek().type === 'KEYWORD' && peek().value === 'in') {
      advance()
      const iterable = parseExpression()
      const body = parseBlock()
      return { isIn: true, valueName: firstIdent, iterable, body, loc: locOf(forTok) }
    }

    // `for i = start to end [by step]`
    expect('ASSIGN', undefined, 'Expected `=` in `for` loop')
    const start = parseExpression()
    expect('KEYWORD', 'to', 'Expected `to` in `for` loop')
    const end = parseExpression()
    let step: ExprNode | undefined
    if (peek().type === 'KEYWORD' && peek().value === 'by') {
      advance()
      step = parseExpression()
    }
    const body = parseBlock()
    return { isIn: false, iterator: firstIdent, start, end, step, body, loc: locOf(forTok) }
  }

  const parseWhileBody = (): { test: ExprNode; body: StmtNode[]; loc: SourceLoc } => {
    const whileTok = expect('KEYWORD', 'while')
    const test = parseExpression()
    const body = parseBlock()
    return { test, body, loc: locOf(whileTok) }
  }

  const parseSwitchBody = (): { discriminant?: ExprNode; cases: SwitchCase[]; loc: SourceLoc } => {
    const swTok = expect('KEYWORD', 'switch')
    let discriminant: ExprNode | undefined
    if (peek().type !== 'NEWLINE' && peek().type !== 'INDENT') {
      discriminant = parseExpression()
    }
    skipNewlines()
    expect('INDENT', undefined, 'Expected indented cases block for `switch`')
    const cases: SwitchCase[] = []
    skipNewlines()
    while (peek().type !== 'DEDENT' && peek().type !== 'EOF') {
      let test: ExprNode | undefined
      if (peek().type !== 'ARROW') {
        test = parseExpression()
      }
      expect('ARROW', undefined, 'Expected `=>` in `switch` case')
      let body: StmtNode[]
      if (peek().type === 'NEWLINE') {
        body = parseBlock()
      } else {
        const expr = parseExpression()
        body = [{ kind: 'ExprStmt', expr, loc: expr.loc }]
      }
      cases.push({ test, body })
      skipNewlines()
    }
    if (peek().type === 'DEDENT') advance()
    return { discriminant, cases, loc: locOf(swTok) }
  }

  const parseStatement = (): StmtNode => {
    const t = peek()

    if (t.type === 'KEYWORD') {
      if (t.value === 'export') {
        advance()
        const next = peek()
        if (next.type === 'KEYWORD' && next.value === 'type') return parseTypeDecl(true)
        if (next.type === 'KEYWORD' && next.value === 'enum') return parseEnumDecl(true)
        if (next.type === 'KEYWORD' && next.value === 'method') {
          advance()
          return parseFuncDecl(true, true)
        }
        return parseFuncDecl(false, true)
      }
      if (t.value === 'import') return parseImportStmt()
      if (t.value === 'type') return parseTypeDecl(false)
      if (t.value === 'enum') return parseEnumDecl(false)
      if (t.value === 'method') {
        advance()
        return parseFuncDecl(true, false)
      }
      if (t.value === 'var' || t.value === 'varip') return parseVarDecl()
      if (t.value === 'if') {
        const { branches, alternate, loc } = parseIfBody()
        return { kind: 'IfStmt', branches, alternate, loc }
      }
      if (t.value === 'for') {
        const f = parseForBody()
        return f.isIn
          ? { kind: 'ForInStmt', indexName: f.indexName, valueName: f.valueName, iterable: f.iterable, body: f.body, loc: f.loc }
          : { kind: 'ForStmt', iterator: f.iterator, start: f.start, end: f.end, step: f.step, body: f.body, loc: f.loc }
      }
      if (t.value === 'while') {
        const w = parseWhileBody()
        return { kind: 'WhileStmt', test: w.test, body: w.body, loc: w.loc }
      }
      if (t.value === 'switch') {
        const sw = parseSwitchBody()
        return { kind: 'SwitchStmt', discriminant: sw.discriminant, cases: sw.cases, loc: sw.loc }
      }
      if (t.value === 'break') {
        advance()
        return { kind: 'BreakStmt', loc: locOf(t) }
      }
      if (t.value === 'continue') {
        advance()
        return { kind: 'ContinueStmt', loc: locOf(t) }
      }
    }

    if (isFuncDeclAhead()) {
      return parseFuncDecl(false, false)
    }

    if (isTupleDeclAhead()) {
      return parseTupleDecl()
    }

    if (isTypedVarDeclAhead()) {
      return parseVarDecl()
    }

    // Untyped variable declaration: `name = expr`
    if (t.type === 'IDENT' && peek(1).type === 'ASSIGN') {
      const nameTok = advance()
      advance() // '='
      const init = parseExpression()
      return {
        kind: 'VarDecl',
        storage: 'let',
        name: nameTok.value,
        init,
        loc: locOf(nameTok)
      }
    }

    // Simple reassignment: `name := expr` or `name += expr`, etc.
    if (t.type === 'IDENT' && peek(1).type === 'REASSIGN') {
      const nameTok = advance()
      const opTok = advance()
      const value = parseExpression()
      return {
        kind: 'Reassign',
        name: nameTok.value,
        operator: opTok.value as ':=' | '+=' | '-=' | '*=' | '/=' | '%=',
        value,
        loc: locOf(nameTok)
      }
    }

    const expr = parseExpression()

    // Field reassignment: `obj.field := expr` or `obj.field += expr`
    if (expr.kind === 'Member' && peek().type === 'REASSIGN') {
      const opTok = advance()
      const value = parseExpression()
      return {
        kind: 'FieldReassign',
        object: expr.object,
        property: expr.property,
        operator: opTok.value as ':=' | '+=' | '-=' | '*=' | '/=' | '%=',
        value,
        loc: expr.loc
      }
    }

    return { kind: 'ExprStmt', expr, loc: expr.loc }
  }

  // -------------------------------------------------------------------------
  // Expression precedence climbing
  // -------------------------------------------------------------------------

  const parseExpression = (): ExprNode => parseTernary()

  const parseTernary = (): ExprNode => {
    if (peek().type === 'KEYWORD') {
      if (peek().value === 'if') {
        const { branches, alternate, loc } = parseIfBody()
        return { kind: 'IfExpr', branches, alternate, loc }
      }
      if (peek().value === 'for') {
        const f = parseForBody()
        return f.isIn
          ? { kind: 'ForInExpr', indexName: f.indexName, valueName: f.valueName, iterable: f.iterable, body: f.body, loc: f.loc }
          : { kind: 'ForExpr', iterator: f.iterator, start: f.start, end: f.end, step: f.step, body: f.body, loc: f.loc }
      }
      if (peek().value === 'while') {
        const w = parseWhileBody()
        return { kind: 'WhileExpr', test: w.test, body: w.body, loc: w.loc }
      }
      if (peek().value === 'switch') {
        const sw = parseSwitchBody()
        return { kind: 'SwitchExpr', discriminant: sw.discriminant, cases: sw.cases, loc: sw.loc }
      }
    }
    const expr = parseOr()
    if (match('QUESTION')) {
      const consequent = parseExpression()
      expect('COLON', undefined, 'Expected `:` in ternary expression')
      const alternate = parseExpression()
      return {
        kind: 'Ternary',
        test: expr,
        consequent,
        alternate,
        loc: expr.loc
      }
    }
    return expr
  }

  const parseOr = (): ExprNode => {
    let left = parseAnd()
    while (peek().type === 'KEYWORD' && peek().value === 'or') {
      advance()
      const right = parseAnd()
      left = { kind: 'Binary', operator: 'or', left, right, loc: left.loc }
    }
    return left
  }

  const parseAnd = (): ExprNode => {
    let left = parseEquality()
    while (peek().type === 'KEYWORD' && peek().value === 'and') {
      advance()
      const right = parseEquality()
      left = { kind: 'Binary', operator: 'and', left, right, loc: left.loc }
    }
    return left
  }

  const parseEquality = (): ExprNode => {
    let left = parseComparison()
    while (peek().type === 'OP' && (peek().value === '==' || peek().value === '!=')) {
      const op = advance().value as '==' | '!='
      const right = parseComparison()
      left = { kind: 'Binary', operator: op, left, right, loc: left.loc }
    }
    return left
  }

  const parseComparison = (): ExprNode => {
    let left = parseAdditive()
    while (peek().type === 'OP' && (peek().value === '<' || peek().value === '<=' || peek().value === '>' || peek().value === '>=')) {
      const op = advance().value as '<' | '<=' | '>' | '>='
      const right = parseAdditive()
      left = { kind: 'Binary', operator: op, left, right, loc: left.loc }
    }
    return left
  }

  const parseAdditive = (): ExprNode => {
    let left = parseMultiplicative()
    while (peek().type === 'OP' && (peek().value === '+' || peek().value === '-')) {
      const op = advance().value as '+' | '-'
      const right = parseMultiplicative()
      left = { kind: 'Binary', operator: op, left, right, loc: left.loc }
    }
    return left
  }

  const parseMultiplicative = (): ExprNode => {
    let left = parseUnary()
    while (peek().type === 'OP' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
      const op = advance().value as '*' | '/' | '%'
      const right = parseUnary()
      left = { kind: 'Binary', operator: op, left, right, loc: left.loc }
    }
    return left
  }

  const parseUnary = (): ExprNode => {
    const t = peek()
    if ((t.type === 'OP' && (t.value === '+' || t.value === '-')) || (t.type === 'KEYWORD' && t.value === 'not')) {
      advance()
      const argument = parseUnary()
      return { kind: 'Unary', operator: t.value as '+' | '-' | 'not', argument, loc: locOf(t) }
    }
    return parsePostfix()
  }

  const parsePostfix = (): ExprNode => {
    let expr = parsePrimary()
    while (true) {
      if (match('DOT')) {
        const propTok = expect('IDENT', undefined, 'Expected property name after `.`')
        expr = { kind: 'Member', object: expr, property: propTok.value, loc: expr.loc }
        continue
      }

      // Generic type call like `array.new<float>(5, 0)` or `map.new<string, float>()`
      if (peek().type === 'OP' && peek().value === '<') {
        const genEnd = trySkipGenericArgs(0)
        if (genEnd !== null && peek(genEnd).type === 'LPAREN') {
          for (let k = 0; k < genEnd; k++) advance()
        }
      }

      if (match('LPAREN')) {
        const args: CallArg[] = []
        while (peek().type !== 'RPAREN' && peek().type !== 'EOF') {
          if (peek().type === 'IDENT' && peek(1).type === 'ASSIGN') {
            const argName = advance().value
            advance() // '='
            const value = parseExpression()
            args.push({ name: argName, value })
          } else {
            args.push({ value: parseExpression() })
          }
          if (!match('COMMA')) break
        }
        expect('RPAREN', undefined, 'Expected `)` to close argument list')
        expr = {
          kind: 'Call',
          callee: expr,
          args,
          callSiteId: nextCallSiteId++,
          loc: expr.loc
        }
        continue
      }
      if (match('LBRACKET')) {
        const index = parseExpression()
        expect('RBRACKET', undefined, 'Expected `]` to close history subscript')
        expr = {
          kind: 'Subscript',
          target: expr,
          index,
          callSiteId: nextCallSiteId++,
          loc: expr.loc
        }
        continue
      }
      break
    }
    return expr
  }

  const parsePrimary = (): ExprNode => {
    const t = peek()
    if (t.type === 'NUMBER') {
      advance()
      return { kind: 'NumberLiteral', value: Number(t.value), loc: locOf(t) }
    }
    if (t.type === 'STRING') {
      advance()
      return { kind: 'StringLiteral', value: t.value, loc: locOf(t) }
    }
    if (t.type === 'BOOL') {
      advance()
      return { kind: 'BoolLiteral', value: t.value === 'true', loc: locOf(t) }
    }
    if (t.type === 'COLOR') {
      advance()
      return { kind: 'ColorLiteral', value: t.value, loc: locOf(t) }
    }
    if (t.type === 'NA') {
      advance()
      if (peek().type === 'LPAREN') {
        return { kind: 'Ident', name: 'na', loc: locOf(t) }
      }
      return { kind: 'NaLiteral', loc: locOf(t) }
    }
    if (t.type === 'IDENT') {
      advance()
      return { kind: 'Ident', name: t.value, loc: locOf(t) }
    }
    if (match('LPAREN')) {
      const inner = parseExpression()
      expect('RPAREN', undefined, 'Expected `)`')
      return inner
    }
    if (match('LBRACKET')) {
      const elements: ExprNode[] = []
      while (peek().type !== 'RBRACKET' && peek().type !== 'EOF') {
        elements.push(parseExpression())
        if (!match('COMMA')) break
      }
      expect('RBRACKET', undefined, 'Expected `]` in tuple expression')
      return { kind: 'Tuple', elements, loc: locOf(t) }
    }

    throw new PineError(
      `Unexpected token ${t.type}${t.value ? ` ('${t.value}')` : ''}`,
      'parse',
      t.line,
      t.column,
      'UNEXPECTED_TOKEN'
    )
  }

  const body: StmtNode[] = []
  skipNewlines()
  while (peek().type !== 'EOF') {
    body.push(parseStatement())
    skipNewlines()
  }

  return {
    ast: { kind: 'Program', version, body },
    diagnostics
  }
}
