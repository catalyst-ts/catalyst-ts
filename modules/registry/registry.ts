import { AsyncLocalStorage } from 'node:async_hooks'

import {
  type BuilderConstructor,
  type ComponentBuilder,
  type ComponentKey,
  type EventContext,
  type FactoryFn,
  isValidComponentKey,
  type KeyParameters,
  type LateBindingFn,
  type LifecycleManager,
  type LocateOptions,
  OPTIONAL_TOKEN,
  type Provider,
  type RegistrationOptions,
  type Registry,
  Scope,
} from './types.ts'
import {
  _getEventFieldName,
  _getKeyFieldName,
  _getLocateFieldMetadata,
  _getParametersFieldName,
  _getRegistryFieldName,
  type _LocateFieldMetadata,
} from './decorators.ts'

interface Registration<T, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>> {
  readonly scope: Scope
  readonly factory?: FactoryFn<T, E, R>
  readonly builder?: BuilderConstructor<T>
  readonly lifecycle?: new (instance: T) => LifecycleManager<T>
  readonly binding?: LateBindingFn<T, E, R>
}

const GLOBAL_CONTEXT_ID = Symbol('@catalyst-ts/registry.registry.GLOBAL_CONTEXT_ID')

/**
 * Default implementation of the Registry interface.
 * Manages component registration, resolution, and lifecycle with support for:
 * - Multiple scope types (Application, Event, Prototype)
 * - Dependency injection via decorators
 * - Path parameter resolution
 * - Component aliasing
 * - Lifecycle management
 *
 * @template E - The event type used by this registry
 *
 * @example
 * ```typescript
 * // Register a singleton component
 * registry.add('config', Scope.Application, ConfigBuilder)
 *
 * // Register a component with path parameters
 * registry.add('user/{userId}', Scope.Event, UserBuilder)
 *
 * // Locate a component with parameters
 * const user = await registry.locate({
 *   key: 'user/{userId}',
 *   parameters: { userId: '123' },
 *   event: { eventId: 'session-1' }
 * })
 * ```
 */
export class DefaultRegistry<E extends EventContext = EventContext> implements Registry<E> {
  private readonly registrations: Map<ComponentKey, Registration<any>> = new Map()
  private readonly instances: Map<string | symbol, Map<ComponentKey, any>> = new Map()
  private readonly lifecycles: Map<string | symbol, Map<ComponentKey, LifecycleManager<any>>> = new Map()
  private readonly aliases: Map<ComponentKey, ComponentKey> = new Map()
  /**
   * The keys being resolved in the current async call chain. It is kept per call chain, so concurrent
   * locate() calls for unrelated components do not see each other's keys as circular dependencies.
   */
  private readonly resolutionChain: AsyncLocalStorage<readonly ComponentKey[]> = new AsyncLocalStorage()
  /** Instances being created, so concurrent locate() calls for the same key share one creation. */
  private readonly pending: Map<string | symbol, Map<ComponentKey, Promise<any>>> = new Map()

  add<T>(keyOrOptions: ComponentKey | RegistrationOptions<T>, scope?: Scope, provider?: Provider<T>): void {
    if (!this.isRegisterOpts(keyOrOptions)) {
      if (scope === undefined || provider === undefined) {
        throw new Error('Scope and provider must be provided when registering a key')
      }

      return this.add(
        this.isBuilderCtor(provider)
          ? { key: keyOrOptions, scope, builder: provider }
          : { key: keyOrOptions, scope, factory: provider },
      )
    }

    if (!isValidComponentKey(keyOrOptions.key)) {
      throw new Error(`Invalid key: '${String(keyOrOptions.key)}'`)
    }

    if (this.registrations.has(keyOrOptions.key) || this.aliases.has(keyOrOptions.key)) {
      throw new Error(`Key already in use: '${String(keyOrOptions.key)}'`)
    }

    if (keyOrOptions.factory === undefined && keyOrOptions.builder === undefined) {
      throw new Error(`Registration '${String(keyOrOptions.key)}' needs a factory or a builder`)
    }

    const registration: Registration<T> = {
      scope: keyOrOptions.scope,
      factory: keyOrOptions.factory,
      builder: keyOrOptions.builder,
      lifecycle: keyOrOptions.lifecycle,
      binding: keyOrOptions.binding,
    }
    this.registrations.set(keyOrOptions.key, registration)
    this.detectCircularDependencyWithMetadata(keyOrOptions.key)
  }

  alias(alias: ComponentKey, target: ComponentKey): void {
    if (!isValidComponentKey(alias)) {
      throw new Error(`Invalid alias key: '${String(alias)}'`)
    }
    if (!isValidComponentKey(target)) {
      throw new Error(`Invalid target key: '${String(target)}'`)
    }

    if (this.registrations.has(alias) || this.aliases.has(alias)) {
      throw new Error(`Key already in use: '${String(alias)}'`)
    }
    if (!this.registrations.has(target) && !this.aliases.has(target)) {
      throw new Error(`No registration found for target key: '${String(target)}'`)
    }
    this.aliases.set(alias, target)
  }

  has(key: ComponentKey): boolean {
    return this.registrations.has(this.resolveAlias(key))
  }

  scopeOf(key: ComponentKey): Scope | undefined {
    return this.registrations.get(this.resolveAlias(key))?.scope
  }

  /**
   * Follows aliases to the key of a registration. Returns the key itself when it is not an alias.
   */
  private resolveAlias(key: ComponentKey): ComponentKey {
    let resolved = key
    while (this.aliases.has(resolved)) {
      resolved = this.aliases.get(resolved)!
    }
    return resolved
  }

  /**
   * Resolves path parameters in a component key using provided parameters.
   *
   * @param key - The component key that may contain path parameters
   * @param parameters - The path parameters to identify the component instance
   *
   * @returns The resolved key with parameters replaced by their values
   */
  private resolvePathParams(key: string, parameters?: KeyParameters): string {
    // Validate all parameters in key are in the input parameters
    const pathParamsInKey = [...key.matchAll(/{([^}]+)}/g)].map((match) => match[1]).sort()
    if (pathParamsInKey.length > 0) {
      let missing: string[] = []
      if (parameters === undefined) {
        missing = pathParamsInKey
      } else {
        for (const paramInKey of pathParamsInKey) {
          if (parameters[paramInKey] === undefined) {
            missing.push(paramInKey)
          }
        }
      }
      if (missing.length > 0) {
        throw new Error(`Key '${key}' requires the path parameters: ${missing.map((name) => `'${name}'`).join(', ')}`)
      }
    }

    // Validate all parameters in the input parameters are in the key
    if (parameters !== undefined) {
      const extra: string[] = []
      for (const paramInInput of Object.keys(parameters)) {
        if (!key.includes(`{${paramInInput}}`)) {
          extra.push(paramInInput)
        }
      }
      if (extra.length > 0) {
        throw new Error(
          `Key '${key}' does not contain the path parameters: ${extra.map((name) => `'${name}'`).join(', ')}`,
        )
      }
    }

    // Now resolve the parameters
    const params = [...key.matchAll(/{([^}]+)}/g)]
    let resolvedKey = key
    for (const param of params) {
      const paramName = param[1]
      const value = parameters?.[paramName]
      resolvedKey = resolvedKey.replace(param[0], String(value))
    }

    return resolvedKey
  }

  async locate<T>(keyOrOpts: ComponentKey | LocateOptions<E>, event?: E): Promise<T> {
    let keyOrAlias: ComponentKey
    let eventArg: E | undefined
    let parameters: KeyParameters | undefined
    let required: boolean

    if (typeof keyOrOpts === 'object' && !Array.isArray(keyOrOpts) && !(keyOrOpts instanceof Symbol)) {
      keyOrAlias = keyOrOpts.key
      eventArg = keyOrOpts.event
      parameters = keyOrOpts.parameters
      required = typeof keyOrOpts.optional === 'boolean' ? !keyOrOpts.optional : true
    } else {
      keyOrAlias = keyOrOpts as ComponentKey
      eventArg = event
      required = true
    }

    const targetKey = this.resolveAlias(keyOrAlias)

    // Get registration
    const registration = this.registrations.get(targetKey)
    if (registration === undefined) {
      if (required) {
        throw new Error(`No registration found for key: '${String(targetKey)}'`)
      } else {
        return undefined as T
      }
    }

    // Resolve path parameters if present
    const resolvedKey = typeof targetKey === 'string' ? this.resolvePathParams(targetKey, parameters) : targetKey

    // Check for circular dependencies during runtime resolution
    const chain = this.resolutionChain.getStore() ?? []
    if (chain.includes(resolvedKey)) {
      throw new Error(`Circular dependency detected: ${[...chain, resolvedKey].map(String).join(' -> ')}`)
    }

    // Resolve with the current key added to this call chain only
    return await this.resolutionChain.run([...chain, resolvedKey], async (): Promise<T> => {
      switch (registration.scope) {
        case Scope.Prototype:
          return await this.createInstance(targetKey, registration, eventArg, parameters)

        case Scope.Event:
          if (eventArg?.eventId === undefined) {
            throw new Error(`Context with eventId is required for Event-scoped component '${String(targetKey)}'`)
          }
          return await this.getOrCreateInstance(
            targetKey,
            resolvedKey,
            registration,
            eventArg.eventId,
            eventArg,
            parameters,
          )

        case Scope.Application:
          return await this.getOrCreateInstance(
            targetKey,
            resolvedKey,
            registration,
            GLOBAL_CONTEXT_ID,
            eventArg,
            parameters,
          )

        default:
          throw new Error(`Unknown scope: '${String(registration.scope)}'`)
      }
    })
  }

  async destroy(event?: E): Promise<void> {
    if (event === undefined) {
      // Clean up singleton instances
      const singletons = this.lifecycles.get(GLOBAL_CONTEXT_ID)
      if (singletons !== undefined) {
        await Promise.all(Array.from(singletons.values()).map(async (lifecycle) => await lifecycle.destroy()))
        this.lifecycles.delete(GLOBAL_CONTEXT_ID)
        this.instances.delete(GLOBAL_CONTEXT_ID)
      }
    } else {
      // Clean up event-scoped instances
      const eventLifecycles = this.lifecycles.get(event.eventId)
      if (eventLifecycles !== undefined) {
        await Promise.all(Array.from(eventLifecycles.values()).map(async (lifecycle) => await lifecycle.destroy()))
        this.lifecycles.delete(event.eventId)
        this.instances.delete(event.eventId)
      }
    }
  }

  /**
   * Checks if the provided options are registration options.
   *
   * @param opts - The options to check
   *
   * @returns True if the options are registration options, false otherwise
   */
  private isRegisterOpts<T>(opts: ComponentKey | RegistrationOptions<T>): opts is RegistrationOptions<T> {
    return typeof opts === 'object' && 'key' in opts
  }

  /**
   * Creates a new instance of the component.
   *
   * @template T - The type of component being created
   * @param targetKey - The original key requested by the user
   * @param registration - The registration data for the component
   * @param event - The event context (optional)
   * @param parameters - The options for the component (optional)
   * @param chain - The dependency chain (optional)
   *
   * @returns The created component instance
   */
  private async createInstance<T>(
    targetKey: ComponentKey,
    registration: Registration<T>,
    event?: E,
    parameters?: KeyParameters,
  ): Promise<T> {
    let instance: T

    if (registration.builder !== undefined) {
      // Get the target scope from the registration
      const targetRegistration = this.registrations.get(targetKey)
      if (targetRegistration === undefined) {
        throw new Error(`Target service not found: '${String(targetKey)}'`)
      }

      // Create builder instance with resolved dependencies
      const Ctor = registration.builder
      const builder = new Ctor()

      // Handle key injection
      const keyField = _getKeyFieldName(Ctor)
      if (keyField !== undefined) {
        _set(builder, keyField, targetKey)
      }

      // Handle options injection
      const optsField = _getParametersFieldName(Ctor)
      if (optsField !== undefined) {
        _set(builder, optsField, parameters)
      }

      // Handle registry injection
      const registryField = _getRegistryFieldName(Ctor)
      if (registryField !== undefined) {
        _set(builder, registryField, this)
      }

      // Handle event injection
      const eventField = _getEventFieldName(Ctor)
      if (eventField !== undefined) {
        if (event === undefined) {
          throw new Error('Event context is required for @event injection')
        }
        _set(builder, eventField, event)
      }

      // Handle locate field injections
      const locateFields: _LocateFieldMetadata[] = _getLocateFieldMetadata(Ctor)
      for (const meta of locateFields) {
        const dependencyKey = this.aliases.get(meta.key) ?? meta.key
        const dependencyReg = this.registrations.get(dependencyKey)
        if (dependencyReg === undefined) {
          throw new Error(`No registration found for dependency: '${String(dependencyKey)}'`)
        }

        // Validate dependency scope
        this.validateScopeDependency(targetRegistration.scope, dependencyReg.scope, String(dependencyKey))

        const token = _get(builder, meta.field)
        const dependency = await this.locate({
          key: meta.key,
          event,
          parameters: meta.parameters,
          optional: token === OPTIONAL_TOKEN,
        })
        _set(builder, meta.field, dependency)
      }

      instance = await builder.build()
    } else if (registration.factory !== undefined) {
      // Handle function-based factory
      instance = await registration.factory(this as any, event, parameters)
    } else {
      throw new Error('Registration must have either a builder or factory')
    }

    // Handle late binding if specified
    if (registration.binding !== undefined) {
      await registration.binding(instance, this as any, event, parameters)
    }

    return instance
  }

  /**
   * Checks if the provided provider is a builder constructor.
   *
   * @param provider - The provider to check
   *
   * @returns True if the provider is a builder constructor, false otherwise
   */
  private isBuilderCtor(provider: any): provider is new (...args: any[]) => ComponentBuilder<any> {
    // A plain `function` factory also has a prototype, so also require a build() method
    return typeof provider === 'function' && typeof provider.prototype?.build === 'function'
  }

  /**
   * Gets or creates an instance of the component.
   *
   * @template T - The type of component being created
   * @param targetKey - The original key requested by the user
   * @param resolvedKey - The resolved key after path parameter resolution
   * @param registration - The registration data for the component
   * @param eventId - The event ID or global context
   * @param event - The event context (optional)
   * @param parameters - The key parameters for the component (optional)
   *
   * @returns The created or retrieved component instance
   */
  private async getOrCreateInstance<T>(
    targetKey: ComponentKey,
    resolvedKey: ComponentKey,
    registration: Registration<T>,
    eventId: string | symbol,
    event?: E,
    parameters?: KeyParameters,
  ): Promise<T> {
    let eventMap = this.instances.get(eventId)
    if (eventMap === undefined) {
      eventMap = new Map()
      this.instances.set(eventId, eventMap)
    }

    let lifecycleMap = this.lifecycles.get(eventId)
    if (lifecycleMap === undefined) {
      lifecycleMap = new Map()
      this.lifecycles.set(eventId, lifecycleMap)
    }

    const existing = eventMap.get(resolvedKey)
    if (existing !== undefined) {
      return existing
    }

    // Share an in-flight creation with concurrent callers for the same key and event
    let pendingMap = this.pending.get(eventId)
    if (pendingMap === undefined) {
      pendingMap = new Map()
      this.pending.set(eventId, pendingMap)
    }
    const inFlight = pendingMap.get(resolvedKey)
    if (inFlight !== undefined) {
      return await inFlight
    }

    const creation = (async (): Promise<T> => {
      const instance = await this.createInstance(
        targetKey,
        registration,
        eventId === GLOBAL_CONTEXT_ID ? undefined : event,
        parameters,
      )

      // Create and initialize lifecycle manager if specified. Cache the instance only after
      // init() succeeds, so a failed init is retried on the next locate().
      if (registration.lifecycle !== undefined) {
        const Ctor = registration.lifecycle
        const lifecycle = new Ctor(instance)
        await lifecycle.init()
        lifecycleMap.set(resolvedKey, lifecycle)
      }
      eventMap.set(resolvedKey, instance)
      return instance
    })()

    pendingMap.set(resolvedKey, creation)
    try {
      return await creation
    } finally {
      pendingMap.delete(resolvedKey)
      if (pendingMap.size === 0) {
        this.pending.delete(eventId)
      }
    }
  }

  /**
   * Validates the scope dependency between two components.
   *
   * @param targetScope - The scope of the target component
   * @param dependencyScope - The scope of the dependency component
   * @param dependencyKey - The key of the dependency component
   *
   * @throws {Error} If the scope dependency is invalid
   */
  private validateScopeDependency(targetScope: Scope, dependencyScope: Scope, dependencyKey: string): void {
    if (targetScope === Scope.Application && dependencyScope === Scope.Event) {
      throw new Error(
        `Invalid dependency: '${dependencyKey}' (${dependencyScope}) cannot be injected into an Application-scoped component`,
      )
    }
  }

  private detectCircularDependencyWithMetadata(key: ComponentKey, chain: ComponentKey[] = []): void {
    if (chain.includes(key)) {
      throw new Error(`Circular dependency detected: ${[...chain, key].join(' -> ')}`)
    }

    const registration = this.registrations.get(key)
    const provider = registration?.builder
    if (provider === undefined || !this.isBuilderCtor(provider)) {
      return
    }

    const metadata = _getLocateFieldMetadata(provider)
    for (const dep of metadata) {
      this.detectCircularDependencyWithMetadata(dep.key, [...chain, key])
    }
  }
}

function _get(obj: unknown, key: string | symbol): unknown {
  return (obj as any)[key]
}

function _set(obj: unknown, key: string | symbol, val: unknown): void {
  ;(obj as any)[key] = val
}
