/**
 * Options for one entry.
 */
export interface CacheSetOptions {
  /** The time in milliseconds to keep the entry. The default is the TTL of the cache. */
  readonly ttlMs?: number
}

/**
 * A cache of objects by string key. The interface is asynchronous, so an implementation can use a remote store,
 * for example Redis or DynamoDB.
 *
 * @template T - The value type
 */
export interface ObjectCache<T> {
  /** Returns the value, or undefined when there is no entry or the entry expired. */
  get(key: string): Promise<T | undefined>
  /** Sets the value. */
  set(key: string, value: T, options?: CacheSetOptions): Promise<void>
  /** Removes the entry. */
  delete(key: string): Promise<void>
  /**
   * Returns the cached value, or loads it, caches it and returns it. An undefined value from the load is not cached.
   * An implementation can do this in one step of its store (for example a Redis `SET NX`). {@link BaseObjectCache}
   * gives an implementation on top of `get` and `set`.
   *
   * @example
   * ```typescript
   * const user = await cache.getOrLoad(userId, async () => await directory.find(userId))
   * ```
   *
   * @param key - The key
   * @param load - Loads the value when it is not cached
   * @param options - The options for the new entry
   * @returns The cached or loaded value
   */
  getOrLoad(key: string, load: () => Promise<T | undefined>, options?: CacheSetOptions): Promise<T | undefined>
}

/**
 * A base for an {@link ObjectCache}: the subclass gives `get`, `set` and `delete`, and this class gives `getOrLoad`.
 *
 * `getOrLoad` loads each key once at a time (single flight): when concurrent calls miss the same key, the first call
 * loads the value, and the others wait for that load, so a slow source is not called many times at once. This works
 * in one process: two processes that share a remote store can still load the same key at the same time. When the
 * load fails, all the waiting calls get the error, and nothing is cached. The options of the first call are used.
 *
 * @template T - The value type
 */
export abstract class BaseObjectCache<T> implements ObjectCache<T> {
  readonly #loading = new Map<string, Promise<T | undefined>>()

  abstract get(key: string): Promise<T | undefined>
  abstract set(key: string, value: T, options?: CacheSetOptions): Promise<void>
  abstract delete(key: string): Promise<void>

  async getOrLoad(key: string, load: () => Promise<T | undefined>, options?: CacheSetOptions): Promise<T | undefined> {
    const loading = this.#loading.get(key)
    if (loading !== undefined) {
      return await loading
    }
    const cached = await this.get(key)
    if (cached !== undefined) {
      return cached
    }
    // Another call can have started the load while this one read the cache
    const started = this.#loading.get(key)
    if (started !== undefined) {
      return await started
    }
    const loaded = (async (): Promise<T | undefined> => {
      try {
        const value = await load()
        if (value !== undefined) {
          await this.set(key, value, options)
        }
        return value
      } finally {
        this.#loading.delete(key)
      }
    })()
    this.#loading.set(key, loaded)
    return await loaded
  }
}

/**
 * The default TTL of {@link createInMemoryObjectCache}: 15 minutes.
 */
export const DEFAULT_CACHE_TTL_MS = 15 * 60_000

/**
 * The default maximum number of entries of {@link createInMemoryObjectCache}.
 */
export const DEFAULT_CACHE_MAX_ENTRIES = 10_000

/**
 * Options for {@link createInMemoryObjectCache}.
 */
export interface InMemoryObjectCacheOptions {
  /** The time in milliseconds to keep an entry. The default is {@link DEFAULT_CACHE_TTL_MS}. */
  readonly ttlMs?: number
  /**
   * The maximum number of entries. When the cache is full, it removes the entry that was used least recently. The
   * default is {@link DEFAULT_CACHE_MAX_ENTRIES}.
   */
  readonly maxEntries?: number
  /** Gives the current time in milliseconds. The default is `Date.now`. Use it in tests. */
  readonly now?: () => number
}

function checkTtl(ttlMs: number): number {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new Error(`Invalid cache TTL: '${ttlMs}'`)
  }
  return ttlMs
}

/**
 * An {@link ObjectCache} in the memory of the process, from {@link createInMemoryObjectCache}.
 *
 * @template T - The value type
 */
export interface InMemoryObjectCache<T> extends ObjectCache<T> {
  /** The number of entries, including entries that expired but were not read since. */
  readonly size: number
  /** Removes all entries. */
  clear(): void
}

/**
 * Returns an {@link ObjectCache} in the memory of the process, with a TTL and a maximum size. In a function runtime,
 * the cache lives as long as the instance, so it is shared by the events of one instance only.
 *
 * @example
 * ```typescript
 * const cache = createInMemoryObjectCache<User>({ ttlMs: 60_000, maxEntries: 1000 })
 * const user = await cache.getOrLoad(id, async () => await directory.find(id))
 * ```
 *
 * @template T - The value type
 * @param options - The TTL and the maximum number of entries
 * @returns The cache
 * @throws {Error} If the TTL or the size is not valid
 */
export function createInMemoryObjectCache<T>(options: InMemoryObjectCacheOptions = {}): InMemoryObjectCache<T> {
  return new MemoryObjectCache<T>(options)
}

class MemoryObjectCache<T> extends BaseObjectCache<T> implements InMemoryObjectCache<T> {
  readonly #entries = new Map<string, { readonly value: T; readonly expiresAt: number }>()
  readonly #ttlMs: number
  readonly #maxEntries: number
  readonly #now: () => number

  constructor(options: InMemoryObjectCacheOptions = {}) {
    super()
    this.#ttlMs = checkTtl(options.ttlMs ?? DEFAULT_CACHE_TTL_MS)
    const maxEntries = options.maxEntries ?? DEFAULT_CACHE_MAX_ENTRIES
    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) {
      throw new Error(`Invalid cache size: '${maxEntries}'`)
    }
    this.#maxEntries = maxEntries
    this.#now = options.now ?? Date.now
  }

  /** The number of entries, including entries that expired but were not read since. */
  get size(): number {
    return this.#entries.size
  }

  async get(key: string): Promise<T | undefined> {
    const entry = this.#entries.get(key)
    if (entry === undefined) {
      return undefined
    }
    this.#entries.delete(key)
    if (entry.expiresAt <= this.#now()) {
      return undefined
    }
    // Move the entry to the end, so it is the most recently used
    this.#entries.set(key, entry)
    return entry.value
  }

  async set(key: string, value: T, options: CacheSetOptions = {}): Promise<void> {
    const ttlMs = options.ttlMs === undefined ? this.#ttlMs : checkTtl(options.ttlMs)
    this.#entries.delete(key)
    this.#entries.set(key, { value, expiresAt: this.#now() + ttlMs })
    while (this.#entries.size > this.#maxEntries) {
      const oldest = this.#entries.keys().next().value as string
      this.#entries.delete(oldest)
    }
  }

  async delete(key: string): Promise<void> {
    this.#entries.delete(key)
  }

  /** Removes all entries. */
  clear(): void {
    this.#entries.clear()
  }
}
