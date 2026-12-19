import { getLibraryLogger } from '@catalyst-ts/logger-api'

import type { Filter } from './filter.ts'

const logger = getLibraryLogger('@catalyst-ts/filters')

/**
 * The part of a registry that {@link ScopeCleanupFilter} uses. `@catalyst-ts/registry` registries have it.
 *
 * @template RegistryEvent - The event type of the registry
 */
export interface ScopedRegistry<RegistryEvent extends { readonly eventId: string }> {
  destroy(event?: RegistryEvent): Promise<void>
}

/**
 * Options for {@link ScopeCleanupFilter}.
 *
 * @template Event - The event type of the chain
 * @template Context - The context type of the chain
 * @template RegistryEvent - The event type of the registry
 */
export interface ScopeCleanupFilterOptions<Event, Context, RegistryEvent extends { readonly eventId: string }> {
  /** The registry that holds the Event-scoped instances. */
  readonly registry: ScopedRegistry<RegistryEvent>
  /** Gives the registry event of a chain event: the same value that the chain gives to `locate()`. */
  readonly registryEvent: (event: Event, context: Context) => RegistryEvent
}

/**
 * Destroys the Event-scoped instances of an event when the chain finishes, after a success and after a failure.
 * Put it first in the chain, so it runs last.
 *
 * A failure of `destroy()` does not change the outcome of the chain: it is logged with the library logger
 * `@catalyst-ts/filters`, and the result or the error goes on.
 *
 * @example
 * ```typescript
 * const chain = new DefaultFilterChainBuilder<Request, Response, Context>()
 *   .addFilter(new ScopeCleanupFilter({ registry, registryEvent: (request) => ({ eventId: request.requestId }) }))
 *   .addFilter(errorFilter)
 *   .setTarget(controller)
 *   .build()
 * ```
 *
 * @template Event - The event type of the chain
 * @template Result - The result type of the chain
 * @template Context - The context type of the chain
 * @template RegistryEvent - The event type of the registry
 */
export class ScopeCleanupFilter<
  Event,
  Result,
  Context,
  RegistryEvent extends { readonly eventId: string } = { readonly eventId: string },
> implements Filter<Event, Result, Context>
{
  readonly #options: ScopeCleanupFilterOptions<Event, Context, RegistryEvent>

  constructor(options: ScopeCleanupFilterOptions<Event, Context, RegistryEvent>) {
    this.#options = options
  }

  async success(event: Event, result: Result, context: Context): Promise<Result> {
    await this.#cleanup(event, context)
    return result
  }

  async failure(event: Event, error: unknown, context: Context): Promise<Result> {
    await this.#cleanup(event, context)
    throw error
  }

  async #cleanup(event: Event, context: Context): Promise<void> {
    let registryEvent: RegistryEvent | undefined
    try {
      registryEvent = this.#options.registryEvent(event, context)
      await this.#options.registry.destroy(registryEvent)
    } catch (error: unknown) {
      logger.error('Failed to destroy the Event-scoped instances', { eventId: registryEvent?.eventId, error })
    }
  }
}
