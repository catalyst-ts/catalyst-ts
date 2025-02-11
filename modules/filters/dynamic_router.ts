import type { ExecuteTarget, FilterChainTarget } from './filter.ts'

/**
 * Error thrown when route resolution fails.
 */
export class RouteResolutionError extends Error {
  override readonly name = 'RouteResolutionError'
  constructor(route: string, cause?: unknown) {
    super(`Failed to resolve route: ${route}`, { cause })
  }
}

/**
 * Error thrown when route calculation fails.
 */
export class RouteCalculationError extends Error {
  override readonly name = 'RouteCalculationError'
  constructor(message: string, cause?: unknown) {
    super(`Failed to calculate route: ${message}`, { cause })
  }
}

/**
 * A string representing a route.
 */
export type Route = string

/**
 * Cache configuration for the dynamic router.
 */
export interface RouterCacheOptions {
  /**
   * Whether to enable route caching.
   * When enabled, resolved targets will be cached by route.
   * Defaults to false.
   */
  readonly enabled: boolean

  /**
   * Maximum number of routes to cache.
   * When exceeded, least recently used routes will be evicted.
   * Defaults to 100.
   */
  readonly maxSize?: number

  /**
   * Time-to-live for cached routes in milliseconds.
   * After this time, the route will be re-resolved.
   * Set to 0 for no expiry.
   * Defaults to 0.
   */
  readonly ttlMs?: number
}

/**
 * Internal cache entry type.
 */
interface CacheEntry<Event, Result, Context> {
  target: FilterChainTarget<Event, Result, Context>
  timestamp: number
}

/**
 * Function type for determining the route based on an event. Returns a
 * string identifier that maps to a target.
 *
 * @example
 * ```typescript
 * const routeByType: CalculateRouteFn<MyEvent, MyContext> = (event, context) => {
 *   return event.type // e.g., "user", "order", "product"
 * }
 * ```
 */
export type CalculateRouteFn<Event, Context> = (event: Event, context: Context) => Route

/**
 * Function type for resolving a route to a target.
 *
 * @example
 * ```typescript
 * const resolveTarget: ResolveTargetFn<MyEvent, MyResult, MyContext> = async (route) => {
 *   const target = await loadTarget(route)
 *   return target ?? defaultTarget
 * }
 * ```
 */
export type ResolveTargetFn<Event, Result, Context> = (
  route: Route,
) => Promise<FilterChainTarget<Event, Result, Context> | undefined>

/**
 * Options for configuring a dynamic router target.
 *
 * @example
 * ```typescript
 * const options: DynamicRouterOptions<MyEvent, MyResult, MyContext> = {
 *   route: (event) => event.type,
 *   resolve: async (route) => targetMap.get(route),
 *   default: fallbackTarget,
 *   cache: { enabled: true, maxSize: 1000, ttlMs: 60000 }
 * }
 * ```
 */
export interface DynamicRouterOptions<Event, Result, Context> {
  /**
   * The function to determine the route based on the event.
   * This can be synchronous or asynchronous.
   */
  route: CalculateRouteFn<Event, Context>

  /**
   * The target resolver to use for looking up targets.
   * This should be asynchronous to support loading targets on demand.
   */
  resolve: ResolveTargetFn<Event, Result, Context>

  /**
   * The default target to use when no route matches or resolution fails.
   * If not provided and no route matches or resolution fails, an error will be thrown.
   */
  default?: FilterChainTarget<Event, Result, Context>

  /**
   * Cache configuration for resolved routes.
   * When enabled, resolved targets will be cached to improve performance.
   */
  cache?: RouterCacheOptions
}

/**
 * A target that can be used in a filter chain to dynamically route events to different targets.
 *
 * This target will:
 * 1. Calculate a route based on the event and context
 * 2. Resolve that route to a concrete target (using cache if enabled)
 * 3. Execute the resolved target with the original event and context
 *
 * If resolution fails and a default target is provided, it will be used as a fallback.
 *
 * @example
 * ```typescript
 * // Create a router with a map of targets
 * const targetMap = new Map([
 *   ['user', userTarget],
 *   ['order', orderTarget],
 * ])
 *
 * const router = new DynamicRouter({
 *   route: (event) => event.type,
 *   resolve: async (route) => targetMap.get(route),
 *   default: notFoundTarget,
 *   cache: { enabled: true }
 * })
 *
 * // Use in a filter chain
 * const chain = new FilterChainBuilder()
 *   .addFilter(authFilter)
 *   .setTarget(router)
 *   .build()
 *
 * // Execute with different event types
 * await chain.execute({ type: 'user', id: 123 }, context)
 * await chain.execute({ type: 'order', id: 456 }, context)
 * ```
 *
 * @throws {RouteCalculationError} If route calculation fails
 * @throws {RouteResolutionError} If route resolution fails and no default target is available
 */
export class DynamicRouter<Event, Result, Context> implements ExecuteTarget<Event, Result, Context> {
  private readonly cache: Map<Route, CacheEntry<Event, Result, Context>>
  private readonly cacheEnabled: boolean
  private readonly cacheTtlMs: number
  private readonly cacheMaxSize: number

  constructor(private readonly options: DynamicRouterOptions<Event, Result, Context>) {
    const { cache } = options
    this.cacheEnabled = cache?.enabled ?? false
    this.cacheTtlMs = cache?.ttlMs ?? 0
    this.cacheMaxSize = cache?.maxSize ?? 100
    this.cache = new Map()
  }

  /**
   * Clears the route cache.
   */
  clearCache(): void {
    this.cache.clear()
  }

  /**
   * Gets the current size of the route cache.
   */
  getCacheSize(): number {
    return this.cache.size
  }

  private getCachedTarget(route: Route): FilterChainTarget<Event, Result, Context> | undefined {
    if (!this.cacheEnabled) return undefined

    const entry = this.cache.get(route)
    if (!entry) return undefined

    // Check TTL if configured
    if (this.cacheTtlMs > 0) {
      const age = Date.now() - entry.timestamp
      if (age > this.cacheTtlMs) {
        this.cache.delete(route)
        return undefined
      }
    }

    // Update entry timestamp for LRU
    entry.timestamp = Date.now()
    return entry.target
  }

  private setCachedTarget(route: Route, target: FilterChainTarget<Event, Result, Context>): void {
    if (!this.cacheEnabled) return

    // Enforce max size using LRU eviction
    if (this.cache.size >= this.cacheMaxSize) {
      let oldestRoute: Route | undefined
      let oldestTime = Infinity

      for (const [r, entry] of this.cache) {
        if (entry.timestamp < oldestTime) {
          oldestTime = entry.timestamp
          oldestRoute = r
        }
      }

      if (oldestRoute) {
        this.cache.delete(oldestRoute)
      }
    }

    this.cache.set(route, {
      target,
      timestamp: Date.now(),
    })
  }

  async execute(event: Event, context: Context): Promise<Result> {
    let route: string
    try {
      route = this.options.route(event, context)
      if (route !== undefined && route !== null && route.trim() === '') {
        throw new Error('Route cannot be empty')
      }
    } catch (error) {
      throw new RouteCalculationError(error instanceof Error ? error.message : 'Unknown error', error)
    }

    let target: FilterChainTarget<Event, Result, Context> | undefined
    try {
      target = this.getCachedTarget(route) ?? await this.options.resolve(route)
      if (target === undefined) {
        throw new Error(`Failed to resolve target for route: ${route}`)
      }
    } catch (error) {
      if (this.options.default) {
        target = this.options.default
      } else {
        throw new RouteResolutionError(route, error)
      }
    }
    this.setCachedTarget(route, target)

    // Execute the target
    try {
      if (typeof target === 'function') {
        return await target(event, context)
      }
      return await target.execute(event, context)
    } catch (error) {
      // Preserve the original error but add context
      throw error instanceof Error
        ? Object.assign(error, { route })
        : new Error(`Target execution failed for route: ${route}`, { cause: error })
    }
  }
}
