import './symbol_metadata.ts'
import { type ComponentKey, type EventContext, isValidComponentKey, type Registry, Scope } from '@catalyst-ts/registry'
import {
  type ComponentDetails,
  type ComponentName,
  isValidComponentName,
  isValidComponentNamespace,
  isValidMappingPattern,
  isValidStereotypeKind,
  type MappingDetails,
  type MappingPattern,
  Stereotype,
  type StereotypeKind,
} from './types.ts'

const COMPONENT_DETAILS = Symbol('@catalyst-ts/stereotypes.decorators.COMPONENT_DETAILS')
const MAPPING_DETAILS = Symbol('@catalyst-ts/stereotypes.decorators.MAPPING_DETAILS')

/**
 * The default namespace to use if one is not provided.
 */
export const DEFAULT_NAMESPACE = undefined

/**
 * Options for configuring a component.
 *
 * @interface ComponentOptions
 * @property {StereotypeKind} [stereotype] - The kind of stereotype to apply. Defaults to Stereotype.Component.
 * @property {ComponentName} [name] - Optional name for the component. If not provided, uses the class name.
 * @property {string} [namespace] - Optional namespace to prevent name collisions between components.
 *                                 Components with the same name but different namespaces are considered distinct.
 */
export interface ComponentOptions {
  readonly stereotype?: StereotypeKind
  readonly name?: ComponentName
  readonly namespace?: string
  readonly metadata?: Record<string | number | symbol, unknown>
  /**
   * The registry key. The default is `<namespace>/<name>`, or the name when there is no namespace.
   */
  readonly key?: ComponentKey
  /**
   * The registry scope. The default is Application.
   */
  readonly scope?: Scope
  /**
   * The catalog to add the component to. The default is `defaultComponentCatalog`.
   */
  readonly catalog?: ComponentCatalog
}

type Metadata = Record<string | number | symbol, unknown>

/**
 * Returns the decorator metadata object of the class itself. A class without decorators gets a new one, which
 * inherits the metadata of its parent class, like the metadata object of a decorated class does.
 */
/**
 * A class, also an abstract class, with any constructor parameters.
 */
export type ClassType<T = unknown> = abstract new (...args: never[]) => T

/**
 * A stereotype class decorator, such as `@Component()` or `@Controller()`.
 */
export type StereotypeDecorator = <C extends ClassType>(target: C, context: ClassDecoratorContext<C>) => C

/**
 * The `@mapping()` method decorator.
 */
export type MappingDecorator = <This>(
  target: (this: This, ...args: never[]) => unknown,
  context: ClassMethodDecoratorContext<This>,
) => void

// The decorators check the kind of the target at run time, for code without type checks
type DecoratorContext = ClassDecoratorContext | ClassMethodDecoratorContext | ClassFieldDecoratorContext

/**
 * Returns the decorator metadata object of a class (its own or inherited), or undefined.
 */
function metadataOf(target: unknown): Metadata | undefined {
  if ((typeof target !== 'function' && typeof target !== 'object') || target === null) {
    return undefined
  }
  const metadata: unknown = (target as { [Symbol.metadata]?: unknown })[Symbol.metadata]
  return typeof metadata === 'object' && metadata !== null ? (metadata as Metadata) : undefined
}

function ownMetadata(target: object): Metadata {
  const existing = Object.hasOwn(target, Symbol.metadata) ? metadataOf(target) : undefined
  if (existing !== undefined) {
    return existing
  }
  const parent = metadataOf(Object.getPrototypeOf(target)) ?? null
  const metadata = Object.create(parent)
  Object.defineProperty(target, Symbol.metadata, { value: metadata, configurable: true, writable: true })
  return metadata
}

function addComponent(target: ClassType, metadata: Metadata, options: ComponentOptions): void {
  // Validate name and namespace combination
  if (typeof options.name === 'symbol' && options.namespace !== undefined) {
    throw new Error('Cannot specify a namespace when using a symbol as a component name')
  }

  // Validate stereotype if custom kind provided
  if (options.stereotype !== undefined && !isValidStereotypeKind(options.stereotype)) {
    throw new Error(`Invalid stereotype kind: '${String(options.stereotype)}'`)
  }

  // Validate name if provided
  if (options.name !== undefined && !isValidComponentName(options.name)) {
    throw new Error(`Invalid component name: '${String(options.name)}'`)
  }

  // Validate namespace if provided
  if (options.namespace !== undefined && !isValidComponentNamespace(options.namespace)) {
    throw new Error(`Invalid component namespace: '${String(options.namespace)}'`)
  }

  if (options.key !== undefined && !isValidComponentKey(options.key)) {
    throw new Error(`Invalid component key: '${String(options.key)}'`)
  }

  if (options.scope !== undefined && !Object.values(Scope).includes(options.scope)) {
    throw new Error(`Invalid component scope: '${String(options.scope)}'`)
  }

  const details: ComponentDetails = {
    stereotype: options.stereotype ?? Stereotype.Component,
    name: options.name ?? target.name,
    namespace: options.namespace ?? DEFAULT_NAMESPACE,
    metadata: options.metadata,
    key: options.key,
    scope: options.scope,
  }
  metadata[COMPONENT_DETAILS] = details
  ;(options.catalog ?? defaultComponentCatalog).add({
    ...details,
    constructor: target as new (...args: never[]) => unknown,
  })
}

/**
 * Marks a class as a component, without decorators. It is the function form of `@Component`, `@Service`,
 * `@Repository` and `@Controller`: give the stereotype in the options. Use it when your build tool does not
 * support TC39 decorators.
 *
 * @example
 * ```typescript
 * class UserController {
 *   getUser(id: string) {}
 * }
 * defineComponent(UserController, { stereotype: Stereotype.Controller, namespace: 'users' })
 * defineMapping(UserController, 'getUser', 'users/{id}')
 * ```
 *
 * @param target - The component class
 * @param options - The stereotype, name, namespace, metadata, registry key and scope
 */
export function defineComponent(target: ClassType, options: ComponentOptions = {}): void {
  addComponent(target, ownMetadata(target), options)
}

function addMapping(
  metadata: Metadata,
  method: string | symbol,
  pattern: MappingPattern,
  mappingMetadata?: Record<string | number | symbol, unknown>,
): void {
  if (!isValidMappingPattern(pattern)) {
    throw new Error(`Invalid mapping pattern: '${pattern}'`)
  }
  // A subclass gets its own map, so its mappings are not added to the parent class
  const inherited = (metadata[MAPPING_DETAILS] as Map<string | symbol, MappingDetails> | undefined) ?? new Map()
  const own = Object.hasOwn(metadata, MAPPING_DETAILS) ? inherited : new Map(inherited)
  own.set(method, { pattern, metadata: mappingMetadata })
  metadata[MAPPING_DETAILS] = own
}

/**
 * Maps a method to a pattern, without decorators. It is the function form of `@mapping`.
 *
 * @param target - The component class
 * @param method - The name of a public instance method of the class
 * @param pattern - The pattern to match against the request path or message
 * @param metadata - Optional metadata for the mapping
 */
export function defineMapping<T>(
  target: ClassType<T>,
  method: keyof T & (string | symbol),
  pattern: MappingPattern,
  metadata?: Record<string | number | symbol, unknown>,
): void {
  if (typeof (target.prototype as Record<PropertyKey, unknown> | undefined)?.[method] !== 'function') {
    throw new Error(`Mapping target '${String(method)}' is not a method of '${target.name}'`)
  }
  addMapping(ownMetadata(target), method, pattern, metadata)
}

/**
 * Interface for a component registration.
 *
 * @interface ComponentRegistration
 * @property {StereotypeKind} stereotype - The kind of stereotype applied to the component
 * @property {ComponentName} name - The name of the component
 * @property {string} [namespace] - Optional namespace to prevent name collisions between components.
 *                                 Components with the same name but different namespaces are considered distinct.
 * @property {Function} constructor - The constructor function for the component
 */
export interface ComponentRegistration<T = unknown> extends ComponentDetails {
  constructor: new (...args: never[]) => T
}

/**
 * Class decorator for marking a class as a Component.
 * Components are the most basic building blocks of the application.
 *
 * @param nameOrOptions - Either a string name for the component or configuration options
 * @example
 * ```typescript
 * // Using default Component stereotype
 * @Component()
 * class BasicComponent {}
 *
 * // Using a custom name
 * @Component('customName')
 * class NamedComponent {}
 *
 * // Using options object with namespace
 * @Component({
 *   kind: 'CustomFeature',
 *   name: 'myComponent',
 *   namespace: 'auth'
 * })
 * class CustomComponent {}
 * ```
 */
export function Component(
  name?: ComponentName,
  metadata?: Record<string | number | symbol, unknown>,
): StereotypeDecorator
export function Component(options?: ComponentOptions): StereotypeDecorator
export function Component(
  nameOrOptions?: ComponentName | ComponentOptions,
  maybeMetadata?: Record<string | number | symbol, unknown>,
): StereotypeDecorator {
  const decorate = (target: ClassType, context: DecoratorContext) => {
    if (context.kind !== 'class') {
      throw new Error('Stereotype decorator can only be used on classes')
    }

    const options: ComponentOptions =
      typeof nameOrOptions === 'object' && nameOrOptions !== null
        ? nameOrOptions
        : { name: nameOrOptions, metadata: maybeMetadata }
    addComponent(target, context.metadata, options)

    return target
  }
  // The run-time checks accept more than the type allows, so the implementation type is wider
  return decorate as unknown as StereotypeDecorator
}

/**
 * Class decorator for marking a class as a Service.
 * Services typically encapsulate business logic and operations.
 *
 * @param name - Optional name for the service component. If not provided, uses the class name.
 * @example
 * ```typescript
 * @Service()
 * class UserService {}
 *
 * @Service('authService')
 * class AuthenticationService {}
 * ```
 */
export function Service(options?: Omit<ComponentOptions, 'stereotype'>): StereotypeDecorator
export function Service(name?: ComponentName, metadata?: Record<string | number | symbol, unknown>): StereotypeDecorator
export function Service(
  nameOrOptions?: ComponentName | Omit<ComponentOptions, 'stereotype'>,
  maybeMetadata?: Record<string | number | symbol, unknown>,
): StereotypeDecorator {
  if (typeof nameOrOptions === 'object') {
    return Component({ stereotype: Stereotype.Service, ...nameOrOptions })
  }
  return Component({
    stereotype: Stereotype.Service,
    name: nameOrOptions,
    metadata: maybeMetadata,
  })
}

/**
 * Class decorator for marking a class as a Repository.
 * Repositories are used for data access and persistence operations.
 *
 * @param name - Optional name for the repository component. If not provided, uses the class name.
 * @example
 * ```typescript
 * @Repository()
 * class UserRepository {}
 *
 * @Repository('customRepo')
 * class CustomRepository {}
 * ```
 */
export function Repository(options?: Omit<ComponentOptions, 'stereotype'>): StereotypeDecorator
export function Repository(
  name?: ComponentName,
  metadata?: Record<string | number | symbol, unknown>,
): StereotypeDecorator
export function Repository(
  nameOrOptions?: ComponentName | Omit<ComponentOptions, 'stereotype'>,
  maybeMetadata?: Record<string | number | symbol, unknown>,
): StereotypeDecorator {
  if (typeof nameOrOptions === 'object') {
    return Component({ stereotype: Stereotype.Repository, ...nameOrOptions })
  }
  return Component({
    stereotype: Stereotype.Repository,
    name: nameOrOptions,
    metadata: maybeMetadata,
  })
}

/**
 * Class decorator for marking a class as a Controller.
 * Controllers handle incoming requests and return responses.
 *
 * @param name - Optional name for the controller component. If not provided, uses the class name.
 * @example
 * ```typescript
 * @Controller()
 * class UserController {}
 *
 * @Controller('auth')
 * class AuthController {}
 * ```
 */
export function Controller(options?: Omit<ComponentOptions, 'stereotype'>): StereotypeDecorator
export function Controller(
  name?: ComponentName,
  metadata?: Record<string | number | symbol, unknown>,
): StereotypeDecorator
export function Controller(
  nameOrOptions?: ComponentName | Omit<ComponentOptions, 'stereotype'>,
  maybeMetadata?: Record<string | number | symbol, unknown>,
): StereotypeDecorator {
  if (typeof nameOrOptions === 'object') {
    return Component({ stereotype: Stereotype.Controller, ...nameOrOptions })
  }
  return Component({
    stereotype: Stereotype.Controller,
    name: nameOrOptions,
    metadata: maybeMetadata,
  })
}

/**
 * Helper function to get the component metadata from a class.
 *
 * @param target - The class to get the component metadata from
 * @returns The component metadata or undefined if the class is not decorated with a stereotype
 * @example
 * ```typescript
 * @Component('myComponent')
 * class MyComponent {}
 *
 * const metadata = getComponentDetails(MyComponent);
 * // metadata = { kind: Stereotype.Component, name: 'myComponent' }
 * ```
 */
export function getComponentDetails(target: unknown): ComponentDetails | undefined {
  try {
    return metadataOf(target)?.[COMPONENT_DETAILS] as ComponentDetails | undefined
  } catch {
    return undefined
  }
}

/**
 * Decorator that maps a method to handle incoming requests or messages.
 *
 * @param pattern - The pattern to match against the request path or message
 * @param metadata - Optional metadata for the mapping
 * @returns A method decorator function
 * @example
 * ```typescript
 * @Controller()
 * class UserController {
 *   @mapping('users/{id}')
 *   getUser(id: string) {
 *     // ...
 *   }
 *
 *   @mapping('user.created', { source: 'events' })
 *   handleUserCreated(event: UserCreatedEvent) {
 *     // ...
 *   }
 * }
 * ```
 */
export function mapping(
  pattern: MappingPattern,
  metadata?: Record<string | number | symbol, unknown>,
): MappingDecorator {
  const decorate = (target: unknown, context: DecoratorContext) => {
    if (context.kind !== 'method') {
      throw new Error('Mapping decorator can only be used on methods')
    }
    if (context.static || context.private) {
      throw new Error('Mapping decorator can only be used on public instance methods')
    }
    addMapping(context.metadata, context.name, pattern, metadata)

    return target
  }
  // The run-time checks accept more than the type allows, so the implementation type is wider
  return decorate as unknown as MappingDecorator
}

/**
 * Helper function to get the mapping details from a method.
 *
 * @param target - The target object containing the method
 * @param methodName - The name of the method
 * @returns The mapping details or undefined if not decorated
 */
export function getMappingDetails(target: unknown, methodName: string | symbol): MappingDetails | undefined {
  try {
    return (metadataOf(target)?.[MAPPING_DETAILS] as Map<string | symbol, MappingDetails> | undefined)?.get(methodName)
  } catch {
    return undefined
  }
}

/**
 * Helper function to get all mapping details from a class.
 *
 * @param target - The class to get the mapping details from
 * @returns A Map of method names to their mapping details
 */
export function getAllMappingDetails(target: unknown): Map<string | symbol, MappingDetails> {
  try {
    return (metadataOf(target)?.[MAPPING_DETAILS] as Map<string | symbol, MappingDetails> | undefined) ?? new Map()
  } catch {
    return new Map()
  }
}

/**
 * Query options for filtering components
 */
export interface QueryComponentsInput {
  /**
   * Filter by stereotype. If provided, only components with this stereotype will be returned.
   */
  stereotype?: StereotypeKind
  /**
   * Filter by namespace. If provided, only components with a namespace that matches or starts with this value will be returned.
   */
  namespace?: string
  /**
   * Filter by name. If provided, only components with exactly this name (a string or a symbol) will be returned.
   */
  name?: ComponentName
}

/**
 * A catalog of the classes that stereotype decorators marked, from {@link createComponentCatalog}.
 */
export interface ComponentCatalog {
  /** Adds a component. The stereotype decorators call this. */
  add(registration: ComponentRegistration): void
  /** The number of components in the catalog. */
  readonly size: number
  /** Removes all components. */
  clear(): void
  /**
   * Returns the components that match all the given filters, in the order they were added.
   *
   * @example
   * ```typescript
   * // Find all controllers
   * const controllers = catalog.query({ stereotype: Stereotype.Controller })
   *
   * // Find components in a namespace, or a namespace below it
   * const appComponents = catalog.query({ namespace: 'com.example.app' })
   *
   * // Combine filters
   * const financeControllers = catalog.query({ stereotype: Stereotype.Controller, namespace: 'finance' })
   * ```
   */
  query(query?: QueryComponentsInput): ComponentRegistration[]
}

/**
 * Returns a new, empty catalog of the classes that stereotype decorators mark. The decorators add to
 * `defaultComponentCatalog`, unless the options name another catalog. Make a catalog of your own to keep tests, or
 * separate apps in one process, apart.
 */
export function createComponentCatalog(): ComponentCatalog {
  return new Catalog()
}

class Catalog implements ComponentCatalog {
  readonly #components: ComponentRegistration[] = []

  /**
   * Adds a component. The stereotype decorators call this.
   */
  add(registration: ComponentRegistration): void {
    this.#components.push(registration)
  }

  /**
   * The number of components in the catalog.
   */
  get size(): number {
    return this.#components.length
  }

  /**
   * Removes all components.
   */
  clear(): void {
    this.#components.length = 0
  }

  /**
   * Returns the components that match all the given filters, in the order they were added.
   *
   * @example
   * ```typescript
   * // Find all controllers
   * const controllers = catalog.query({ stereotype: Stereotype.Controller })
   *
   * // Find components in a namespace, or a namespace below it
   * const appComponents = catalog.query({ namespace: 'com.example.app' })
   *
   * // Combine filters
   * const financeControllers = catalog.query({ stereotype: Stereotype.Controller, namespace: 'finance' })
   * ```
   */
  query(query: QueryComponentsInput = {}): ComponentRegistration[] {
    return this.#components.filter((component) => {
      if (query.stereotype !== undefined && component.stereotype !== query.stereotype) {
        return false
      }
      if (
        typeof query.namespace === 'string' &&
        (typeof component.namespace !== 'string' || !component.namespace.startsWith(query.namespace))
      ) {
        return false
      }
      if (query.name !== undefined && component.name !== query.name) {
        return false
      }
      return true
    })
  }
}

/**
 * The catalog that the stereotype decorators add to by default.
 */
export const defaultComponentCatalog: ComponentCatalog = createComponentCatalog()

/**
 * Queries the default component catalog, see {@link ComponentCatalog.query}.
 */
export function queryComponents(query: QueryComponentsInput = {}): ComponentRegistration[] {
  return defaultComponentCatalog.query(query)
}

/**
 * Returns the registry key of a component: the `key` option, or `<namespace>/<name>`, or the name when there is no
 * namespace.
 *
 * @param component - The component details or registration
 * @returns The registry key
 */
export function componentKey(component: ComponentDetails): ComponentKey {
  if (component.key !== undefined) {
    return component.key
  }
  if (typeof component.name === 'symbol' || component.namespace === undefined) {
    return component.name
  }
  return `${component.namespace}/${component.name}`
}

/**
 * Options for {@link registerComponents}.
 */
export interface RegisterComponentsOptions {
  /** The catalog to read. The default is `defaultComponentCatalog`. */
  readonly catalog?: ComponentCatalog
  /** Only register the components that match this query. */
  readonly query?: QueryComponentsInput
  /** Replace existing registrations of the keys, for example in tests. */
  readonly override?: boolean
}

/**
 * Registers the components of a catalog in a registry. This is the bridge from stereotypes to the registry: a
 * stereotype only records metadata, and this function makes the components available to `locate()`.
 *
 * Each component is registered with its key (see {@link componentKey}) and scope (default Application), as a
 * component class: the registry creates it with `new` and injects its fields. The registration metadata has the
 * stereotype, name, namespace and the component metadata, so `Registry.list()` and `Registry.getMetadata()` can
 * find controllers without creating them.
 *
 * @example
 * ```typescript
 * @Controller({ namespace: 'users', scope: Scope.Event })
 * class UserController {
 *   @locate('user-service') service = $required<UserService>()
 * }
 *
 * registerComponents(RegistryAPI.getRegistry(), { query: { stereotype: Stereotype.Controller } })
 * const controller = await registry.locate('users/UserController', event)
 * ```
 *
 * @param registry - The registry to add the components to
 * @param options - The catalog, a query and override
 * @returns The registered keys
 */
export function registerComponents<E extends EventContext>(
  registry: Registry<E>,
  options: RegisterComponentsOptions = {},
): ComponentKey[] {
  const catalog = options.catalog ?? defaultComponentCatalog
  const keys: ComponentKey[] = []
  for (const component of catalog.query(options.query)) {
    const key = componentKey(component)
    registry.add({
      key,
      scope: component.scope ?? Scope.Application,
      component: component.constructor,
      metadata: {
        stereotype: component.stereotype,
        name: component.name,
        namespace: component.namespace,
        metadata: component.metadata,
      },
      override: options.override,
    })
    keys.push(key)
  }
  return keys
}
