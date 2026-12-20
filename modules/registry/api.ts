import { createRegistry } from './registry.ts'
import type { EventContext, Registry, RegistryProvider } from './types.ts'

/**
 * Returns a {@link RegistryProvider} that gives a new {@link createRegistry} for each name. It is the provider until
 * the application sets one.
 */
export function createRegistryProvider(): RegistryProvider {
  return {
    getRegistry<E extends EventContext = EventContext>(): Registry<E> {
      return createRegistry<E>()
    },
  }
}

const DEFAULT_PROVIDER: RegistryProvider = createRegistryProvider()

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
      registry = RegistryAPI.getProvider().getRegistry<E>() as unknown as Registry<EventContext>
      state.registries.set(name, registry)
    }
    return registry
  },

  /**
   * Sets the global registry provider. It replaces the current provider. The registries that {@link RegistryAPI.getRegistry} gave
   * before stay as they are: set the provider before the first call.
   *
   * @param provider The new global provider
   */
  setGlobalProvider(provider: RegistryProvider): void {
    state.provider = provider
  },

  /**
   * Gets the global registry provider.
   *
   * @returns The provider. Without a provider, one that gives a new {@link createRegistry} for each name.
   */
  getProvider(): RegistryProvider {
    return state.provider ?? DEFAULT_PROVIDER
  },

  /**
   * Removes the global provider, and forgets the registries that {@link RegistryAPI.getRegistry} gave. The next call of
   * {@link RegistryAPI.getRegistry} makes a new registry from the default provider. Use it between tests.
   */
  disable(): void {
    delete state.provider
    state.registries.clear()
  },
}
