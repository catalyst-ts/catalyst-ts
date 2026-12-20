import { type Route, RouteResolutionError } from './dynamic_router.ts'
import type { ExecuteTarget, FilterChainTarget } from './filter.ts'
import { routeTargetError } from './route_errors.ts'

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
 * Error thrown when route calculation fails.
 */
export class RouteCalculationError extends Error {
  override readonly name = 'RouteCalculationError'
  constructor(message: string, cause?: unknown) {
    super(`Failed to calculate route: ${message}`, { cause })
  }
}

/**
 * Options for configuring a default router target.
 *
 * @template Event - The input event type
 * @template Result - The result type
 * @template Context - The context type shared across the chain
 */
export interface ContentBasedRouterOptions<Event, Result, Context> {
  /**
   * Function to extract the route from an event.
   * This is used to determine which target to execute.
   */
  readonly route: CalculateRouteFn<Event, Context>

  /**
   * Map of routes to their corresponding targets.
   * Each route string maps to a target that will handle events for that route.
   */
  readonly targets: Map<Route, FilterChainTarget<Event, Result, Context>>

  /**
   * Default target to use when a route is not found in the targets map.
   * If not provided, a RouteResolutionError will be thrown for unknown routes.
   */
  readonly default?: FilterChainTarget<Event, Result, Context>
}

/**
 * A simple router implementation that uses a map to resolve routes to targets. The routes
 * are calculated synchronously based on a user provided funtion which maps to a target id.
 *
 * This router is useful for cases where you have a static set of routes and don't need
 * the dynamic resolution capabilities of DynamicRouter. It provides a simpler and more
 * efficient implementation for map-based routing.
 *
 * @example
 * ```typescript
 * const router = createContentBasedRouter({
 *   route: (event) => event.type,
 *   targets: new Map([
 *     ['user', userTarget],
 *     ['order', orderTarget],
 *   ]),
 *   default: notFoundTarget,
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
 * @template Event - The input event type
 * @template Result - The result type
 * @template Context - The context type shared across the chain
 */
export function createContentBasedRouter<Event, Result, Context>(
  options: ContentBasedRouterOptions<Event, Result, Context>,
): ExecuteTarget<Event, Result, Context> {
  return new ContentBasedRouterImpl(options)
}

class ContentBasedRouterImpl<Event, Result, Context> implements ExecuteTarget<Event, Result, Context> {
  private readonly options: ContentBasedRouterOptions<Event, Result, Context>

  constructor(options: ContentBasedRouterOptions<Event, Result, Context>) {
    this.options = options
  }

  async execute(event: Event, context: Context): Promise<Result> {
    // Calculate route
    let route: Route
    try {
      route = this.options.route(event, context)
      if (route !== undefined && route !== null && route.trim() === '') {
        throw new Error('Route cannot be empty')
      }
    } catch (error) {
      throw new RouteCalculationError(error instanceof Error ? error.message : 'Unknown error', error)
    }

    // Resolve target
    const target = this.options.targets.get(route) ?? this.options.default
    if (!target) {
      throw new RouteResolutionError(route)
    }

    // Execute target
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
