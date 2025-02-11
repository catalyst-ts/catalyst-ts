import { ExecuteFn, FilterTarget } from './filter.ts'

/**
 * Function type for determining the route based on an event.
 * Returns a string identifier that maps to a target.
 */
export type RouteFn<E, C> = (event: E, context: C) => string | Promise<string>

/**
 * Configuration for a router target.
 */
export interface RouterConfig<E, R, C> {
  /**
   * Function to determine the route based on the event.
   */
  routeFn: RouteFn<E, C>

  /**
   * Map of route identifiers to their corresponding targets.
   */
  routes: Map<string, ExecuteFn<E, R, C> | FilterTarget<E, R, C>>

  /**
   * Optional default target to use when no route matches.
   * If not provided and no route matches, an error will be thrown.
   */
  defaultTarget?: ExecuteFn<E, R, C> | FilterTarget<E, R, C>
}

/**
 * Error thrown when no route matches and no default target is provided.
 */
export class NoRouteMatchError extends Error {
  constructor(route: string) {
    super(`No target found for route: ${route}`)
    this.name = 'NoRouteMatchError'
  }
}

/**
 * A router target that determines the final target based on the event.
 */
export class RouterTarget<E, R, C> implements FilterTarget<E, R, C> {
  private routeFn: RouteFn<E, C>
  private routes: Map<string, ExecuteFn<E, R, C>>
  private defaultTarget?: ExecuteFn<E, R, C>

  constructor(config: RouterConfig<E, R, C>) {
    this.routeFn = config.routeFn
    this.routes = new Map()

    // Convert all targets to ExecuteFn
    for (const [route, target] of config.routes) {
      if (typeof target === 'function') {
        this.routes.set(route, target)
      } else {
        this.routes.set(route, target.execute.bind(target))
      }
    }

    // Convert default target if provided
    if (config.defaultTarget) {
      if (typeof config.defaultTarget === 'function') {
        this.defaultTarget = config.defaultTarget
      } else {
        this.defaultTarget = config.defaultTarget.execute.bind(config.defaultTarget)
      }
    }
  }

  /**
   * Add a new route to the router.
   */
  addRoute(route: string, target: ExecuteFn<E, R, C> | FilterTarget<E, R, C>): void {
    if (typeof target === 'function') {
      this.routes.set(route, target)
    } else {
      this.routes.set(route, target.execute.bind(target))
    }
  }

  /**
   * Remove a route from the router.
   */
  removeRoute(route: string): void {
    this.routes.delete(route)
  }

  /**
   * Set the default target to use when no route matches.
   */
  setDefaultTarget(target: ExecuteFn<E, R, C> | FilterTarget<E, R, C>): void {
    if (typeof target === 'function') {
      this.defaultTarget = target
    } else {
      this.defaultTarget = target.execute.bind(target)
    }
  }

  /**
   * Execute the router by determining the route and delegating to the appropriate target.
   */
  async execute(event: E, context: C): Promise<R> {
    const route = await Promise.resolve(this.routeFn(event, context))
    const target = this.routes.get(route) ?? this.defaultTarget

    if (!target) {
      throw new NoRouteMatchError(route)
    }

    return await target(event, context)
  }
}
