import { activeEventScope, createContextVariable, onEventScopeEnd } from '@catalyst-ts/async-context'
import { getLibraryLogger } from '@catalyst-ts/logger-api'
import {
  _getEventFieldName,
  _getKeyFieldName,
  _getLocateFieldMetadata,
  _getParametersFieldName,
  _getRegistryFieldName,
  type _LocateFieldMetadata,
} from './decorators.ts'
import {
  type BuilderConstructor,
  type ComponentBuilder,
  type ComponentConstructor,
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
  type RegistrationMetadata,
  type RegistrationOptions,
  type Registry,
  Scope,
} from './types.ts'

interface Registration<T, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>> {
  readonly scope: Scope
  readonly factory?: FactoryFn<T, E, R>
  readonly builder?: BuilderConstructor<T>
  readonly component?: ComponentConstructor<T>
  readonly lifecycle?: new (instance: T) => LifecycleManager<T>
  readonly binding?: LateBindingFn<T, E, R>
  readonly metadata?: RegistrationMetadata
}

const GLOBAL_CONTEXT_ID = Symbol('@catalyst-ts/registry.registry.GLOBAL_CONTEXT_ID')

const logger = getLibraryLogger('@catalyst-ts/registry')

/**
 * The default time that a creation of an Application- or Event-scoped component can take.
 */
export const DEFAULT_CREATION_TIMEOUT_MS = 20_000

/**
 * Options for {@link createRegistry}.
 */
export interface RegistryOptions {
  /**
   * The time in milliseconds that a creation of an Application- or Event-scoped component (the factory or builder,
   * and `init()`) can take. When it takes longer, for example because a connection never answers, the callers get
   * an error and the next `locate()` tries again. An instance that is created after the timeout is not used: its
   * lifecycle is destroyed. Use 0 to turn the watchdog off. The default is {@link DEFAULT_CREATION_TIMEOUT_MS}.
   */
  readonly creationTimeoutMs?: number
}

/**
 * The error that callers get when the creation of a component takes longer than the creation timeout.
 */
export class CreationTimeoutError extends Error {
  override readonly name = 'CreationTimeoutError'
  readonly key: ComponentKey
  readonly timeoutMs: number

  constructor(key: ComponentKey, timeoutMs: number) {
    super(`Creation of component '${String(key)}' did not finish in ${timeoutMs} ms`)
    this.key = key
    this.timeoutMs = timeoutMs
  }
}

/**
 * Returns a new {@link Registry}.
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
export function createRegistry<E extends EventContext = EventContext>(options: RegistryOptions = {}): Registry<E> {
  return new ComponentRegistry<E>(options)
}

class ComponentRegistry<E extends EventContext = EventContext> implements Registry<E> {
  private readonly registrations: Map<ComponentKey, Registration<unknown>> = new Map()
  private readonly instances: Map<string | symbol, Map<ComponentKey, unknown>> = new Map()
  private readonly lifecycles: Map<string | symbol, Map<ComponentKey, LifecycleManager<unknown>>> = new Map()
  private readonly aliases: Map<ComponentKey, ComponentKey> = new Map()
  /**
   * The keys being resolved in the current async call chain. It is kept per call chain, so concurrent
   * locate() calls for unrelated components do not see each other's keys as circular dependencies. Without an
   * async context in the runtime, a cycle is not detected here: the creation timeout stops it.
   */
  private readonly resolutionChain = createContextVariable<readonly ComponentKey[]>()
  /** The ids of the event scopes that destroy their Event-scoped instances when they end. */
  private readonly scopedEvents: Set<string> = new Set()
  /**
   * True while an Application-scoped component is created. Then locate() does not use the event scope, so a
   * singleton does not keep an Event-scoped instance of the event that happened to create it.
   */
  private readonly creatingApplication = createContextVariable<boolean>()
  /** Instances being created, so concurrent locate() calls for the same key share one creation. */
  private readonly pending: Map<string | symbol, Map<ComponentKey, Promise<unknown>>> = new Map()
  /** The registration key of each cached instance, by event id and resolved key. */
  private readonly owners: Map<string | symbol, Map<ComponentKey, ComponentKey>> = new Map()
  private readonly creationTimeoutMs: number

  constructor(options: RegistryOptions = {}) {
    const timeout = options.creationTimeoutMs ?? DEFAULT_CREATION_TIMEOUT_MS
    if (!Number.isFinite(timeout) || timeout < 0) {
      throw new Error(`Invalid creation timeout: '${timeout}'`)
    }
    this.creationTimeoutMs = timeout
  }

  add<T>(keyOrOptions: ComponentKey | RegistrationOptions<T>, scope?: Scope, provider?: Provider<T>): void {
    if (!this.isRegisterOpts(keyOrOptions)) {
      if (scope === undefined || provider === undefined) {
        throw new Error('Scope and provider must be provided when registering a key')
      }

      this.add(
        this.isBuilderCtor(provider)
          ? { key: keyOrOptions, scope, builder: provider }
          : { key: keyOrOptions, scope, factory: provider },
      )
      return
    }

    if (!isValidComponentKey(keyOrOptions.key)) {
      throw new Error(`Invalid key: '${String(keyOrOptions.key)}'`)
    }

    const key = keyOrOptions.key
    if (this.aliases.has(key)) {
      throw new Error(`Key already in use: '${String(key)}'`)
    }
    const previous = this.registrations.get(key)
    if (previous !== undefined) {
      if (keyOrOptions.override !== true) {
        throw new Error(`Key already in use: '${String(key)}'`)
      }
      if (this.hasInstances(key)) {
        throw new Error(`Key '${String(key)}' has instances: call destroy() before you override it`)
      }
    }

    const providers = [keyOrOptions.factory, keyOrOptions.builder, keyOrOptions.component].filter(
      (provider) => provider !== undefined,
    )
    if (providers.length !== 1) {
      throw new Error(`Registration '${String(key)}' needs exactly one of a factory, a builder or a component`)
    }

    const registration: Registration<T> = {
      scope: keyOrOptions.scope,
      factory: keyOrOptions.factory,
      builder: keyOrOptions.builder,
      component: keyOrOptions.component,
      lifecycle: keyOrOptions.lifecycle,
      binding: keyOrOptions.binding,
      metadata: keyOrOptions.metadata === undefined ? undefined : Object.freeze({ ...keyOrOptions.metadata }),
    }
    // Registrations of all types share one map: locate() casts back to the type of its key
    this.registrations.set(key, registration as Registration<unknown>)
    try {
      this.detectCircularDependencyWithMetadata(key)
    } catch (error) {
      if (previous === undefined) {
        this.registrations.delete(key)
      } else {
        this.registrations.set(key, previous)
      }
      throw error
    }
    logger.debug(previous === undefined ? 'Component added' : 'Component overridden', {
      key: String(key),
      scope: registration.scope,
    })
  }

  list(prefix?: string): ComponentKey[] {
    const keys = [...this.registrations.keys()]
    if (prefix === undefined) {
      return keys
    }
    return keys.filter((key) => typeof key === 'string' && key.startsWith(prefix))
  }

  getMetadata(key: ComponentKey): RegistrationMetadata | undefined {
    return this.registrations.get(this.resolveAlias(key))?.metadata
  }

  /**
   * Returns true when an instance of the registration of the key is cached, in any event.
   */
  private hasInstances(key: ComponentKey): boolean {
    for (const owners of this.owners.values()) {
      for (const owner of owners.values()) {
        if (owner === key) {
          return true
        }
      }
    }
    return false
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
    let next = this.aliases.get(resolved)
    while (next !== undefined) {
      resolved = next
      next = this.aliases.get(resolved)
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

    // Without an event, use the scope of the current event (see @catalyst-ts/async-context)
    let implicitEvent = false
    if (eventArg === undefined && this.creatingApplication.get() !== true) {
      const scope = activeEventScope()
      if (scope !== undefined) {
        eventArg = scope as unknown as E
        implicitEvent = true
      }
    }

    const targetKey = this.resolveAlias(keyOrAlias)

    // Get registration. The caller's type parameter names the type of the registered component.
    const registration = this.registrations.get(targetKey) as Registration<T> | undefined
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
    const chain = this.resolutionChain.get() ?? []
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
          if (implicitEvent) {
            this.destroyAtScopeEnd(eventArg)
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

  /**
   * Destroys the Event-scoped instances of the current event scope when it ends, once for each event.
   */
  private destroyAtScopeEnd(event: E): void {
    const eventId = event.eventId
    if (this.scopedEvents.has(eventId)) {
      return
    }
    const added = onEventScopeEnd(async () => {
      this.scopedEvents.delete(eventId)
      try {
        await this.destroy(event)
      } catch (error: unknown) {
        logger.error('Failed to destroy the Event-scoped instances', { eventId, error })
      }
    })
    if (added) {
      this.scopedEvents.add(eventId)
    }
  }

  async destroy(event?: E): Promise<void> {
    if (event === undefined) {
      // Clean up singleton instances
      const singletons = this.lifecycles.get(GLOBAL_CONTEXT_ID)
      this.instances.delete(GLOBAL_CONTEXT_ID)
      this.owners.delete(GLOBAL_CONTEXT_ID)
      this.lifecycles.delete(GLOBAL_CONTEXT_ID)
      logger.debug('Destroying the Application-scoped instances', { lifecycles: singletons?.size ?? 0 })
      if (singletons !== undefined) {
        await Promise.all(Array.from(singletons.values()).map(async (lifecycle) => await lifecycle.destroy()))
      }
    } else {
      // Clean up event-scoped instances
      const eventLifecycles = this.lifecycles.get(event.eventId)
      this.instances.delete(event.eventId)
      this.owners.delete(event.eventId)
      this.lifecycles.delete(event.eventId)
      logger.debug('Destroying the Event-scoped instances', {
        eventId: event.eventId,
        lifecycles: eventLifecycles?.size ?? 0,
      })
      if (eventLifecycles !== undefined) {
        await Promise.all(Array.from(eventLifecycles.values()).map(async (lifecycle) => await lifecycle.destroy()))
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

    const Ctor: (new () => unknown) | undefined = registration.builder ?? registration.component
    if (Ctor !== undefined) {
      // Get the target scope from the registration
      const targetRegistration = this.registrations.get(targetKey)
      if (targetRegistration === undefined) {
        throw new Error(`Target service not found: '${String(targetKey)}'`)
      }

      // Create the builder or component instance with resolved dependencies
      const builder: unknown = new Ctor()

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
        const dependencyKey = this.resolveAlias(meta.key)
        const dependencyReg = this.registrations.get(dependencyKey)
        const token = _get(builder, meta.field)
        const optional = meta.optional === true || token === OPTIONAL_TOKEN
        if (dependencyReg === undefined) {
          if (optional) {
            _set(builder, meta.field, undefined)
            continue
          }
          throw new Error(`No registration found for dependency: '${String(dependencyKey)}'`)
        }

        // Validate dependency scope
        this.validateScopeDependency(targetRegistration.scope, dependencyReg.scope, String(dependencyKey))

        const dependency = await this.locate({
          key: meta.key,
          event,
          parameters: meta.parameters,
          optional,
        })
        _set(builder, meta.field, dependency)
      }

      instance = registration.builder !== undefined ? await (builder as ComponentBuilder<T>).build() : (builder as T)
    } else if (registration.factory !== undefined) {
      // Handle function-based factory
      instance = await registration.factory(this.asRegistry(), event, parameters)
    } else {
      throw new Error('Registration must have a factory, a builder or a component')
    }

    // Handle late binding if specified
    if (registration.binding !== undefined) {
      await registration.binding(instance, this.asRegistry(), event, parameters)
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
  /**
   * This registry as the `Registry` that factories and bindings get. Registrations do not keep the event type, so
   * they see the registry with the base `EventContext`.
   */
  private asRegistry(): Registry {
    return this as unknown as Registry
  }

  private isBuilderCtor<T>(provider: Provider<T>): provider is BuilderConstructor<T> {
    // A plain `function` factory also has a prototype, so also require a build() method
    return (
      typeof provider === 'function' &&
      typeof (provider.prototype as { build?: unknown } | undefined)?.build === 'function'
    )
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
      // The cache holds the instance of this key, which has type T
      return existing as T
    }

    // Share an in-flight creation with concurrent callers for the same key and event
    let pendingMap = this.pending.get(eventId)
    if (pendingMap === undefined) {
      pendingMap = new Map()
      this.pending.set(eventId, pendingMap)
    }
    const inFlight = pendingMap.get(resolvedKey)
    if (inFlight !== undefined) {
      return (await inFlight) as T
    }

    let abandoned = false
    const create = async (): Promise<T> => {
      logger.debug('Creating a component', { key: String(resolvedKey), scope: registration.scope })
      const instance = await this.createInstance(
        targetKey,
        registration,
        eventId === GLOBAL_CONTEXT_ID ? undefined : event,
        parameters,
      )

      // Create and initialize lifecycle manager if specified. Cache the instance only after
      // init() succeeds, so a failed init is retried on the next locate().
      let lifecycle: LifecycleManager<T> | undefined
      if (registration.lifecycle !== undefined) {
        const Ctor = registration.lifecycle
        lifecycle = new Ctor(instance)
        await lifecycle.init()
      }
      if (abandoned) {
        // The watchdog gave up on this creation, and a later locate() may have created another instance
        logger.warn('A component was created after the creation timeout, and is not used', {
          key: String(resolvedKey),
        })
        await lifecycle?.destroy()
        return instance
      }
      if (lifecycle !== undefined) {
        lifecycleMap.set(resolvedKey, lifecycle)
      }
      eventMap.set(resolvedKey, instance)
      this.ownersOf(eventId).set(resolvedKey, targetKey)
      return instance
    }
    const creation = eventId === GLOBAL_CONTEXT_ID ? this.creatingApplication.run(true, create) : create()

    const removePending = (): void => {
      if (pendingMap.get(resolvedKey) === guarded) {
        pendingMap.delete(resolvedKey)
        if (pendingMap.size === 0 && this.pending.get(eventId) === pendingMap) {
          this.pending.delete(eventId)
        }
      }
    }
    const guarded = this.withWatchdog(creation, resolvedKey, () => {
      abandoned = true
      removePending()
    })
    pendingMap.set(resolvedKey, guarded)
    try {
      return await guarded
    } finally {
      removePending()
    }
  }

  private ownersOf(eventId: string | symbol): Map<ComponentKey, ComponentKey> {
    let owners = this.owners.get(eventId)
    if (owners === undefined) {
      owners = new Map()
      this.owners.set(eventId, owners)
    }
    return owners
  }

  /**
   * Rejects with a {@link CreationTimeoutError} when the creation takes longer than the creation timeout.
   */
  private withWatchdog<T>(creation: Promise<T>, key: ComponentKey, onTimeout: () => void): Promise<T> {
    if (this.creationTimeoutMs === 0) {
      return creation
    }
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        onTimeout()
        // The caller gets the CreationTimeoutError and logs it
        logger.debug('A component creation timed out', { key: String(key), timeoutMs: this.creationTimeoutMs })
        reject(new CreationTimeoutError(key, this.creationTimeoutMs))
      }, this.creationTimeoutMs)
      // Do not keep the process alive only for the watchdog
      ;(timer as { unref?: () => void }).unref?.()
      creation.then(
        (value) => {
          clearTimeout(timer)
          resolve(value)
        },
        (error: unknown) => {
          clearTimeout(timer)
          reject(error)
        },
      )
    })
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
    const provider = registration?.builder ?? registration?.component
    if (provider === undefined) {
      return
    }

    const metadata = _getLocateFieldMetadata(provider)
    for (const dep of metadata) {
      this.detectCircularDependencyWithMetadata(dep.key, [...chain, key])
    }
  }
}

function _get(obj: unknown, key: string | symbol): unknown {
  return (obj as Record<string | symbol, unknown>)[key]
}

function _set(obj: unknown, key: string | symbol, val: unknown): void {
  ;(obj as Record<string | symbol, unknown>)[key] = val
}
