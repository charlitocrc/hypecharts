const PATH_SPLIT = /[^.[\]]+/g
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export function setByPath (target: Record<string, any>, path: string, value: unknown): Record<string, any> {
  const parts = path.match(PATH_SPLIT)
  if (!parts?.length) return target
  let cur: any = target
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]
    if (UNSAFE_KEYS.has(key)) return target
    if (cur[key] === null || typeof cur[key] !== 'object') cur[key] = /^\d+$/.test(parts[i + 1]) ? [] : {}
    cur = cur[key]
  }
  const leaf = parts[parts.length - 1]
  if (!UNSAFE_KEYS.has(leaf)) cur[leaf] = value
  return target
}

export function deepClone<T> (value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(deepClone) as unknown as T
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T
  if (value instanceof RegExp) return new RegExp(value.source, value.flags) as unknown as T
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(value)) out[k] = deepClone((value as Record<string, unknown>)[k])
  return out as T
}
