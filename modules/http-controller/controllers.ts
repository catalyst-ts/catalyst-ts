import type { HttpApiRequest } from '@catalyst-ts/http-api'
import { type ComponentCatalog, componentKey, defaultComponentCatalog, Stereotype } from '@catalyst-ts/stereotypes'

import type { HttpDispatcher } from './dispatcher.ts'

/**
 * The part of a registry of `@catalyst-ts/registry` that {@link addControllers} uses. The shape is the contract, so
 * this package does not depend on `@catalyst-ts/registry`.
 */
export interface ControllerRegistry {
  locate<T>(options: { readonly key: string | symbol; readonly event?: { readonly eventId: string } }): Promise<T>
}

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
  readonly event?: (request: HttpApiRequest<unknown, Principal>) => { readonly eventId: string }
}

/**
 * Adds every `@Controller` class of the catalog to the dispatcher. The controller instances come from the registry
 * (register them first, for example with `registerComponents`), so they get their injected fields and their scope.
 *
 * @returns The registry keys of the controllers
 */
export function addControllers<Principal>(
  dispatcher: HttpDispatcher<Principal>,
  registry: ControllerRegistry,
  options: AddControllersOptions<Principal> = {},
): (string | symbol)[] {
  const event = options.event ?? ((request) => ({ eventId: request.requestId }))
  const keys: (string | symbol)[] = []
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
