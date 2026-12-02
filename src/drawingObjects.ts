import { toStoredDrawing, type StoredDrawing } from './persist'

export function drawingGroups<T extends StoredDrawing> (drawings: T[]): Array<{ name: string, drawings: T[] }> {
  const groups = new Map<string, T[]>()
  for (const d of drawings) {
    const name = d.objectGroup ?? ''
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(d)
  }
  return [...groups].map(([name, drawings]) => ({ name, drawings }))
}

export function reorderDrawings<T extends { id: string }> (items: T[], selected: Set<string>, direction: -1 | 1): T[] {
  const next = items.slice()
  if (direction > 0) {
    for (let i = next.length - 2; i >= 0; i--) if (selected.has(next[i].id) && !selected.has(next[i + 1].id)) [next[i], next[i + 1]] = [next[i + 1], next[i]]
  } else {
    for (let i = 1; i < next.length; i++) if (selected.has(next[i].id) && !selected.has(next[i - 1].id)) [next[i], next[i - 1]] = [next[i - 1], next[i]]
  }
  return next
}

export function pasteDrawings (drawings: StoredDrawing[], anchor: { timestamp: number, value: number }): StoredDrawing[] {
  const pts = drawings.flatMap(d => d.points)
  const t0 = pts.find(p => p.timestamp !== undefined)?.timestamp ?? anchor.timestamp
  const v0 = pts.find(p => p.value !== undefined)?.value ?? anchor.value
  return drawings.map(d => ({
    ...JSON.parse(JSON.stringify(d)), visible: true, lock: false,
    points: d.points.map(p => ({
      ...(p.timestamp !== undefined ? { timestamp: p.timestamp + anchor.timestamp - t0 } : {}),
      ...(p.dataIndex !== undefined ? { dataIndex: p.dataIndex } : {}),
      ...(p.value !== undefined ? { value: p.value + anchor.value - v0 } : {})
    }))
  }))
}

export const drawingClipboard = (() => {
  let value: StoredDrawing[] = []
  const listeners = new Set<(available: boolean) => void>()
  return {
    copy (items: StoredDrawing[]) {
      value = JSON.parse(JSON.stringify(items.slice(0, 500).map(i => toStoredDrawing({ ...i, groupId: 'drawing_tools' }, 'drawing_tools')).filter((i): i is StoredDrawing => i !== null)))
      listeners.forEach(fn => fn(value.length > 0))
    },
    read (): StoredDrawing[] { return JSON.parse(JSON.stringify(value)) },
    subscribe (fn: (available: boolean) => void) { listeners.add(fn); fn(value.length > 0); return () => { listeners.delete(fn) } }
  }
})()
