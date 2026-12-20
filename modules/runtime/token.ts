/**
 * The brand of a token. A custom token class sets `readonly [ASYNC_TOKEN] = true`.
 */
export const ASYNC_TOKEN: unique symbol = Symbol.for('@catalyst-ts/runtime.token.ASYNC_TOKEN')

/**
 * A value that is loaded asynchronously when it is needed, for example a secret or a database password.
 *
 * @template T - The value type
 */
export interface AsyncToken<T> {
  readonly [ASYNC_TOKEN]: true
  /** Returns the value. */
  get(): Promise<T>
}

/**
 * A value, or a token that gives the value. Use it for options that can be known now or loaded later.
 */
export type TypeOrToken<T> = T | AsyncToken<T>

/**
 * Returns true when the value is a token from this module.
 */
export function isAsyncToken(value: unknown): value is AsyncToken<unknown> {
  return typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[ASYNC_TOKEN] === true
}

/**
 * Returns the value of a token, or the value itself when it is not a token.
 */
export async function resolveToken<T>(value: TypeOrToken<T>): Promise<T> {
  return isAsyncToken(value) ? await value.get() : value
}

/**
 * A token with a value that is known now.
 */
export function constantToken<T>(value: T): AsyncToken<T> {
  return Object.freeze({ [ASYNC_TOKEN]: true as const, get: async () => value })
}

/**
 * Options for a {@link CachedToken}.
 */
export interface CachedTokenOptions {
  /**
   * The time in milliseconds to keep the value. After it, the next `get()` loads the value again. The default is to
   * keep the value until `invalidate()`.
   */
  readonly ttlMs?: number
  /**
   * Gives the current time in milliseconds. The default is `Date.now`. Use it in tests.
   */
  readonly now?: () => number
}

/**
 * A token that loads its value once and keeps it, from {@link createCachedToken}.
 *
 * @template T - The value type
 */
export interface CachedToken<T> extends AsyncToken<T> {
  /**
   * Forgets the value, so the next `get()` loads it again. A load that is running is not used for later calls.
   */
  invalidate(): void
}

/**
 * A token that loads its value once and keeps it. Concurrent `get()` calls share one load. A load error is not
 * kept: the next `get()` loads again. Use `invalidate()` after a rotation, for example when a password is refused.
 *
 * @example
 * ```typescript
 * const password = createCachedToken(async () => await secrets.get('db-password'), { ttlMs: 15 * 60_000 })
 * const connection = await connect({ password: await password.get() })
 * ```
 *
 * @template T - The value type
 */
export function createCachedToken<T>(load: () => Promise<T>, options: CachedTokenOptions = {}): CachedToken<T> {
  return new CachingToken(load, options)
}

class CachingToken<T> implements CachedToken<T> {
  readonly [ASYNC_TOKEN] = true as const
  readonly #load: () => Promise<T>
  readonly #ttlMs: number | undefined
  readonly #now: () => number
  #value: { readonly value: T; readonly loadedAt: number } | undefined
  #loading: Promise<T> | undefined
  #generation = 0

  constructor(load: () => Promise<T>, options: CachedTokenOptions = {}) {
    if (options.ttlMs !== undefined && (!Number.isFinite(options.ttlMs) || options.ttlMs <= 0)) {
      throw new Error(`Invalid token TTL: '${options.ttlMs}'`)
    }
    this.#load = load
    this.#ttlMs = options.ttlMs
    this.#now = options.now ?? Date.now
  }

  async get(): Promise<T> {
    const cached = this.#value
    if (cached !== undefined && (this.#ttlMs === undefined || this.#now() - cached.loadedAt < this.#ttlMs)) {
      return cached.value
    }
    if (this.#loading === undefined) {
      const generation = this.#generation
      this.#loading = (async () => {
        try {
          const value = await this.#load()
          if (generation === this.#generation) {
            this.#value = { value, loadedAt: this.#now() }
          }
          return value
        } finally {
          if (generation === this.#generation) {
            this.#loading = undefined
          }
        }
      })()
    }
    return await this.#loading
  }

  /**
   * Forgets the value, so the next `get()` loads it again. A load that is running is not used for later calls.
   */
  invalidate(): void {
    this.#generation++
    this.#value = undefined
    this.#loading = undefined
  }
}
