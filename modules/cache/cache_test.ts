import { describe, expect, it } from 'vitest'

import { DEFAULT_CACHE_TTL_MS, getOrLoad, InMemoryObjectCache } from './cache.ts'

describe('InMemoryObjectCache', () => {
  it('gets, sets and deletes entries', async () => {
    const cache = new InMemoryObjectCache<{ name: string }>()
    expect(await cache.get('a')).toBeUndefined()
    await cache.set('a', { name: 'A' })
    expect(await cache.get('a')).toEqual({ name: 'A' })
    await cache.delete('a')
    expect(await cache.get('a')).toBeUndefined()
  })

  it('expires entries after the TTL, also with a TTL for one entry', async () => {
    let now = 0
    const cache = new InMemoryObjectCache<string>({ ttlMs: 100, now: () => now })
    await cache.set('default', 'd')
    await cache.set('short', 's', { ttlMs: 10 })
    now = 10
    expect(await cache.get('short')).toBeUndefined()
    expect(await cache.get('default')).toBe('d')
    now = 100
    expect(await cache.get('default')).toBeUndefined()
    expect(cache.size).toBe(0)
    expect(DEFAULT_CACHE_TTL_MS).toBe(900_000)
  })

  it('removes the least recently used entry when it is full', async () => {
    const cache = new InMemoryObjectCache<number>({ maxEntries: 2 })
    await cache.set('a', 1)
    await cache.set('b', 2)
    await cache.get('a')
    await cache.set('c', 3)
    expect(await cache.get('b')).toBeUndefined()
    expect(await cache.get('a')).toBe(1)
    expect(await cache.get('c')).toBe(3)
    cache.clear()
    expect(cache.size).toBe(0)
  })

  it('rejects invalid options', async () => {
    expect(() => new InMemoryObjectCache({ ttlMs: 0 })).toThrow("Invalid cache TTL: '0'")
    expect(() => new InMemoryObjectCache({ maxEntries: 0 })).toThrow("Invalid cache size: '0'")
    await expect(new InMemoryObjectCache().set('a', 1, { ttlMs: -1 })).rejects.toThrow("Invalid cache TTL: '-1'")
  })
})

describe('getOrLoad', () => {
  it('loads once and caches the value, but not undefined', async () => {
    const cache = new InMemoryObjectCache<string>()
    let loads = 0
    const load = async (): Promise<string> => `value ${++loads}`
    expect(await getOrLoad(cache, 'k', load)).toBe('value 1')
    expect(await getOrLoad(cache, 'k', load)).toBe('value 1')
    expect(await getOrLoad(cache, 'missing', async () => undefined)).toBeUndefined()
    expect(cache.size).toBe(1)
  })
})
