import type { EventContext, Registry, RegistryProvider } from './types.ts'
import { DefaultRegistry } from './registry.ts'

/**
 * Default implementation of the RegistryProvider interface returns the DefaultRegistry.
 *
 * @template E - The event type for registries managed by this provider
 */
export class DefaultRegistryProvider implements RegistryProvider {
  getRegistry<E extends EventContext = EventContext>(): Registry<E> {
    return new DefaultRegistry<E>()
  }
}

// Private state using module-level closure
const registries: Map<string, Registry<EventContext>> = new Map()
let provider: RegistryProvider = new DefaultRegistryProvider()

/**
 * The RegistryAPI provides access to the global registry provider.
 */
export const RegistryAPI = {
  /**
   * Gets a registry instance from the global registry provider. The API maintains
   * a global cache of registry instances, so subsequent calls with the same names
   * will return the same instances.
   *
   * If no name is provided, returns the default registry.
   *
   * @param name Optional name of the registry
   * @returns A Registry instance
   */
  getRegistry<E extends EventContext = EventContext>(name: string = 'default'): Registry<E> {
    if (!registries.has(name)) {
      registries.set(name, provider.getRegistry<E>() as unknown as Registry<EventContext>)
    }
    return registries.get(name) as unknown as Registry<E>
  },

  /**
   * Set a new global registry provider. This will replace the current global registry provider.
   *
   * @param newProvider a new global registry provider.
   * @returns true if the provider was set successfully.
   */
  setGlobalRegistryProvider(newProvider: RegistryProvider): boolean {
    provider = newProvider
    return true
  },

  /**
   * Gets the current global registry provider.
   * @returns the global registry provider.
   */
  getGlobalRegistryProvider(): RegistryProvider {
    return provider
  },
}
