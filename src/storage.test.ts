import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryStorage, read, readMigrated, setStorageAdapter, write } from './persist'

describe('Pluggable storage adapter', () => {
  afterEach(() => {
    setStorageAdapter('localStorage')
  })

  it('supports memory storage isolation', () => {
    setStorageAdapter('memory')
    expect(read('test-key')).toBeNull()
    write('test-key', { theme: 'matrix', count: 3 })
    expect(read('test-key')).toEqual({ theme: 'matrix', count: 3 })
  })

  it('disables persistence cleanly when set to false', () => {
    setStorageAdapter(false)
    write('disabled-key', { a: 1 })
    expect(read('disabled-key')).toBeNull()
  })

  it('routes reads, writes, and migrations through a custom adapter', () => {
    const backing = createMemoryStorage()
    setStorageAdapter(backing)
    write('legacy-key', [1, 2, 3])
    const migrated = readMigrated<number[]>('new-key', 'legacy-key')
    expect(migrated).toEqual([1, 2, 3])
    expect(read('new-key')).toEqual([1, 2, 3])
    expect(read('legacy-key')).toBeNull()
  })
})
