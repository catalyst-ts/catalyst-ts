import './symbol_metadata.ts'
import {
  type BuilderConstructor,
  type ComponentKey,
  type EventContext,
  isValidComponentKey,
  type KeyParameters,
  type LateBindingFn,
  type LifecycleManagerCtor,
  OPTIONAL_TOKEN,
  type Registry,
  type RegistrationMetadata,
  REQUIRED_TOKEN,
  type Scope,
} from './types.ts'
import { RegistryAPI } from './api.ts'

// The decorators check the kind of the target at run time, for code without type checks
type DecoratorContext = ClassDecoratorContext | ClassFieldDecoratorContext

/**
 * A decorator for an instance field that the registry sets when it creates the instance: `@key()`, `@parameters()`,
 * `@registry()`, `@event()` and `@locate()`. The field must be assigned `$required()` or (for `@event` and
 * `@locate`) `$optional()`.
 */
export type InjectionDecorator = <V>(
  value: undefined,
  context: ClassFieldDecoratorContext<unknown, V>,
) => (initialValue: V) => V

/**
 * A class decorator, such as `@Builder`.
 */
export type ClassDecorator = <C extends abstract new (...args: never[]) => unknown>(
  target: C,
  context: ClassDecoratorContext<C>,
) => C | undefined

/**
 * Makes an injection decorator. It checks at run time that it is on an instance field (for code without type
 * checks), saves the field in the metadata, and checks the initial value of the field.
 */
function injection(
  name: string,
  allowOptional: boolean,
  save: (metadata: DecoratorMetadataObject, field: string | symbol) => void,
): InjectionDecorator {
  const tokens = allowOptional ? '$required() or $optional()' : '$required()'
  const decorate = (_: unknown, context: DecoratorContext) => {
    if (context.kind !== 'field' || context.static) {
      throw new Error(`@${name} can only be used on class instance fields`)
    }
    save(context.metadata, context.name)
    return (initialValue: unknown) => {
      if (initialValue !== REQUIRED_TOKEN && !(allowOptional && initialValue === OPTIONAL_TOKEN)) {
        throw new Error(`Field '${String(context.name)}' with a @${name} decorator must be assigned ${tokens}`)
      }
      return initialValue
    }
  }
  // The run-time checks accept more than the type allows, so the implementation type is wider
  return decorate as unknown as InjectionDecorator
}

const KEY_FIELD_NAME = Symbol('@catalyst-ts/registry.decorators.KEY_FIELD_NAME')
const OPTIONS_FIELD_NAME = Symbol('@catalyst-ts/registry.decorators.OPTIONS_FIELD_NAME')
const REGISTRY_FIELD_NAME = Symbol('@catalyst-ts/registry.decorators.REGISTRY_FIELD_NAME')
const EVENT_FIELD_NAME = Symbol('@catalyst-ts/registry.decorators.EVENT_FIELD_NAME')
const LOCATE_FIELD_METADATA = Symbol('@catalyst-ts/registry.decorators.LOCATE_METADATA_KEY')

/**
 * Metadata for locating dependencies within the registry.
 * @internal
 */
export interface _LocateFieldMetadata {
  readonly field: string | symbol
  readonly key: ComponentKey
  readonly parameters?: KeyParameters
  readonly optional?: boolean
}

/**
 * Returns the decorator metadata object of a class (its own or inherited), or undefined.
 */
function metadataOf(target: unknown): Record<PropertyKey, unknown> | undefined {
  if ((typeof target !== 'function' && typeof target !== 'object') || target === null) {
    return undefined
  }
  const metadata: unknown = (target as { [Symbol.metadata]?: unknown })[Symbol.metadata]
  return typeof metadata === 'object' && metadata !== null ? (metadata as Record<PropertyKey, unknown>) : undefined
}

/**
 * Returns the decorator metadata object of the class itself. A class without decorators gets a new one, which
 * inherits the metadata of its parent class, like the metadata object of a decorated class does.
 */
function ownMetadata(target: object): Record<PropertyKey, unknown> {
  const existing = Object.hasOwn(target, Symbol.metadata) ? metadataOf(target) : undefined
  if (existing !== undefined) {
    return existing
  }
  const parent = metadataOf(Object.getPrototypeOf(target)) ?? null
  const metadata = Object.create(parent)
  Object.defineProperty(target, Symbol.metadata, { value: metadata, configurable: true, writable: true })
  return metadata
}

/**
 * Adds a located field. A subclass gets its own list, so its fields are not added to the parent class.
 */
function addLocateField(metadata: Record<PropertyKey, unknown>, field: _LocateFieldMetadata): void {
  const inherited = (metadata[LOCATE_FIELD_METADATA] as _LocateFieldMetadata[] | undefined) ?? []
  const own = Object.hasOwn(metadata, LOCATE_FIELD_METADATA) ? inherited : [...inherited]
  const index = own.findIndex((existing) => existing.field === field.field)
  if (index >= 0) {
    own[index] = field
  } else {
    own.push(field)
  }
  metadata[LOCATE_FIELD_METADATA] = own
}

/**
 * A dependency that the registry locates and assigns to a field.
 */
export interface LocateInjection {
  /** The key of the dependency */
  readonly key: ComponentKey
  /** The path parameters of the key */
  readonly parameters?: KeyParameters
  /** No error when the key has no registration: the field gets undefined */
  readonly optional?: boolean
}

/**
 * The fields that the registry assigns when it creates a builder or a component. It is the function form of the
 * `@key`, `@parameters`, `@registry`, `@event` and `@locate` decorators.
 */
export interface Injections {
  /** The field that gets the component key */
  readonly key?: string | symbol
  /** The field that gets the key parameters */
  readonly parameters?: string | symbol
  /** The field that gets the registry */
  readonly registry?: string | symbol
  /** The field that gets the event */
  readonly event?: string | symbol
  /** The fields that get dependencies, by field name. A key alone is a required dependency. */
  readonly locate?: Readonly<Record<string | symbol, ComponentKey | LocateInjection>>
}

/**
 * Defines the fields that the registry assigns when it creates instances of a builder or component class, without
 * decorators. Use it when your build tool does not support TC39 decorators. It writes the same metadata as the
 * decorators, so the two forms can be mixed, also in subclasses.
 *
 * @example
 * ```typescript
 * class UserServiceBuilder {
 *   repository = $required<UserRepository>()
 *   cache = $optional<Cache>()
 *   async build() {
 *     return new UserService(this.repository, this.cache)
 *   }
 * }
 * defineInjections(UserServiceBuilder, {
 *   locate: { repository: 'user-repository', cache: { key: 'cache', optional: true } },
 * })
 * registry.add({ key: 'user-service', scope: Scope.Application, builder: UserServiceBuilder })
 * ```
 *
 * @param target - The builder or component class
 * @param injections - The fields to assign
 */
export function defineInjections(target: abstract new (...args: never[]) => unknown, injections: Injections): void {
  const metadata = ownMetadata(target)
  if (injections.key !== undefined) metadata[KEY_FIELD_NAME] = injections.key
  if (injections.parameters !== undefined) metadata[OPTIONS_FIELD_NAME] = injections.parameters
  if (injections.registry !== undefined) metadata[REGISTRY_FIELD_NAME] = injections.registry
  if (injections.event !== undefined) metadata[EVENT_FIELD_NAME] = injections.event
  const locate = injections.locate ?? {}
  for (const field of Reflect.ownKeys(locate)) {
    const value = locate[field]
    const injection: LocateInjection = typeof value === 'object' ? value : { key: value }
    if (!isValidComponentKey(injection.key)) {
      throw new Error(`Invalid key for field '${String(field)}': '${String(injection.key)}'`)
    }
    addLocateField(metadata, { field, ...injection })
  }
}

/**
 * Registration options for the @Builder decorator
 */
export interface BuilderOptions<T, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>> {
  readonly key: ComponentKey
  readonly scope: Scope
  readonly binding?: LateBindingFn<T, E, R>
  readonly lifecycle?: LifecycleManagerCtor<T>
  readonly metadata?: RegistrationMetadata
  readonly override?: boolean
  readonly registry?: R
}

/**
 * Decorator that injects the component's registry key.
 * Use this to access the key used to locate the component.
 *
 * @returns A property decorator function
 *
 * @example
 * class UserServiceBuilder extends Builder {
 *   @key() private componentKey: string
 *   async build (): Promise<any> {
 *     return {
 *       componentKey: this.componentKey
 *     }
 *   }
 * }
 */
export function key(): InjectionDecorator {
  return injection('key', false, (metadata, name) => {
    metadata[KEY_FIELD_NAME] = name
  })
}

/**
 * Decorator that injects component key parameters, use this to access path parameters.
 *
 * @returns A property decorator function
 *
 * @example
 * class UserServiceBuilder extends Builder {
 *   @parameters() private opts: KeyParameters
 *   async build (): Promise<any> {
 *     return {
 *       apiKey: this.opts.apiKey
 *     }
 *   }
 * }
 */
export function parameters(): InjectionDecorator {
  return injection('parameters', false, (metadata, name) => {
    metadata[OPTIONS_FIELD_NAME] = name
  })
}

/**
 * Decorator that injects the registry instance.
 * Use this to get access to the registry within a component.
 *
 * @returns A property decorator function
 *
 * @example
 * class UserServiceBuilder extends Builder {
 *   @registry() private registry: Registry
 *   async build (): Promise<any> {
 *     return {
 *       apiKey: (await this.registry.locate('config')).apiKey
 *     }
 *   }
 * }
 */
export function registry(): InjectionDecorator {
  return injection('registry', false, (metadata, name) => {
    metadata[REGISTRY_FIELD_NAME] = name
  })
}

/**
 * Decorator that injects the current event context.
 * Use this to access the event that triggered the component creation.
 *
 * @returns A property decorator function
 *
 * @example
 * class UserServiceBuilder extends Builder {
 *   @event() private event: Event
 *   async build (): Promise<any> {
 *     return {
 *       eventId: this.event.eventId
 *     }
 *   }
 * }
 */
export function event(): InjectionDecorator {
  return injection('event', true, (metadata, name) => {
    metadata[EVENT_FIELD_NAME] = name
  })
}

/**
 * Decorator that injects a component from the registry.
 * Use this to inject dependencies by their registry key.
 *
 * @param key - The key of the component to inject
 * @returns A property decorator function
 *
 * @example
 * class UserServiceBuilder extends Builder {
 *   @locate('config') private config: Config
 *   async build (): Promise<any> {
 *     return {
 *       apiKey: this.config.apiKey
 *     }
 *   }
 * }
 */
export function locate(key: string, parameters?: KeyParameters): InjectionDecorator {
  return injection('locate', true, (metadata, field) => {
    addLocateField(metadata, { field, key, parameters })
  })
}

/**
 * Registers a class as a builder in the registry.
 * Can be used with either a key and scope, or with a complete options object.
 *
 * @example
 * ```typescript
 * // Basic usage with key and scope
 * @Builder('myService', Scope.Application)
 * class MyServiceBuilder implements Builder<MyService> {
 *   async build(): Promise<MyService> {
 *     return new MyService()
 *   }
 * }
 *
 * // Advanced usage with options object
 * @Builder({
 *   key: 'myService',
 *   scope: Scope.Application,
 *   lifecycle: new CustomLifecycle(),
 *   binding: new CustomBinding(),
 *   registry: customRegistry
 * })
 * class MyServiceBuilder implements Builder<MyService> {
 *   async build(): Promise<MyService> {
 *     return new MyService()
 *   }
 * }
 * ```
 */
export function Builder<T, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>>(
  key: ComponentKey,
  scope?: Scope,
): ClassDecorator
export function Builder<T, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>>(
  options: BuilderOptions<T, E, R>,
): ClassDecorator
export function Builder<T, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>>(
  keyOrOptions: ComponentKey | BuilderOptions<T, E, R>,
  maybeScope?: Scope,
): ClassDecorator {
  const decorate = (target: unknown, context: DecoratorContext) => {
    if (context.kind !== 'class') {
      throw new Error('@Builder can only be used on classes')
    }

    let options: BuilderOptions<T, E, R>

    if (typeof keyOrOptions === 'object') {
      options = keyOrOptions
    } else {
      if (maybeScope === undefined) {
        throw new Error('Scope must be provided when using key-scope signature')
      }
      options = {
        key: keyOrOptions,
        scope: maybeScope,
      }
    }

    // Get the registry
    const registry = options.registry ?? RegistryAPI.getRegistry()

    // Register the class
    registry.add({
      key: options.key,
      scope: options.scope,
      lifecycle: options.lifecycle as LifecycleManagerCtor<unknown> | undefined,
      // The registration does not keep the registry type of the binding
      binding: options.binding as LateBindingFn<unknown> | undefined,
      builder: target as BuilderConstructor<unknown>,
      metadata: options.metadata,
      override: options.override,
    })

    return target
  }
  return decorate as unknown as ClassDecorator
}

/**
 * Gets the locate metadata for a target object.
 * @internal
 */
export function _getLocateFieldMetadata(target: unknown): _LocateFieldMetadata[] {
  return (metadataOf(target)?.[LOCATE_FIELD_METADATA] as _LocateFieldMetadata[] | undefined) ?? []
}

/**
 * Gets the field name for registry injection.
 * @internal
 */
export function _getRegistryFieldName(target: unknown): string | undefined {
  return metadataOf(target)?.[REGISTRY_FIELD_NAME] as string | undefined
}

/**
 * Gets the field name for event injection.
 * @internal
 */
export function _getEventFieldName(target: unknown): string | undefined {
  return metadataOf(target)?.[EVENT_FIELD_NAME] as string | undefined
}

/**
 * Gets the field name for key injection.
 * @internal
 */
export function _getKeyFieldName(target: unknown): string | undefined {
  return metadataOf(target)?.[KEY_FIELD_NAME] as string | undefined
}

/**
 * Gets the field name for parameter injection.
 * @internal
 */
export function _getParametersFieldName(target: unknown): string | undefined {
  return metadataOf(target)?.[OPTIONS_FIELD_NAME] as string | undefined
}
