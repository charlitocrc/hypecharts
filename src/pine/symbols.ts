import type { ProgramNode } from './types'

export interface PineLocalSymbols {
  variables: Array<{ name: string; type?: string; storage: string; line: number }>
  functions: Array<{ name: string; params: string[]; isMethod: boolean; line: number }>
  types: Array<{ name: string; fields: Array<{ name: string; type?: string }>; line: number }>
  enums: Array<{ name: string; members: string[]; line: number }>
}

/**
 * Extracts user-declared variables, functions, methods, UDTs, and enums from a Pine AST
 * for IDE script-local autocomplete and signature help.
 */
export function extractPineSymbols (ast: ProgramNode): PineLocalSymbols {
  const variables: PineLocalSymbols['variables'] = []
  const functions: PineLocalSymbols['functions'] = []
  const types: PineLocalSymbols['types'] = []
  const enums: PineLocalSymbols['enums'] = []
  const seenVars = new Set<string>()

  for (const stmt of ast.body) {
    if (stmt.kind === 'VarDecl') {
      if (!seenVars.has(stmt.name)) {
        seenVars.add(stmt.name)
        variables.push({
          name: stmt.name,
          type: stmt.typeAnnotation,
          storage: stmt.storage,
          line: stmt.loc.line
        })
      }
    } else if (stmt.kind === 'TupleDecl') {
      for (const n of stmt.names) {
        if (n !== '_' && !seenVars.has(n)) {
          seenVars.add(n)
          variables.push({ name: n, storage: 'let', line: stmt.loc.line })
        }
      }
    } else if (stmt.kind === 'FuncDecl') {
      functions.push({
        name: stmt.name,
        params: stmt.params.map(p => (p.typeAnnotation ? `${p.typeAnnotation} ${p.name}` : p.name)),
        isMethod: Boolean(stmt.isMethod),
        line: stmt.loc.line
      })
    } else if (stmt.kind === 'TypeDecl') {
      types.push({
        name: stmt.name,
        fields: stmt.fields.map(f => ({ name: f.name, type: f.typeAnnotation })),
        line: stmt.loc.line
      })
    } else if (stmt.kind === 'EnumDecl') {
      enums.push({
        name: stmt.name,
        members: stmt.members.map(m => m.name),
        line: stmt.loc.line
      })
    }
  }

  return { variables, functions, types, enums }
}
