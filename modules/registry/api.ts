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

const DEFAULT_PROVIDER: RegistryProvider = new DefaultRegistryProvider()

interface RegistryState {
  provider?: RegistryProvider
  readonly registries: Map<string, Registry<EventContext>>
}

// The state is kept on globalThis, so that two copies of this package in one process share the provider and the
// registries
const KEY = Symbol.for('@catalyst-ts/registry.api')
const store = globalThis as { [KEY]?: RegistryState }
store[KEY] ??= { registries: new Map() }
const state: RegistryState = store[KEY]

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
    let registry = state.registries.get(name)
    if (registry === undefined) {
      registry = RegistryAPI.getGlobalRegistryProvider().getRegistry<E>() as unknown as Registry<EventContext>
      state.registries.set(name, registry)
    }
    return registry
  },

  /**
   * Set a new global registry provider. This will replace the current global registry provider.
   *
   * @param newProvider a new global registry provider.
   * @returns true if the provider was set successfully.
   */
  setGlobalRegistryProvider(newProvider: RegistryProvider): boolean {
    state.provider = newProvider
    return true
  },

  /**
   * Gets the current global registry provider.
   * @returns the global registry provider.
   */
  getGlobalRegistryProvider(): RegistryProvider {
    return state.provider ?? DEFAULT_PROVIDER
  },
}
