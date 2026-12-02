const PATH_SPLIT = /[^.[\]]+/g
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/** Set a nested property by dot/bracket path (e.g. `candle.priceMark.last.show` or `bars[0].upColor`). */
export function setByPath (target: Record<string, any>, path: string, value: unknown): Record<string, any> {
  const parts = path.match(PATH_SPLIT)
  if (!parts || parts.length === 0) return target
  let cur: any = target
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]
    if (UNSAFE_KEYS.has(key)) return target
    const nextKey = parts[i + 1]
    const nextIsIndex = /^\d+$/.test(nextKey)
    if (cur[key] === null || typeof cur[key] !== 'object') {
      cur[key] = nextIsIndex ? [] : {}
    }
    cur = cur[key]
  }
  const leaf = parts[parts.length - 1]
  if (!UNSAFE_KEYS.has(leaf)) cur[leaf] = value
  return target
}

/** Deep-clone JSON-like objects/arrays while preserving function references (safe for klinecharts Styles). */
export function deepClone<T> (value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(deepClone) as unknown as T
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T
  if (value instanceof RegExp) return new RegExp(value.source, value.flags) as unknown as T
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(value)) {
    out[key] = deepClone((value as Record<string, unknown>)[key])
  }
  return out as T
}
