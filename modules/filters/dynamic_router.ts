import { type CalculateRouteFn, RouteCalculationError } from './content_based_router.ts'
import type { ExecuteTarget, FilterChainTarget } from './filter.ts'
import { routeTargetError } from './route_errors.ts'

/**
 * Error thrown when route resolution fails.
 */
export class RouteResolutionError extends Error {
  override readonly name = 'RouteResolutionError'
  constructor(route: string, cause?: unknown) {
    super(`Failed to resolve route: '${route}'`, { cause })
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
  /** When the entry was resolved. Used for TTL expiry only; LRU order is the Map's insertion order. */
  createdAt: number
}

/**
 * A resolved target, with a flag that says whether the router may cache it.
 */
export interface ResolvedTarget<Event, Result, Context> {
  readonly target: FilterChainTarget<Event, Result, Context>

  /**
   * False when the target belongs to one event, for example an Event-scoped or Prototype-scoped component: the router
   * then resolves the route again for the next event. The default is true.
   */
  readonly cacheable?: boolean
}

/**
 * Function type for resolving a route to a target. It gets the event and the context too, so that it can resolve a
 * target that belongs to one event. Return a `ResolvedTarget` with `cacheable: false` for such a target, so that the
 * router does not cache it.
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
  event: Event,
  context: Context,
) => Promise<FilterChainTarget<Event, Result, Context> | ResolvedTarget<Event, Result, Context> | undefined>

/**
 * A target is a function or an object with `execute`. Anything else with a `target` property is a ResolvedTarget.
 */
function isResolvedTarget<Event, Result, Context>(
  value: FilterChainTarget<Event, Result, Context> | ResolvedTarget<Event, Result, Context>,
): value is ResolvedTarget<Event, Result, Context> {
  return typeof value === 'object' && value !== null && !('execute' in value) && 'target' in value
}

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
   *
   * Do not cache a target that belongs to one event, for example an Event-scoped component from the registry: the
   * next events would get the same, stale instance. A resolver marks such a target with `cacheable: false`, and
   * `createRegistryResolver` does this for every component that is not Application-scoped.
   */
  cache?: RouterCacheOptions
}

/**
 * A target that routes each event to a target that it resolves, from {@link createDynamicRouter}.
 *
 * @template Event - The input event type
 * @template Result - The result type
 * @template Context - The context type shared across the chain
 */
export interface DynamicRouter<Event, Result, Context> extends ExecuteTarget<Event, Result, Context> {
  /** Clears the route cache. */
  clearCache(): void
  /** The number of routes in the cache. */
  getCacheSize(): number
}

/**
 * A target that can be used in a filter chain to dynamically route events to different targets.
 * This is a variation of {@link createContentBasedRouter}, the only difference here is that after the route
 * is calculated, the target is resolved asynchronously.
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
 * const router = createDynamicRouter({
 *   route: (event) => event.type,
 *   resolve: async (route) => targetMap.get(route),
 *   default: notFoundTarget,
 *   cache: { enabled: true }
 * })
 *
 * // Use in a filter chain
 * const chain = createFilterChain()
 *   .use(authFilter)
 *   .to(router)
 *
 * // Execute with different event types
 * await chain.execute({ type: 'user', id: 123 }, context)
 * await chain.execute({ type: 'order', id: 456 }, context)
 * ```
 *
 * @throws {RouteCalculationError} If route calculation fails
 * @throws {RouteResolutionError} If route resolution fails and no default target is available
 */
export function createDynamicRouter<Event, Result, Context>(
  options: DynamicRouterOptions<Event, Result, Context>,
): DynamicRouter<Event, Result, Context> {
  return new DynamicRouterImpl(options)
}

class DynamicRouterImpl<Event, Result, Context> implements DynamicRouter<Event, Result, Context> {
  private readonly cache: Map<Route, CacheEntry<Event, Result, Context>>
  private readonly cacheEnabled: boolean
  private readonly cacheTtlMs: number
  private readonly cacheMaxSize: number

  private readonly options: DynamicRouterOptions<Event, Result, Context>

  constructor(options: DynamicRouterOptions<Event, Result, Context>) {
    this.options = options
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

    // Check TTL if configured. TTL counts from resolution, not from last access.
    if (this.cacheTtlMs > 0) {
      const age = Date.now() - entry.createdAt
      if (age > this.cacheTtlMs) {
        this.cache.delete(route)
        return undefined
      }
    }

    // Move the entry to the end of the Map to mark it most recently used
    this.cache.delete(route)
    this.cache.set(route, entry)
    return entry.target
  }

  private setCachedTarget(route: Route, target: FilterChainTarget<Event, Result, Context>): void {
    if (!this.cacheEnabled) return

    // Enforce max size by evicting the least recently used entry (the first key in the Map)
    if (!this.cache.has(route) && this.cache.size >= this.cacheMaxSize) {
      const oldestRoute = this.cache.keys().next().value
      if (oldestRoute !== undefined) {
        this.cache.delete(oldestRoute)
      }
    }

    this.cache.delete(route)
    this.cache.set(route, {
      target,
      createdAt: Date.now(),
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

    let target: FilterChainTarget<Event, Result, Context> | undefined = this.getCachedTarget(route)
    if (target === undefined) {
      try {
        const resolved = await this.options.resolve(route, event, context)
        if (resolved === undefined) {
          throw new Error(`No target for route: '${route}'`)
        }
        // Only cache targets that were actually resolved, never the default fallback, and only when allowed
        if (isResolvedTarget(resolved)) {
          target = resolved.target
          if (resolved.cacheable !== false) {
            this.setCachedTarget(route, target)
          }
        } else {
          target = resolved
          this.setCachedTarget(route, target)
        }
      } catch (error) {
        if (this.options.default) {
          target = this.options.default
        } else {
          throw new RouteResolutionError(route, error)
        }
      }
    }

    // Execute the target
    try {
      if (typeof target === 'function') {
        return await target(event, context)
      }
      return await target.execute(event, context)
    } catch (error) {
      // Do not change the error: record its route, see getErrorRoute
      throw routeTargetError(error, route)
    }
  }
}
