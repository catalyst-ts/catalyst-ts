/**
 * Represents a unique identifier that can be either a string or a symbol.
 * Used throughout the registry system to identify and reference registered components.
 */
export type ComponentKey = string | symbol

declare const componentType: unique symbol

/**
 * A component key that carries the type of the component, made with {@link defineKey}. At run time it is the string
 * key. With it, `locate(key)` returns the component type without a type argument, and `add(key, scope, provider)`
 * checks that the provider makes that type.
 *
 * @template T - The type of the component
 */
export type TypedKey<T> = string & { readonly [componentType]: T }

// A key without a component type. The plain forms of `add` and `locate` take it, so a call with a TypedKey that does
// not match the type is an error, and does not fall back to the plain form.
type UntypedKey = symbol | (string & { readonly [componentType]?: never })

/**
 * Makes a {@link TypedKey}: a key that carries the type of the component. Define the key once, next to the type, and
 * use it to add and to locate the component.
 *
 * @example
 * ```ts
 * const ORDERS = defineKey<OrderRepository>('repository/orders')
 *
 * registry.add(ORDERS, Scope.Application, async () => new DynamoOrderRepository())
 * const orders = await registry.locate(ORDERS) // OrderRepository
 * ```
 *
 * @param name - The key. It must be a valid component key (see {@link isValidComponentKey}).
 * @returns The typed key
 * @throws TypeError when the name is not a valid component key
 */
export function defineKey<T>(name: string): TypedKey<T> {
  if (!isValidComponentKey(name)) {
    throw new TypeError(`Invalid key: '${name}'`)
  }
  return name as TypedKey<T>
}

/**
 * Validates whether a given key meets the registry's naming requirements.
 *
 * @param key - The key to validate
 * @returns boolean - True if the key is either a symbol or matches the allowed string pattern
 * @description Valid string keys must:
 *  - Start with a letter
 *  - Can contain letters, numbers, underscores, hyphens, colons, forward slashes, dots, and curly braces
 */
export function isValidComponentKey(key: string | symbol): boolean {
  if (typeof key === 'symbol') return true
  return /^[a-zA-Z][a-zA-Z0-9_\-:/.{}]*$/.test(key)
}

/**
 * Defines the lifecycle scope of registered components.
 */
export type Scope = 'Application' | 'Event' | 'Prototype'

/**
 * Defines the lifecycle scope of registered components.
 */
export const Scope = {
  /**
   * Single instance shared across all requests
   */
  Application: 'Application',

  /**
   * Instance scoped to a specific event context
   */
  Event: 'Event',

  /**
   * New instance created for each request
   */
  Prototype: 'Prototype',
} as const satisfies Record<string, Scope>

/**
 * Base interface for all events in the system.
 * Events provide context for scoped instances and can carry additional metadata.
 *
 * @interface
 * @property {string} eventId - Unique identifier for the event
 * @property {any} [key: string] - Additional properties of the event. Extend the interface to type them
 */
export interface EventContext {
  readonly eventId: string
  // biome-ignore lint/suspicious/noExplicitAny: with any, an app interface without an index signature (such as { eventId: string; user: User }) still extends EventContext
  readonly [key: string]: any
}

/**
 * Factory function type for creating instances within the registry.
 *
 * @template T - The type of instance to create
 * @template E - The event type, extends Event
 * @template R - The registry type
 * @param registry - The registry instance for dependency resolution
 * @param event - Optional event context for scoped instances
 * @returns Promise<T> - The created instance
 */
export type FactoryFn<T = unknown, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>> = (
  registry: R,
  event?: E,
  parameters?: KeyParameters,
) => Promise<T>

/**
 * Interface for implementing the Builder pattern.
 * Builders provide a structured way to create complex objects step by step.
 *
 * @interface
 * @template T - The type of object being built
 */
export interface ComponentBuilder<T = unknown> {
  build: () => Promise<T>
}

/**
 * Constructor type for builders.
 *
 * @template T - The type of object the builder creates
 */
export type BuilderConstructor<T = unknown> = new () => ComponentBuilder<T>

/**
 * Constructor type for a component class. The registry creates the component with `new`, injects its fields
 * (`@locate`, `@registry` and the others, or {@link defineInjections}), and returns the component itself.
 *
 * @template T - The type of the component
 */
export type ComponentConstructor<T = unknown> = new () => T

/**
 * Metadata of a registration, for discovery without creating the component, for example the stereotype or the
 * route of a controller.
 */
export type RegistrationMetadata = Readonly<Record<string, unknown>>

/**
 * Union type representing ways to provide instance creation logic.
 * Can be either a factory function or a builder constructor.
 *
 * @template T - The type of instance to create
 * @template E - The event type
 * @template R - The registry type
 */
export type Provider<T = unknown, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>> =
  FactoryFn<T, E, R> | BuilderConstructor<T>

/**
 * Interface for managing instance lifecycles.
 * Handles initialization and cleanup of instances.
 *
 * @interface
 * @template T - The type of instance being managed
 * @property {T} instance - The instance being managed
 */
export interface LifecycleManager<T = unknown> {
  readonly instance: T
  init: () => Promise<void>
  destroy: () => Promise<void>
}

/**
 * Constructor type for lifecycle managers.
 *
 * @template T - The type of instance being managed
 */
export type LifecycleManagerCtor<T = unknown> = new (instance: T) => LifecycleManager<T>

/**
 * Function type for late binding of dependencies.
 * Allows for circular dependencies by deferring dependency injection.
 *
 * @template T - The type of instance being bound
 * @template E - The event type
 * @template R - The registry type
 */
export type LateBindingFn<T = unknown, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>> = (
  instance: T,
  registry: R,
  event?: E,
  parameters?: KeyParameters,
) => Promise<void>

/**
 * Configuration options for component registration.
 *
 * @template T - The type of instance to register
 * @template E - The event type
 * @template R - The registry type
 * @property {ComponentKey} key - Unique identifier for the component
 * @property {Scope} scope - Lifecycle scope for instances
 * @property {FactoryFn<T>} [factory] - Optional factory function
 * @property {LateBindingFn<T>} [binding] - Optional late binding function
 * @property {BuilderCtor<T>} [builder] - Optional builder constructor
 * @property {LifecycleManagerCtor<T>} [lifecycle] - Optional lifecycle manager
 * @property {ComponentConstructor<T>} [component] - Optional component class
 * @property {RegistrationMetadata} [metadata] - Optional metadata for discovery
 * @property {boolean} [override] - Replace an existing registration of the key
 */
export interface RegistrationOptions<
  T = unknown,
  E extends EventContext = EventContext,
  R extends Registry<E> = Registry<E>,
> {
  readonly key: ComponentKey
  readonly scope: Scope
  readonly factory?: FactoryFn<T, E, R>
  readonly binding?: LateBindingFn<T, E, R>
  readonly builder?: BuilderConstructor<T>
  readonly component?: ComponentConstructor<T>
  readonly lifecycle?: LifecycleManagerCtor<T>
  readonly metadata?: RegistrationMetadata
  /**
   * Replace an existing registration of the key, for example with a mock in a test. Without it, a key that is in
   * use is an error. The key must not have instances: call `destroy()` first.
   */
  readonly override?: boolean
}

/**
 * Key parameters that can be passed when locating a component. These parameters
 * must satisfy all path parameters, and make up the identity of a component instance.
 *
 * Other configuration options should be retrieved in the build method.
 *
 * @example
 * // Example usage:
 * const parameters: KeyParameters = { userId: "123", role: "admin", isActive: true, count: 42 };
 */
export interface KeyParameters {
  readonly [param: string]: string | number | boolean | null
}

/**
 * Options for locating a component in the registry.
 *
 * @template E - The event type
 * @property {ComponentKey} key - The component key to locate
 * @property {KeyParameters} [parameters] - Optional component configuration
 * @property {E} [event] - Optional event context
 * @property {boolean} [optional] - No error if the registration is not found
 */
export interface LocateOptions<E extends EventContext = EventContext> {
  readonly key: ComponentKey
  readonly parameters?: KeyParameters
  readonly event?: E
  readonly optional?: boolean
}

/**
 * {@link LocateOptions} with a {@link TypedKey}.
 *
 * @template E - The event type
 * @template T - The type of the component
 */
export interface TypedLocateOptions<E extends EventContext = EventContext, T = unknown>
  extends Omit<LocateOptions<E>, 'key'> {
  readonly key: TypedKey<T>
}

/**
 * Core interface for the dependency injection registry.
 * Manages registration, location, and lifecycle of instances.
 *
 * @interface
 * @template E - The event type, defaults to Event
 * @description
 * The registry provides:
 * - Instance registration with different scopes
 * - Dependency resolution and injection
 * - Instance lifecycle management
 * - Event-scoped instance handling
 */
export interface Registry<E extends EventContext = EventContext> {
  /**
   * Registers an item with the registry.
   * @template T - The type of instance to register
   * @param key - Unique identifier for the registration
   * @param scope - Lifecycle scope for instances
   * @param provider - Provider for creating instances
   */
  add: (<T>(key: TypedKey<T>, scope: Scope, provider: Provider<NoInfer<T>>) => void) &
    (<T = unknown>(key: UntypedKey, scope: Scope, provider: Provider<T>) => void) &
    (<T>(options: RegistrationOptions<NoInfer<T>> & { readonly key: TypedKey<T> }) => void) &
    (<T = unknown>(options: RegistrationOptions<T> & { readonly key: UntypedKey }) => void)
  /**
   * Creates an alias for an existing registration.
   * @param alias - The new key to use as an alias
   * @param target - The existing key to create an alias for
   */
  alias: (alias: ComponentKey, target: ComponentKey) => void
  /**
   * Returns true when the key, or the alias, has a registration.
   * @param key - The key or alias to look up
   */
  has: (key: ComponentKey) => boolean
  /**
   * Returns the scope of the registration of the key, or the alias, or undefined when there is none.
   * @param key - The key or alias to look up
   */
  scopeOf: (key: ComponentKey) => Scope | undefined
  /**
   * Returns the keys of the registrations, in the order they were added. Aliases are not included.
   * @param prefix - Only return string keys that start with this prefix
   */
  list: (prefix?: string) => ComponentKey[]
  /**
   * Returns the metadata of the registration of the key, or the alias, or undefined when there is none.
   * @param key - The key or alias to look up
   */
  getMetadata: (key: ComponentKey) => RegistrationMetadata | undefined
  /**
   * Locates and returns an instance from the registry.
   *
   * Without an event, it uses the scope of the current event (`activeEventScope()` of `@catalyst-ts/async-context`),
   * which has `eventId`, `trigger` and `correlationId`. The Event-scoped instances of that event are destroyed when
   * the event ends. When the event type of the registry has more fields, give the event. While an Application-scoped
   * component is created, the event scope is not used, so a singleton cannot keep an instance of one event.
   *
   * With a {@link TypedKey}, the result has the type of the key. With a plain key, give the type as the type argument.
   *
   * @template T - The type of instance to locate
   * @param key - The key to locate
   * @param event - The event. The default is the scope of the current event.
   */
  // The typed forms are first, so a call with a TypedKey takes them. The (key, event) form is last, so TypeScript
  // infers the event type from it, for example in `createRegistryResolver`
  locate: (<T>(key: TypedKey<T>, event?: E) => Promise<T>) &
    (<T>(options: TypedLocateOptions<E, T> & { readonly optional: true }) => Promise<T | undefined>) &
    (<T>(options: TypedLocateOptions<E, T>) => Promise<T>) &
    (<T = unknown>(options: LocateOptions<E> & { readonly key: UntypedKey }) => Promise<T>) &
    (<T = unknown>(key: UntypedKey, event?: E) => Promise<T>)
  /**
   * Destroys instances managed by the registry.
   * @param event - Optional event to scope the destruction
   */
  destroy: (event?: E) => Promise<void>
}

/**
 * Interface for providing registries by name.
 *
 * @interface
 */
export interface RegistryProvider {
  /**
   * Creates or returns the registry by name.
   *
   * @param name
   * @returns
   */
  getRegistry: <E extends EventContext = EventContext>() => Registry<E>
}

/**
 * This is a placeholder for required variables which have not be bound yet.
 */
export const REQUIRED_TOKEN = Symbol.for('@catalyst-ts/registry.types.REQUIRED_TOKEN')

/**
 * Indicates that the variable which is to be bound is required.
 *
 * @returns REQUIRED_SYMBOL which will be replaced with the response from the @locate decorator
 */
export const $required = <T = unknown>(): T => {
  return REQUIRED_TOKEN as unknown as T
}

/**
 * This is a placeholder for optional variables which have not be bound yet.
 */
export const OPTIONAL_TOKEN = Symbol.for('@catalyst-ts/registry.types.OPTIONAL_TOKEN')

/**
 * Indicates that the variable which is to be bound is optional.
 *
 * @returns OPTIONAL_SYMBOL which will be replaced with the response from the @locate decorator
 */
export const $optional = <T = unknown>(): T | undefined => {
  return OPTIONAL_TOKEN as unknown as T
}
