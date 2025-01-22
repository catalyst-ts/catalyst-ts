import {
  ComponentDetails,
  ComponentName,
  isValidComponentName,
  isValidComponentNamespace,
  isValidMappingPattern,
  isValidStereotypeKind,
  MappingDetails,
  MappingPattern,
  Stereotype,
  StereotypeKind,
} from './types.ts'

const COMPONENT_DETAILS = Symbol('@catalyst/stereotypes.decorators.COMPONENT_DETAILS')
const MAPPING_DETAILS = Symbol('@catalyst/stereotypes.decorators.MAPPING_DETAILS')

interface ClassDecoratorContext {
  readonly kind: 'class'
  readonly name: string | undefined
  readonly metadata: Record<string | number | symbol, unknown>
  addInitializer: (initializer: () => void) => void
}

interface MethodDecoratorContext {
  readonly kind: 'method'
  readonly name: string | symbol
  readonly access: { get?: () => unknown; set?: (value: unknown) => void }
  readonly static: boolean
  readonly private: boolean
  readonly metadata: Record<string | number | symbol, unknown>
  addInitializer: (initializer: () => void) => void
}

/**
 * The default namespace to use if one is not provided.
 */
export const DEFAULT_NAMESPACE = undefined

/**
 * Options for configuring a component.
 *
 * @interface ComponentOptions
 * @property {StereotypeKind} [kind] - The kind of stereotype to apply. Defaults to Stereotype.Component.
 * @property {ComponentName} [name] - Optional name for the component. If not provided, uses the class name.
 * @property {string} [namespace] - Optional namespace to prevent name collisions between components.
 *                                 Components with the same name but different namespaces are considered distinct.
 */
export interface ComponentOptions {
  readonly kind?: StereotypeKind
  readonly name?: ComponentName
  readonly namespace?: string
  readonly metadata?: Record<string | number | symbol, unknown>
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
export function Component(name?: ComponentName, metadata?: Record<string | number | symbol, unknown>): any
export function Component(options?: ComponentOptions): any
export function Component(
  nameOrOptions?: ComponentName | ComponentOptions,
  maybeMetadata?: Record<string | number | symbol, unknown>,
): any {
  return function (target: Function, context: ClassDecoratorContext): any {
    if (context.kind !== 'class') {
      throw new Error('Stereotype decorator can only be used on classes')
    }

    let options: ComponentOptions = {}
    if (typeof nameOrOptions === 'object' && nameOrOptions !== null) {
      options = nameOrOptions
    } else {
      options = {
        name: nameOrOptions,
        metadata: maybeMetadata,
      }
    }

    // Validate name and namespace combination
    if (typeof options.name === 'symbol' && options.namespace !== undefined) {
      throw new Error('Cannot specify a namespace when using a symbol as a component name')
    }

    // Validate stereotype if custom kind provided
    if (options.kind !== undefined && !isValidStereotypeKind(options.kind)) {
      throw new Error(`Invalid stereotype kind: ${String(options.kind)}`)
    }

    // Validate name if provided
    if (options.name !== undefined && !isValidComponentName(options.name)) {
      throw new Error(`Invalid component name: ${String(options.name)}`)
    }

    // Validate namespace if provided
    if (options.namespace !== undefined && !isValidComponentNamespace(options.namespace)) {
      throw new Error(`Invalid component namespace: ${String(options.namespace)}`)
    }

    const metadata: ComponentDetails = {
      kind: options?.kind ?? Stereotype.Component,
      name: options?.name ?? target.name,
      namespace: options?.namespace ?? DEFAULT_NAMESPACE,
      metadata: options?.metadata,
    }
    context.metadata[COMPONENT_DETAILS] = metadata
    return target
  }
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
export function Service(name?: ComponentName, metadata?: Record<string | number | symbol, unknown>): any {
  return Component({ kind: Stereotype.Service, name, metadata })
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
export function Repository(name?: ComponentName, metadata?: Record<string | number | symbol, unknown>): any {
  return Component({ kind: Stereotype.Repository, name, metadata })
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
export function Controller(name?: ComponentName, metadata?: Record<string | number | symbol, unknown>): any {
  return Component({ kind: Stereotype.Controller, name, metadata })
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
export function getComponentDetails(target: any): ComponentDetails | undefined {
  try {
    return target[Symbol.metadata]?.[COMPONENT_DETAILS]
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
export function mapping(pattern: MappingPattern, metadata?: Record<string | number | symbol, unknown>): any {
  return function (target: unknown, context: MethodDecoratorContext): any {
    if (context.kind !== 'method') {
      throw new Error('Mapping decorator can only be used on methods')
    }
    if (context.static || context.private) {
      throw new Error('Mapping decorator can only be used on public instance methods')
    }
    if (!isValidMappingPattern(pattern)) {
      throw new Error(`Invalid mapping pattern: ${pattern}`)
    }

    const temp: Map<string | symbol, MappingDetails> = (context.metadata[MAPPING_DETAILS] as any) ?? new Map()
    temp.set(context.name, { pattern, metadata })
    context.metadata[MAPPING_DETAILS] = temp

    return target
  }
}

/**
 * Helper function to get the mapping details from a method.
 * 
 * @param target - The target object containing the method
 * @param methodName - The name of the method
 * @returns The mapping details or undefined if not decorated
 */
export function getMappingDetails(target: any, methodName: string | symbol): MappingDetails | undefined {
  try {
    return target[Symbol.metadata]?.[MAPPING_DETAILS]?.get(methodName)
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
export function getAllMappingDetails(target: any): Map<string | symbol, MappingDetails> {
  try {
    return target[Symbol.metadata]?.[MAPPING_DETAILS] ?? new Map()
  } catch {
    return new Map()
  }
}
