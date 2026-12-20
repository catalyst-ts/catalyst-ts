import { getLibraryLogger } from '@catalyst-ts/logger-api'

import type { ServiceHealth } from './aggregate.ts'

/**
 * The filter of {@link createHealthCheckFilter}: a filter of `@catalyst-ts/filters` (give it to
 * `createFilterChain().use()`). This package declares the shape itself, so it does not depend on
 * `@catalyst-ts/filters`.
 */
export interface HealthCheckFilter<Event, Result, Context> {
  around(event: Event, context: Context, next: (event: Event) => Promise<Result>): Promise<Result>
}

const logger = getLibraryLogger('@catalyst-ts/repository')

/**
 * Keeps the time of the last health check. The default keeps it in memory, so each instance checks on its own. A
 * shared store (for example a cache) lets many instances share one check.
 */
export interface HealthCheckState {
  getLastCheckTime(): Promise<number>
  setLastCheckTime(time: number): Promise<void>
}

/**
 * Options for {@link createHealthCheckFilter}.
 */
export interface HealthCheckFilterOptions {
  /** Checks the health, usually `() => aggregateHealth(registry)`. */
  readonly check: () => Promise<ServiceHealth>
  /** The time between checks, in milliseconds. The default is 15 minutes. */
  readonly intervalMs?: number
  /** Keeps the time of the last check. The default is in memory. */
  readonly state?: HealthCheckState
  /** Gets the result of each check, for example to record metrics or to log a degraded status. */
  readonly afterCheck?: (health: ServiceHealth) => Promise<void>
  /** Gives the current time in milliseconds. The default is `Date.now`. */
  readonly now?: () => number
}

/**
 * Checks the health of the dependencies at most once per interval, as part of normal events. Use it where nothing
 * calls a health endpoint, for example in a queue consumer, so a broken dependency shows in the logs and metrics
 * soon. The check never fails the event: an error is logged.
 *
 * The filter runs the check before the rest of the chain, so the event waits for it. Keep the interval long.
 */
export function createHealthCheckFilter<Event, Result, Context>(
  options: HealthCheckFilterOptions,
): HealthCheckFilter<Event, Result, Context> {
  return new HealthCheckFilterImpl<Event, Result, Context>(options)
}

class HealthCheckFilterImpl<Event, Result, Context> implements HealthCheckFilter<Event, Result, Context> {
  readonly #options: HealthCheckFilterOptions
  readonly #state: HealthCheckState
  readonly #intervalMs: number
  readonly #now: () => number

  constructor(options: HealthCheckFilterOptions) {
    const intervalMs = options.intervalMs ?? 15 * 60_000
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
      throw new Error(`Invalid health check interval: '${intervalMs}'`)
    }
    this.#options = options
    this.#intervalMs = intervalMs
    this.#now = options.now ?? Date.now
    let last = Number.NEGATIVE_INFINITY
    this.#state = options.state ?? {
      getLastCheckTime: async () => last,
      setLastCheckTime: async (time) => {
        last = time
      },
    }
  }

  async around(event: Event, _context: Context, next: (event: Event) => Promise<Result>): Promise<Result> {
    try {
      const now = this.#now()
      if (now - (await this.#state.getLastCheckTime()) >= this.#intervalMs) {
        // Claim the check first, so concurrent events do not all run it
        await this.#state.setLastCheckTime(now)
        const health = await this.#options.check()
        if (health.status !== 'OK') {
          logger.warn('Service health is not OK', { health })
        }
        await this.#options.afterCheck?.(health)
      }
    } catch (error: unknown) {
      logger.error('Health check failed', { error })
    }
    return await next(event)
  }
}
