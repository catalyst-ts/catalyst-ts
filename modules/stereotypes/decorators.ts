import {
  ComponentName,
  ComponentStereotype,
  isValidComponentName,
  isValidComponentNamespace,
  isValidStereotypeKind,
  Stereotype,
  StereotypeKind,
} from './types.ts'

const COMPONENT_STEREOTYPE = Symbol('@catalyst/stereotypes.decorators.COMPONENT_STEREOTYPE')

interface ClassDecoratorContext {
  kind: 'class'
  name: string | undefined
  metadata: Record<string | number | symbol, unknown>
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
  kind?: StereotypeKind
  name?: ComponentName
  namespace?: string
  metadata?: Record<string | number | symbol, unknown>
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

    const metadata: ComponentStereotype = {
      kind: options?.kind ?? Stereotype.Component,
      name: options?.name ?? target.name,
      namespace: options?.namespace ?? DEFAULT_NAMESPACE,
      metadata: options?.metadata,
    }
    context.metadata[COMPONENT_STEREOTYPE] = metadata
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
 * const metadata = getComponentStereotype(MyComponent);
 * // metadata = { kind: Stereotype.Component, name: 'myComponent' }
 * ```
 */
export function getComponentStereotype(target: any): ComponentStereotype | undefined {
  try {
    return target[Symbol.metadata]?.[COMPONENT_STEREOTYPE]
  } catch {
    return undefined
  }
}
