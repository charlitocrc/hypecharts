import { PineError, type Token } from './types'

const KEYWORDS = new Set([
  'if', 'else', 'var', 'varip', 'and', 'or', 'not',
  'for', 'while', 'switch', 'to', 'by', 'in', 'break', 'continue',
  'type', 'method', 'import', 'export', 'as', 'const', 'simple', 'series', 'enum'
])

const TWO_CHAR_OPS = new Set(['==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%='])
const SINGLE_CHAR_OPS = new Set(['+', '-', '*', '/', '%', '<', '>'])

export interface LexResult {
  tokens: Token[]
  version: number
  warnings: Array<{ message: string; line: number; column: number }>
}

const isDigit = (ch: string): boolean => ch >= '0' && ch <= '9'
const isHex = (ch: string): boolean =>
  (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')
const isIdentStart = (ch: string): boolean =>
  (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_'
const isIdentPart = (ch: string): boolean => isIdentStart(ch) || isDigit(ch)

/**
 * Indentation-aware Pine Script v5/v6 lexer.
 *
 * Pine Script indentation rules:
 * - Blocks (if/else, user functions, loops) are indented by a multiple of 4 spaces (or tabs = 4 spaces).
 * - Lines wrapped inside `(...)` or `[...]` ignore newlines and indentation.
 * - Lines whose indentation is NOT a multiple of 4 (or that follow a trailing operator/comma)
 *   act as line continuations rather than new blocks.
 */
export function lexPine (source: string): LexResult {
  const tokens: Token[] = []
  const warnings: Array<{ message: string; line: number; column: number }> = []
  let version = 5

  const rawLines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const indentStack: number[] = [0]
  let parenDepth = 0

  const lastSignificantToken = (): Token | undefined => {
    for (let i = tokens.length - 1; i >= 0; i--) {
      const t = tokens[i]
      if (t.type !== 'NEWLINE' && t.type !== 'INDENT' && t.type !== 'DEDENT') return t
    }
    return undefined
  }

  const isContinuationOp = (tok: Token | undefined): boolean => {
    if (!tok) return false
    if (tok.type === 'COMMA' || tok.type === 'QUESTION' || tok.type === 'COLON') return true
    if (tok.type === 'OP' || tok.type === 'ASSIGN' || tok.type === 'REASSIGN') return true
    if (tok.type === 'KEYWORD' && (tok.value === 'and' || tok.value === 'or')) return true
    return false
  }

  for (let lineIdx = 0; lineIdx < rawLines.length; lineIdx++) {
    const lineNum = lineIdx + 1
    const rawLine = rawLines[lineIdx]

    // Check //@version=N directive
    const versionMatch = rawLine.match(/^\s*\/\/@version=(\d+)/)
    if (versionMatch) {
      version = parseInt(versionMatch[1], 10)
      if (version < 5) {
        warnings.push({
          message: `Pine Script v${version} detected; runtime targets v5/v6 semantics.`,
          line: lineNum,
          column: 1
        })
      }
      continue
    }

    // Measure leading indentation (tabs count as 4 spaces per Pine spec)
    let pos = 0
    let indent = 0
    while (pos < rawLine.length) {
      const ch = rawLine[pos]
      if (ch === ' ') { indent += 1; pos++ }
      else if (ch === '\t') { indent += 4; pos++ }
      else break
    }

    // Skip blank or comment-only lines
    if (pos >= rawLine.length || (rawLine[pos] === '/' && rawLine[pos + 1] === '/')) {
      continue
    }

    // Handle indentation changes only when outside brackets/parens
    if (parenDepth === 0) {
      const prevTok = lastSignificantToken()
      const currentIndent = indentStack[indentStack.length - 1]
      const isLineContinuation =
        isContinuationOp(prevTok) ||
        (indent > currentIndent && indent % 4 !== 0 && prevTok?.type !== 'ARROW')

      if (!isLineContinuation) {
        if (indent > currentIndent) {
          indentStack.push(indent)
          tokens.push({ type: 'INDENT', value: '', line: lineNum, column: 1 })
        } else {
          while (indentStack.length > 1 && indent < indentStack[indentStack.length - 1]) {
            indentStack.pop()
            tokens.push({ type: 'DEDENT', value: '', line: lineNum, column: 1 })
          }
        }
      }
    }

    let emittedOnLine = false

    while (pos < rawLine.length) {
      const ch = rawLine[pos]
      const col = pos + 1

      // Whitespace
      if (ch === ' ' || ch === '\t') {
        pos++
        continue
      }

      // Line comment
      if (ch === '/' && rawLine[pos + 1] === '/') {
        break
      }

      // String literal ('...' or "...")
      if (ch === '"' || ch === "'") {
        const quote = ch
        pos++
        let str = ''
        let closed = false
        while (pos < rawLine.length) {
          const c = rawLine[pos]
          if (c === '\\' && pos + 1 < rawLine.length) {
            const next = rawLine[pos + 1]
            if (next === 'n') str += '\n'
            else if (next === 't') str += '\t'
            else if (next === 'r') str += '\r'
            else str += next
            pos += 2
            continue
          }
          if (c === quote) {
            pos++
            closed = true
            break
          }
          str += c
          pos++
        }
        if (!closed) {
          throw new PineError('Unterminated string literal', 'lex', lineNum, col, 'UNTERMINATED_STRING')
        }
        tokens.push({ type: 'STRING', value: str, line: lineNum, column: col })
        emittedOnLine = true
        continue
      }

      // Hex color literal (#RRGGBB or #RRGGBBAA)
      if (ch === '#') {
        let end = pos + 1
        while (end < rawLine.length && isHex(rawLine[end])) end++
        const hex = rawLine.slice(pos, end)
        if (hex.length !== 7 && hex.length !== 9) {
          throw new PineError(`Invalid color literal '${hex}' (expected #RRGGBB or #RRGGBBAA)`, 'lex', lineNum, col, 'INVALID_COLOR')
        }
        tokens.push({ type: 'COLOR', value: hex, line: lineNum, column: col })
        pos = end
        emittedOnLine = true
        continue
      }

      // Number literal (123, 12.34, .5, 1e-5)
      if (isDigit(ch) || (ch === '.' && pos + 1 < rawLine.length && isDigit(rawLine[pos + 1]))) {
        let end = pos
        let hasDot = false
        while (end < rawLine.length && (isDigit(rawLine[end]) || rawLine[end] === '_')) end++
        if (end < rawLine.length && rawLine[end] === '.' && (end + 1 >= rawLine.length || rawLine[end + 1] !== '.')) {
          hasDot = true
          end++
          while (end < rawLine.length && (isDigit(rawLine[end]) || rawLine[end] === '_')) end++
        }
        if (end < rawLine.length && (rawLine[end] === 'e' || rawLine[end] === 'E')) {
          end++
          if (end < rawLine.length && (rawLine[end] === '+' || rawLine[end] === '-')) end++
          const expStart = end
          while (end < rawLine.length && isDigit(rawLine[end])) end++
          if (end === expStart) {
            throw new PineError('Malformed scientific notation number', 'lex', lineNum, col, 'INVALID_NUMBER')
          }
        }
        const rawNum = rawLine.slice(pos, end).replace(/_/g, '')
        if (hasDot && rawNum === '.') {
          tokens.push({ type: 'DOT', value: '.', line: lineNum, column: col })
        } else {
          tokens.push({ type: 'NUMBER', value: rawNum, line: lineNum, column: col })
        }
        pos = end
        emittedOnLine = true
        continue
      }

      // Identifier or keyword
      if (isIdentStart(ch)) {
        let end = pos + 1
        while (end < rawLine.length && isIdentPart(rawLine[end])) end++
        const word = rawLine.slice(pos, end)
        if (word === 'true' || word === 'false') {
          tokens.push({ type: 'BOOL', value: word, line: lineNum, column: col })
        } else if (word === 'na') {
          tokens.push({ type: 'NA', value: word, line: lineNum, column: col })
        } else if (KEYWORDS.has(word)) {
          tokens.push({ type: 'KEYWORD', value: word, line: lineNum, column: col })
        } else {
          tokens.push({ type: 'IDENT', value: word, line: lineNum, column: col })
        }
        pos = end
        emittedOnLine = true
        continue
      }

      // Two-character tokens
      const two = rawLine.slice(pos, pos + 2)
      if (two === '=>') {
        tokens.push({ type: 'ARROW', value: '=>', line: lineNum, column: col })
        pos += 2
        emittedOnLine = true
        continue
      }
      if (two === ':=') {
        tokens.push({ type: 'REASSIGN', value: ':=', line: lineNum, column: col })
        pos += 2
        emittedOnLine = true
        continue
      }
      if (TWO_CHAR_OPS.has(two)) {
        tokens.push({
          type: two.endsWith('=') && two !== '==' && two !== '!=' && two !== '<=' && two !== '>=' ? 'REASSIGN' : 'OP',
          value: two,
          line: lineNum,
          column: col
        })
        pos += 2
        emittedOnLine = true
        continue
      }

      // Single-character punctuation & operators
      if (ch === '(') {
        parenDepth++
        tokens.push({ type: 'LPAREN', value: '(', line: lineNum, column: col })
        pos++; emittedOnLine = true; continue
      }
      if (ch === ')') {
        parenDepth = Math.max(0, parenDepth - 1)
        tokens.push({ type: 'RPAREN', value: ')', line: lineNum, column: col })
        pos++; emittedOnLine = true; continue
      }
      if (ch === '[') {
        parenDepth++
        tokens.push({ type: 'LBRACKET', value: '[', line: lineNum, column: col })
        pos++; emittedOnLine = true; continue
      }
      if (ch === ']') {
        parenDepth = Math.max(0, parenDepth - 1)
        tokens.push({ type: 'RBRACKET', value: ']', line: lineNum, column: col })
        pos++; emittedOnLine = true; continue
      }
      if (ch === ',') { tokens.push({ type: 'COMMA', value: ',', line: lineNum, column: col }); pos++; emittedOnLine = true; continue }
      if (ch === '.') { tokens.push({ type: 'DOT', value: '.', line: lineNum, column: col }); pos++; emittedOnLine = true; continue }
      if (ch === '?') { tokens.push({ type: 'QUESTION', value: '?', line: lineNum, column: col }); pos++; emittedOnLine = true; continue }
      if (ch === ':') { tokens.push({ type: 'COLON', value: ':', line: lineNum, column: col }); pos++; emittedOnLine = true; continue }
      if (ch === '=') { tokens.push({ type: 'ASSIGN', value: '=', line: lineNum, column: col }); pos++; emittedOnLine = true; continue }
      if (SINGLE_CHAR_OPS.has(ch)) {
        tokens.push({ type: 'OP', value: ch, line: lineNum, column: col })
        pos++; emittedOnLine = true; continue
      }

      throw new PineError(`Unexpected character '${ch}'`, 'lex', lineNum, col, 'UNEXPECTED_CHAR')
    }

    if (emittedOnLine && parenDepth === 0) {
      // Only emit NEWLINE if the line didn't end with an explicit continuation operator
      const last = tokens[tokens.length - 1]
      if (!isContinuationOp(last)) {
        tokens.push({ type: 'NEWLINE', value: '\n', line: lineNum, column: rawLine.length + 1 })
      }
    }
  }

  // Close remaining indents
  const eofLine = rawLines.length + 1
  while (indentStack.length > 1) {
    indentStack.pop()
    tokens.push({ type: 'DEDENT', value: '', line: eofLine, column: 1 })
  }
  tokens.push({ type: 'EOF', value: '', line: eofLine, column: 1 })

  return { tokens, version, warnings }
}
