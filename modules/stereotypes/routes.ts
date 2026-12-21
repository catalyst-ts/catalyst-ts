import type { EventContext, Registry } from '@catalyst-ts/registry'

import {
  type ClassType,
  type ComponentCatalog,
  componentKey,
  defaultComponentCatalog,
  getAllMappingDetails,
  getComponentDetails,
} from './decorators.ts'
import { Stereotype, type StereotypeKind } from './types.ts'

/**
 * A route from a mapped method of a class: the pattern and metadata of the mapping, and a handler that calls the
 * method. A dispatcher reads what it needs from the metadata: an HTTP dispatcher reads `method`, `version` and the
 * `path` prefix of the controller. This package knows no dispatcher; a dispatcher declares the shape that it takes.
 *
 * @template Event - The event type of the handler
 */
export interface MappedRoute<Event = unknown> {
  /** The pattern of the mapping, for example `orders/{id}`. */
  readonly pattern: string
  /**
   * The metadata of the component, then the metadata of the mapping (which wins), then `controller` (the class name)
   * and `handler` (the method name).
   */
  readonly metadata: Readonly<Record<string, unknown>>
  /** Gets the instance for the event and calls the method with the event. */
  readonly handler: (event: Event) => Promise<unknown>
}

/**
 * Returns a route for each mapped method of a class (`@mapping` or `defineMapping`).
 *
 * @example
 * ```ts
 * const dispatcher = createHttpDispatcher().addRoutes(mappedRoutes(OrderController, () => orders))
 * ```
 *
 * @param controller - The class, with mappings
 * @param instance - Gives the instance for an event, for example from the registry
 * @returns The routes, in the order of the mappings
 * @throws {Error} The class has no mappings
 */
export function mappedRoutes<T extends object, Event = unknown>(
  controller: ClassType<T>,
  instance: (event: Event) => T | Promise<T>,
): MappedRoute<Event>[] {
  const details = getComponentDetails(controller)
  const mappings = getAllMappingDetails(controller)
  if (mappings.size === 0) {
    throw new Error(`Controller '${controller.name}' has no mappings`)
  }
  return [...mappings].map(([name, mapping]) => ({
    pattern: mapping.pattern,
    metadata: { ...details?.metadata, ...mapping.metadata, controller: controller.name, handler: String(name) },
    handler: async (event: Event) => {
      const target = (await instance(event)) as Record<string | symbol, unknown>
      return await (target[name] as (event: Event) => unknown).call(target, event)
    },
  }))
}

/**
 * Options for {@link catalogRoutes}.
 *
 * @template Event - The event type of the handlers
 * @template E - The event type of the registry
 */
export interface CatalogRoutesOptions<Event = unknown, E extends EventContext = EventContext> {
  /** The catalog of the classes. The default is `defaultComponentCatalog`. */
  readonly catalog?: ComponentCatalog
  /** The stereotype of the classes. The default is `Controller`. */
  readonly stereotype?: StereotypeKind
  /** Only the classes in this namespace. */
  readonly namespace?: string
  /**
   * Gives the registry event of an event, for Event-scoped classes. The default is none: then the registry uses the
   * active event scope (see `@catalyst-ts/async-context`), which the runtime adapters open for each request and
   * message.
   */
  readonly event?: (event: Event) => E
}

/**
 * Returns the routes of every class of a stereotype in the catalog (the `@Controller` classes by default). The
 * instances come from the registry (register them first, for example with `registerComponents`), so they get their
 * injected fields and their scope.
 *
 * @example
 * ```ts
 * registerComponents(registry)
 * const dispatcher = createHttpDispatcher().addRoutes(catalogRoutes(registry))
 * ```
 *
 * @param registry - The registry with the classes
 * @param options - The catalog, stereotype and namespace, and the registry event
 * @returns The routes of all the classes
 */
export function catalogRoutes<Event = unknown, E extends EventContext = EventContext>(
  registry: Registry<E>,
  options: CatalogRoutesOptions<Event, E> = {},
): MappedRoute<Event>[] {
  const components = (options.catalog ?? defaultComponentCatalog).query({
    stereotype: options.stereotype ?? Stereotype.Controller,
    namespace: options.namespace,
  })
  return components.flatMap((component) => {
    const key = componentKey(component)
    return mappedRoutes(component.constructor as ClassType<object>, async (event: Event) =>
      options.event === undefined
        ? await registry.locate<object>(key)
        : await registry.locate<object>({ key, event: options.event(event) }),
    )
  })
}
