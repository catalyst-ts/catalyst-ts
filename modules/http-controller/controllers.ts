import type { HttpApiRequest } from '@catalyst-ts/http-api'
import type { ComponentKey, EventContext, Registry } from '@catalyst-ts/registry'
import { type ComponentCatalog, componentKey, defaultComponentCatalog, Stereotype } from '@catalyst-ts/stereotypes'

import type { HttpDispatcher } from './dispatcher.ts'

/**
 * Options for {@link addControllers}.
 */
export interface AddControllersOptions<Principal> {
  /** The catalog of the controller classes. The default is `defaultComponentCatalog`. */
  readonly catalog?: ComponentCatalog
  /** Only the controllers in this namespace. */
  readonly namespace?: string
  /**
   * Gives the registry event of a request, for Event-scoped controllers. The default is the request id, so a
   * `createScopeCleanupFilter` with the same event can destroy the instances after the request.
   */
  readonly event?: (request: HttpApiRequest<unknown, Principal>) => EventContext
}

/**
 * Adds every `@Controller` class of the catalog to the dispatcher. The controller instances come from the registry
 * (register them first, for example with `registerComponents`), so they get their injected fields and their scope.
 *
 * @returns The registry keys of the controllers
 */
export function addControllers<Principal>(
  dispatcher: HttpDispatcher<Principal>,
  registry: Registry<EventContext>,
  options: AddControllersOptions<Principal> = {},
): ComponentKey[] {
  const event = options.event ?? ((request) => ({ eventId: request.requestId }))
  const keys: ComponentKey[] = []
  const controllers = (options.catalog ?? defaultComponentCatalog).query({
    stereotype: Stereotype.Controller,
    namespace: options.namespace,
  })
  for (const controller of controllers) {
    const key = componentKey(controller)
    dispatcher.addController(
      controller.constructor as new () => object,
      async (request) => await registry.locate<object>({ key, event: event(request) }),
    )
    keys.push(key)
  }
  return keys
}
