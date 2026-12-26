import { arg, isNa, isPineColor, toBool, toNum, toStr, type ResolvedArgs } from './stdlib'
import type { PineHandle, PineValue } from './types'

const MAX_ARRAY_SIZE = 100_000

function handleId (v: PineValue | undefined, type: 'array' | 'matrix' | 'map'): number | null {
  if (v && typeof v === 'object' && '__pineType' in v && v.__pineType === type) {
    return v.id
  }
  return null
}

function valuesEqual (a: PineValue, b: PineValue): boolean {
  if (isNa(a) && isNa(b)) return true
  if (isNa(a) || isNa(b)) return false
  if (isPineColor(a) && isPineColor(b)) return a.rgba === b.rgba
  return a === b
}

function mapKey (k: PineValue): string {
  if (k === null) return 'null:'
  if (typeof k === 'string') return `s:${k}`
  if (typeof k === 'number') return `n:${k}`
  if (typeof k === 'boolean') return `b:${k}`
  if (isPineColor(k)) return `c:${k.rgba}`
  return `o:${String(k)}`
}

export class PineCollectionStore {
  private arrays = new Map<number, PineValue[]>()
  private matrices = new Map<number, PineValue[][]>()
  private maps = new Map<number, Map<string, { key: PineValue; value: PineValue }>>()
  private nextArrayId = 1
  private nextMatrixId = 1
  private nextMapId = 1

  getArrayValues (v: PineValue | undefined): PineValue[] | null {
    const id = handleId(v, 'array')
    if (id === null) return null
    return this.arrays.get(id) ?? null
  }

  private createArray (items: PineValue[]): PineHandle {
    const id = this.nextArrayId++
    this.arrays.set(id, items.slice(0, MAX_ARRAY_SIZE))
    return { __pineType: 'array', id }
  }

  private createMatrix (rows: PineValue[][]): PineHandle {
    const id = this.nextMatrixId++
    this.matrices.set(id, rows)
    return { __pineType: 'matrix', id }
  }

  private createMap (entries?: Map<string, { key: PineValue; value: PineValue }>): PineHandle {
    const id = this.nextMapId++
    this.maps.set(id, entries ? new Map(entries) : new Map())
    return { __pineType: 'map', id }
  }

  // -------------------------------------------------------------------------
  // array.*
  // -------------------------------------------------------------------------

  handleArray (fn: string, args: ResolvedArgs): PineValue {
    if (
      fn === 'new' ||
      fn === 'new_float' ||
      fn === 'new_int' ||
      fn === 'new_bool' ||
      fn === 'new_string' ||
      fn === 'new_color' ||
      fn === 'new_line' ||
      fn === 'new_box' ||
      fn === 'new_label'
    ) {
      const size = Math.max(0, Math.min(MAX_ARRAY_SIZE, Math.floor(toNum(arg(args, 0, 'size', 0)) ?? 0)))
      const init = arg(args, 1, 'initial_value', null)
      return this.createArray(new Array<PineValue>(size).fill(init))
    }

    if (fn === 'from') {
      return this.createArray([...args.pos])
    }

    const id = handleId(arg(args, 0, 'id'), 'array')
    if (id === null) return null
    const arr = this.arrays.get(id)
    if (!arr) return null

    const normIdx = (raw: number): number => (raw < 0 ? arr.length + raw : raw)

    switch (fn) {
      case 'size': return arr.length
      case 'first': return arr.length > 0 ? arr[0] : null
      case 'last': return arr.length > 0 ? arr[arr.length - 1] : null
      case 'get': {
        const idx = normIdx(Math.floor(toNum(arg(args, 1, 'index')) ?? -1))
        return idx >= 0 && idx < arr.length ? arr[idx] : null
      }
      case 'set': {
        const idx = normIdx(Math.floor(toNum(arg(args, 1, 'index')) ?? -1))
        const val = arg(args, 2, 'value', null)
        if (idx >= 0 && idx < arr.length) arr[idx] = val
        return null
      }
      case 'push': {
        if (arr.length < MAX_ARRAY_SIZE) arr.push(arg(args, 1, 'value', null))
        return null
      }
      case 'pop': return arr.length > 0 ? arr.pop()! : null
      case 'shift': return arr.length > 0 ? arr.shift()! : null
      case 'unshift': {
        if (arr.length < MAX_ARRAY_SIZE) arr.unshift(arg(args, 1, 'value', null))
        return null
      }
      case 'insert': {
        const idx = Math.max(0, Math.min(arr.length, Math.floor(toNum(arg(args, 1, 'index')) ?? 0)))
        if (arr.length < MAX_ARRAY_SIZE) arr.splice(idx, 0, arg(args, 2, 'value', null))
        return null
      }
      case 'remove': {
        const idx = normIdx(Math.floor(toNum(arg(args, 1, 'index')) ?? -1))
        if (idx >= 0 && idx < arr.length) return arr.splice(idx, 1)[0]
        return null
      }
      case 'clear': { arr.length = 0; return null }
      case 'copy': return this.createArray([...arr])
      case 'slice': {
        const from = Math.max(0, Math.floor(toNum(arg(args, 1, 'index_from', 0)) ?? 0))
        const to = Math.min(arr.length, Math.floor(toNum(arg(args, 2, 'index_to', arr.length)) ?? arr.length))
        return this.createArray(arr.slice(from, to))
      }
      case 'concat': {
        const other = this.getArrayValues(arg(args, 1, 'id2'))
        if (other) {
          for (const v of other) {
            if (arr.length >= MAX_ARRAY_SIZE) break
            arr.push(v)
          }
        }
        return { __pineType: 'array', id }
      }
      case 'reverse': { arr.reverse(); return null }
      case 'sort': {
        const order = toStr(arg(args, 1, 'order', 'ascending'))
        const desc = order === 'descending'
        arr.sort((a, b) => {
          const na = toNum(a)
          const nb = toNum(b)
          if (na === null && nb === null) return 0
          if (na === null) return 1
          if (nb === null) return -1
          return desc ? nb - na : na - nb
        })
        return null
      }
      case 'includes': {
        const target = arg(args, 1, 'value')
        return arr.some(v => valuesEqual(v, target))
      }
      case 'indexof': {
        const target = arg(args, 1, 'value')
        return arr.findIndex(v => valuesEqual(v, target))
      }
      case 'lastindexof': {
        const target = arg(args, 1, 'value')
        for (let i = arr.length - 1; i >= 0; i--) {
          if (valuesEqual(arr[i], target)) return i
        }
        return -1
      }
      case 'join': {
        const sep = toStr(arg(args, 1, 'separator', ','))
        return arr.map(v => toStr(v)).join(sep)
      }
      case 'sum': {
        const nums = arr.map(toNum).filter((v): v is number => v !== null)
        return nums.length === 0 ? 0 : nums.reduce((a, b) => a + b, 0)
      }
      case 'avg': {
        const nums = arr.map(toNum).filter((v): v is number => v !== null)
        return nums.length === 0 ? null : nums.reduce((a, b) => a + b, 0) / nums.length
      }
      case 'min': {
        const nums = arr.map(toNum).filter((v): v is number => v !== null)
        return nums.length === 0 ? null : Math.min(...nums)
      }
      case 'max': {
        const nums = arr.map(toNum).filter((v): v is number => v !== null)
        return nums.length === 0 ? null : Math.max(...nums)
      }
      case 'range': {
        const nums = arr.map(toNum).filter((v): v is number => v !== null)
        return nums.length === 0 ? null : Math.max(...nums) - Math.min(...nums)
      }
      case 'median': {
        const nums = arr.map(toNum).filter((v): v is number => v !== null).sort((a, b) => a - b)
        if (nums.length === 0) return null
        const mid = Math.floor(nums.length / 2)
        return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2
      }
      case 'variance':
      case 'stdev': {
        const biased = toBool(arg(args, 1, 'biased', true))
        const nums = arr.map(toNum).filter((v): v is number => v !== null)
        if (nums.length === 0) return null
        const mean = nums.reduce((a, b) => a + b, 0) / nums.length
        const sq = nums.reduce((s, v) => s + (v - mean) * (v - mean), 0)
        const denom = biased ? nums.length : Math.max(1, nums.length - 1)
        const variance = sq / denom
        return fn === 'stdev' ? Math.sqrt(Math.max(0, variance)) : variance
      }
      default:
        return null
    }
  }

  // -------------------------------------------------------------------------
  // matrix.*
  // -------------------------------------------------------------------------

  handleMatrix (fn: string, args: ResolvedArgs): PineValue {
    if (fn === 'new' || fn === 'new_float' || fn === 'new_int' || fn === 'new_bool' || fn === 'new_string') {
      const r = Math.max(0, Math.min(1000, Math.floor(toNum(arg(args, 0, 'rows', 0)) ?? 0)))
      const c = Math.max(0, Math.min(1000, Math.floor(toNum(arg(args, 1, 'columns', 0)) ?? 0)))
      const init = arg(args, 2, 'initial_value', null)
      const data = Array.from({ length: r }, () => new Array<PineValue>(c).fill(init))
      return this.createMatrix(data)
    }

    const id = handleId(arg(args, 0, 'id'), 'matrix')
    if (id === null) return null
    const mat = this.matrices.get(id)
    if (!mat) return null

    const flatNums = (): number[] => {
      const out: number[] = []
      for (const row of mat) {
        for (const v of row) {
          const n = toNum(v)
          if (n !== null) out.push(n)
        }
      }
      return out
    }

    switch (fn) {
      case 'rows': return mat.length
      case 'columns': return mat.length > 0 ? mat[0].length : 0
      case 'get': {
        const r = Math.floor(toNum(arg(args, 1, 'row')) ?? -1)
        const c = Math.floor(toNum(arg(args, 2, 'column')) ?? -1)
        return r >= 0 && r < mat.length && c >= 0 && c < mat[r].length ? mat[r][c] : null
      }
      case 'set': {
        const r = Math.floor(toNum(arg(args, 1, 'row')) ?? -1)
        const c = Math.floor(toNum(arg(args, 2, 'column')) ?? -1)
        const val = arg(args, 3, 'value', null)
        if (r >= 0 && r < mat.length && c >= 0 && c < mat[r].length) mat[r][c] = val
        return null
      }
      case 'row': {
        const r = Math.floor(toNum(arg(args, 1, 'row')) ?? -1)
        return r >= 0 && r < mat.length ? this.createArray([...mat[r]]) : null
      }
      case 'col': {
        const c = Math.floor(toNum(arg(args, 1, 'column')) ?? -1)
        if (mat.length === 0 || c < 0 || c >= mat[0].length) return null
        return this.createArray(mat.map(row => row[c]))
      }
      case 'add_row': {
        const rIdx = Math.max(0, Math.min(mat.length, Math.floor(toNum(arg(args, 1, 'row', mat.length)) ?? mat.length)))
        const arrVal = this.getArrayValues(arg(args, 2, 'array_id'))
        const cols = mat.length > 0 ? mat[0].length : (arrVal?.length ?? 0)
        const newRow = arrVal ? arrVal.slice(0, cols) : new Array<PineValue>(cols).fill(null)
        while (newRow.length < cols) newRow.push(null)
        mat.splice(rIdx, 0, newRow)
        return null
      }
      case 'remove_row': {
        const rIdx = Math.floor(toNum(arg(args, 1, 'row', mat.length - 1)) ?? mat.length - 1)
        if (rIdx >= 0 && rIdx < mat.length) return this.createArray(mat.splice(rIdx, 1)[0])
        return null
      }
      case 'sum': {
        const nums = flatNums()
        return nums.length === 0 ? 0 : nums.reduce((a, b) => a + b, 0)
      }
      case 'avg': {
        const nums = flatNums()
        return nums.length === 0 ? null : nums.reduce((a, b) => a + b, 0) / nums.length
      }
      case 'min': {
        const nums = flatNums()
        return nums.length === 0 ? null : Math.min(...nums)
      }
      case 'max': {
        const nums = flatNums()
        return nums.length === 0 ? null : Math.max(...nums)
      }
      case 'transpose': {
        const rows = mat.length
        const cols = rows > 0 ? mat[0].length : 0
        const t = Array.from({ length: cols }, (_, c) =>
          Array.from({ length: rows }, (_, r) => mat[r][c])
        )
        return this.createMatrix(t)
      }
      case 'copy':
        return this.createMatrix(mat.map(row => [...row]))
      default:
        return null
    }
  }

  // -------------------------------------------------------------------------
  // map.*
  // -------------------------------------------------------------------------

  handleMap (fn: string, args: ResolvedArgs): PineValue {
    if (fn === 'new') {
      return this.createMap()
    }

    const id = handleId(arg(args, 0, 'id'), 'map')
    if (id === null) return null
    const m = this.maps.get(id)
    if (!m) return null

    switch (fn) {
      case 'put': {
        const k = arg(args, 1, 'key')
        const v = arg(args, 2, 'value', null)
        const mk = mapKey(k)
        const prev = m.get(mk)?.value ?? null
        m.set(mk, { key: k, value: v })
        return prev
      }
      case 'get': {
        const k = arg(args, 1, 'key')
        return m.get(mapKey(k))?.value ?? null
      }
      case 'contains': {
        const k = arg(args, 1, 'key')
        return m.has(mapKey(k))
      }
      case 'remove': {
        const k = arg(args, 1, 'key')
        const mk = mapKey(k)
        const prev = m.get(mk)?.value ?? null
        m.delete(mk)
        return prev
      }
      case 'clear': { m.clear(); return null }
      case 'size': return m.size
      case 'keys': return this.createArray(Array.from(m.values()).map(e => e.key))
      case 'values': return this.createArray(Array.from(m.values()).map(e => e.value))
      case 'copy': return this.createMap(m)
      default: return null
    }
  }
}
