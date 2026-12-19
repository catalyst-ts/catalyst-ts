import './symbol_metadata.ts'
import {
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

interface ClassDecoratorContext {
  kind: 'class'
  name: string | undefined
  metadata: Record<string | number | symbol, unknown>
  addInitializer: (initializer: () => void) => void
}

interface ClassFieldDecoratorContext {
  kind: 'field'
  name: string | symbol
  access: { get: () => unknown; set: (value: unknown) => void }
  static: boolean
  private: boolean
  metadata: Record<string | number | symbol, unknown>
  addInitializer: (initializer: () => void) => void
}

// interface ClassMethodDecoratorContext {
//   kind: 'method'
//   name: string | symbol
//   access: { get: () => unknown }
//   static: boolean
//   private: boolean
//   metadata: Record<string | number | symbol, unknown>
//   addInitializer: (initializer: () => void) => void
// }

// interface ClassGetterDecoratorContext {
//   kind: 'getter'
//   name: string | symbol
//   access: { get: () => unknown }
//   static: boolean
//   private: boolean
//   metadata: Record<string | number | symbol, unknown>
//   addInitializer: (initializer: () => void) => void
// }

// interface ClassSetterDecoratorContext {
//   kind: 'setter'
//   name: string | symbol
//   access: { set: (value: unknown) => void }
//   static: boolean
//   private: boolean
//   metadata: Record<string | number | symbol, unknown>
//   addInitializer: (initializer: () => void) => void
// }

type DecoratorContext = ClassDecoratorContext | ClassFieldDecoratorContext
// | ClassMethodDecoratorContext
// | ClassGetterDecoratorContext
// | ClassSetterDecoratorContext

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
 * Returns the decorator metadata object of the class itself. A class without decorators gets a new one, which
 * inherits the metadata of its parent class, like the metadata object of a decorated class does.
 */
function ownMetadata(target: object): Record<PropertyKey, unknown> {
  const existing = Object.hasOwn(target, Symbol.metadata) ? (target as any)[Symbol.metadata] : undefined
  if (typeof existing === 'object' && existing !== null) {
    return existing
  }
  const parent = (Object.getPrototypeOf(target) as any)?.[Symbol.metadata] ?? null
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
export function defineInjections(target: abstract new (...args: any[]) => unknown, injections: Injections): void {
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
export function key(): any {
  return function (_: unknown, context: DecoratorContext) {
    if (context.kind !== 'field' || context.static) {
      throw new Error('@key can only be used on class instance fields')
    }

    context.metadata[KEY_FIELD_NAME] = context.name

    return function (initialValue: unknown) {
      if (initialValue !== REQUIRED_TOKEN) {
        throw new Error(`Field '${String(context.name)}' with a @key decorator must be assigned $required()`)
      }
      return initialValue
    }
  }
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
export function parameters(): any {
  return function (_: unknown, context: DecoratorContext) {
    if (context.kind !== 'field' || context.static) {
      throw new Error('@parameters can only be used on class instance fields')
    }

    context.metadata[OPTIONS_FIELD_NAME] = context.name

    return function (initialValue: unknown) {
      if (initialValue !== REQUIRED_TOKEN) {
        throw new Error(`Field '${String(context.name)}' with a @parameters decorator must be assigned $required()`)
      }
      return initialValue
    }
  }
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
export function registry(): any {
  return function (_: unknown, context: DecoratorContext) {
    if (context.kind !== 'field' || context.static) {
      throw new Error('@registry can only be used on class instance fields')
    }

    context.metadata[REGISTRY_FIELD_NAME] = context.name

    return function (initialValue: unknown) {
      if (initialValue !== REQUIRED_TOKEN) {
        throw new Error(`Field '${String(context.name)}' with a @registry decorator must be assigned $required()`)
      }
      return initialValue
    }
  }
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
export function event(): any {
  return function (_: unknown, context: DecoratorContext) {
    if (context.kind !== 'field' || context.static) {
      throw new Error('@event can only be used on class instance fields')
    }

    context.metadata[EVENT_FIELD_NAME] = context.name

    return function (initialValue: unknown) {
      if (initialValue !== REQUIRED_TOKEN && initialValue !== OPTIONAL_TOKEN) {
        throw new Error(
          `Field '${String(context.name)}' with a @event decorator must be assigned $required() or $optional()`,
        )
      }
      return initialValue
    }
  }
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
export function locate(key: string, parameters?: KeyParameters): any {
  return function (_: unknown, context: DecoratorContext) {
    if (context.kind !== 'field' || context.static) {
      throw new Error('@locate can only be used on class instance fields')
    }

    addLocateField(context.metadata, { field: context.name, key, parameters: parameters })

    return function (initialValue: unknown) {
      if (initialValue !== REQUIRED_TOKEN && initialValue !== OPTIONAL_TOKEN) {
        throw new Error(
          `Field '${String(context.name)}' with a @locate decorator must be assigned $required() or $optional()`,
        )
      }
      return initialValue
    }
  }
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
): any
export function Builder<T, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>>(
  options: BuilderOptions<T, E, R>,
): any
export function Builder<T, E extends EventContext = EventContext, R extends Registry<E> = Registry<E>>(
  keyOrOptions: ComponentKey | BuilderOptions<T, E, R>,
  maybeScope?: Scope,
): any {
  return function (target: unknown, context: DecoratorContext) {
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
      lifecycle: options.lifecycle,
      binding: options.binding as any,
      builder: target as any,
      metadata: options.metadata,
      override: options.override,
    })

    return target
  }
}

/**
 * Gets the locate metadata for a target object.
 * @internal
 */
export function _getLocateFieldMetadata(target: any): _LocateFieldMetadata[] {
  return target[Symbol.metadata]?.[LOCATE_FIELD_METADATA] ?? []
}

/**
 * Gets the field name for registry injection.
 * @internal
 */
export function _getRegistryFieldName(target: any): string | undefined {
  return target[Symbol.metadata]?.[REGISTRY_FIELD_NAME]
}

/**
 * Gets the field name for event injection.
 * @internal
 */
export function _getEventFieldName(target: any): string | undefined {
  return target[Symbol.metadata]?.[EVENT_FIELD_NAME]
}

/**
 * Gets the field name for key injection.
 * @internal
 */
export function _getKeyFieldName(target: any): string | undefined {
  return target[Symbol.metadata]?.[KEY_FIELD_NAME]
}

/**
 * Gets the field name for parameter injection.
 * @internal
 */
export function _getParametersFieldName(target: any): string | undefined {
  return target[Symbol.metadata]?.[OPTIONS_FIELD_NAME]
}
