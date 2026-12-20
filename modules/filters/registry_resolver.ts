import type { ResolvedTarget, ResolveTargetFn } from './dynamic_router.ts'
import type { FilterChainTarget } from './filter.ts'

/**
 * The part of a registry that `createRegistryResolver` uses. A `Registry` from `@catalyst-ts/registry` has it.
 */
export interface TargetRegistry<RegistryEvent> {
  has(key: string): boolean
  scopeOf(key: string): string | undefined
  locate<T>(key: string, event?: RegistryEvent): Promise<T>
}

export interface RegistryResolverOptions<Event, Context, RegistryEvent> {
  /**
   * Put before the route to make the registry key, for example `'handler/'`. The default is no prefix.
   */
  readonly prefix?: string

  /**
   * Returns the registry event context that Event-scoped components need, for example `{ eventId }`. The default
   * uses the router context.
   */
  readonly registryEvent?: (event: Event, context: Context) => RegistryEvent | undefined
}

/**
 * Returns a `DynamicRouter` resolver that locates the target in a registry, with the key `prefix + route`. A route
 * without a registration resolves to undefined, so the router uses its default target.
 *
 * Only Application-scoped targets are cacheable: a target with another scope belongs to one event, so the router
 * resolves it again for each event.
 *
 * @example
 * ```typescript
 * const router = createDynamicRouter({
 *   route: (event) => event.type,
 *   resolve: createRegistryResolver(registry, { prefix: 'handler/' }),
 *   cache: { enabled: true },
 * })
 * ```
 */
export function createRegistryResolver<Event, Result, Context, RegistryEvent = Context>(
  registry: TargetRegistry<RegistryEvent>,
  options: RegistryResolverOptions<Event, Context, RegistryEvent> = {},
): ResolveTargetFn<Event, Result, Context> {
  const prefix = options.prefix ?? ''
  const registryEvent = options.registryEvent ?? ((_event, context) => context as unknown as RegistryEvent)

  return async (route, event, context): Promise<ResolvedTarget<Event, Result, Context> | undefined> => {
    const key = `${prefix}${route}`
    if (!registry.has(key)) {
      return undefined
    }
    const target = await registry.locate<FilterChainTarget<Event, Result, Context>>(key, registryEvent(event, context))
    if (
      typeof target !== 'function' &&
      (typeof target !== 'object' || target === null || typeof target.execute !== 'function')
    ) {
      throw new Error(`Component '${key}' is not a function or an object with execute()`)
    }
    return { target, cacheable: registry.scopeOf(key) === 'Application' }
  }
}
