import { describe, expect, it } from 'vitest'

import { BaseObjectCache, type CacheSetOptions, createInMemoryObjectCache, DEFAULT_CACHE_TTL_MS } from './cache.ts'

describe('createInMemoryObjectCache', () => {
  it('gets, sets and deletes entries', async () => {
    const cache = createInMemoryObjectCache<{ name: string }>()
    expect(await cache.get('a')).toBeUndefined()
    await cache.set('a', { name: 'A' })
    expect(await cache.get('a')).toEqual({ name: 'A' })
    await cache.delete('a')
    expect(await cache.get('a')).toBeUndefined()
  })

  it('expires entries after the TTL, also with a TTL for one entry', async () => {
    let now = 0
    const cache = createInMemoryObjectCache<string>({ ttlMs: 100, now: () => now })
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
    const cache = createInMemoryObjectCache<number>({ maxEntries: 2 })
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
    expect(() => createInMemoryObjectCache({ ttlMs: 0 })).toThrow("Invalid cache TTL: '0'")
    expect(() => createInMemoryObjectCache({ maxEntries: 0 })).toThrow("Invalid cache size: '0'")
    await expect(createInMemoryObjectCache().set('a', 1, { ttlMs: -1 })).rejects.toThrow("Invalid cache TTL: '-1'")
  })
})

describe('getOrLoad', () => {
  it('loads once and caches the value, but not undefined', async () => {
    const cache = createInMemoryObjectCache<string>()
    let loads = 0
    const load = async (): Promise<string> => `value ${++loads}`
    expect(await cache.getOrLoad('k', load)).toBe('value 1')
    expect(await cache.getOrLoad('k', load)).toBe('value 1')
    expect(await cache.getOrLoad('missing', async () => undefined)).toBeUndefined()
    expect(cache.size).toBe(1)
  })

  it('loads a key once for concurrent calls (single flight), and each key apart', async () => {
    const cache = createInMemoryObjectCache<string>()
    const loads: string[] = []
    const load = (key: string) => async (): Promise<string> => {
      loads.push(key)
      await new Promise((resolve) => setTimeout(resolve, 5))
      return `value of ${key}`
    }
    const results = await Promise.all([
      cache.getOrLoad('a', load('a')),
      cache.getOrLoad('a', load('a')),
      cache.getOrLoad('b', load('b')),
      cache.getOrLoad('a', load('a')),
    ])
    expect(results).toEqual(['value of a', 'value of a', 'value of b', 'value of a'])
    expect(loads).toEqual(['a', 'b'])
  })

  it('gives the error of a failed load to all waiting calls, caches nothing, and loads again on the next call', async () => {
    const cache = createInMemoryObjectCache<string>()
    let calls = 0
    const failing = async (): Promise<string> => {
      calls++
      await new Promise((resolve) => setTimeout(resolve, 1))
      throw new Error('source down')
    }
    const results = await Promise.allSettled([cache.getOrLoad('k', failing), cache.getOrLoad('k', failing)])
    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected'])
    expect(calls).toBe(1)
    expect(await cache.getOrLoad('k', async () => 'recovered')).toBe('recovered')
  })

  it('works on top of the get and set of a subclass, with the options of the first call', async () => {
    const stored = new Map<string, [number, CacheSetOptions | undefined]>()
    class MapCache extends BaseObjectCache<number> {
      async get(key: string): Promise<number | undefined> {
        return stored.get(key)?.[0]
      }
      async set(key: string, value: number, options?: CacheSetOptions): Promise<void> {
        stored.set(key, [value, options])
      }
      async delete(key: string): Promise<void> {
        stored.delete(key)
      }
    }
    const cache = new MapCache()
    expect(await cache.getOrLoad('n', async () => 7, { ttlMs: 1000 })).toBe(7)
    expect(await cache.getOrLoad('n', async () => 8)).toBe(7)
    expect(stored.get('n')).toEqual([7, { ttlMs: 1000 }])
  })
})
