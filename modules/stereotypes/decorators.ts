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
} from "./types.ts";

const COMPONENT_DETAILS = Symbol(
  "@catalyst/stereotypes.decorators.COMPONENT_DETAILS",
);
const MAPPING_DETAILS = Symbol(
  "@catalyst/stereotypes.decorators.MAPPING_DETAILS",
);

/**
 * Internal memory of all components decorated.
 * @internal
 */
let components: ComponentRegistration[] = [];

interface ClassDecoratorContext {
  readonly kind: "class";
  readonly name: string | undefined;
  readonly metadata: Record<string | number | symbol, unknown>;
  addInitializer: (initializer: () => void) => void;
}

interface MethodDecoratorContext {
  readonly kind: "method";
  readonly name: string | symbol;
  readonly access: { get?: () => unknown; set?: (value: unknown) => void };
  readonly static: boolean;
  readonly private: boolean;
  readonly metadata: Record<string | number | symbol, unknown>;
  addInitializer: (initializer: () => void) => void;
}

/**
 * The default namespace to use if one is not provided.
 */
export const DEFAULT_NAMESPACE = undefined;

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
  readonly stereotype?: StereotypeKind;
  readonly name?: ComponentName;
  readonly namespace?: string;
  readonly metadata?: Record<string | number | symbol, unknown>;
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
  constructor: new (...args: any[]) => T;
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
): any;
export function Component(options?: ComponentOptions): any;
export function Component(
  nameOrOptions?: ComponentName | ComponentOptions,
  maybeMetadata?: Record<string | number | symbol, unknown>,
): any {
  return function (target: Function, context: ClassDecoratorContext): any {
    if (context.kind !== "class") {
      throw new Error("Stereotype decorator can only be used on classes");
    }

    let options: ComponentOptions = {};
    if (typeof nameOrOptions === "object" && nameOrOptions !== null) {
      options = nameOrOptions;
    } else {
      options = {
        name: nameOrOptions,
        metadata: maybeMetadata,
      };
    }

    // Validate name and namespace combination
    if (typeof options.name === "symbol" && options.namespace !== undefined) {
      throw new Error(
        "Cannot specify a namespace when using a symbol as a component name",
      );
    }

    // Validate stereotype if custom kind provided
    if (
      options.stereotype !== undefined &&
      !isValidStereotypeKind(options.stereotype)
    ) {
      throw new Error(`Invalid stereotype kind: ${String(options.stereotype)}`);
    }

    // Validate name if provided
    if (options.name !== undefined && !isValidComponentName(options.name)) {
      throw new Error(`Invalid component name: ${String(options.name)}`);
    }

    // Validate namespace if provided
    if (
      options.namespace !== undefined &&
      !isValidComponentNamespace(options.namespace)
    ) {
      throw new Error(
        `Invalid component namespace: ${String(options.namespace)}`,
      );
    }

    const details: ComponentDetails = {
      stereotype: options?.stereotype ?? Stereotype.Component,
      name: options?.name ?? target.name,
      namespace: options?.namespace ?? DEFAULT_NAMESPACE,
      metadata: options?.metadata,
    };
    context.metadata[COMPONENT_DETAILS] = details;
    components.push({ ...details, constructor: target as any });

    return target;
  };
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
export function Service(options?: Omit<ComponentOptions, "stereotype">): any;
export function Service(
  name?: ComponentName,
  metadata?: Record<string | number | symbol, unknown>,
): any;
export function Service(
  nameOrOptions?: ComponentName | Omit<ComponentOptions, "stereotype">,
  maybeMetadata?: Record<string | number | symbol, unknown>,
): any {
  if (typeof nameOrOptions === "object") {
    return Component({ stereotype: Stereotype.Service, ...nameOrOptions });
  }
  return Component({
    stereotype: Stereotype.Service,
    name: nameOrOptions,
    metadata: maybeMetadata,
  });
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
export function Repository(options?: Omit<ComponentOptions, "stereotype">): any;
export function Repository(
  name?: ComponentName,
  metadata?: Record<string | number | symbol, unknown>,
): any;
export function Repository(
  nameOrOptions?: ComponentName | Omit<ComponentOptions, "stereotype">,
  maybeMetadata?: Record<string | number | symbol, unknown>,
): any {
  if (typeof nameOrOptions === "object") {
    return Component({ stereotype: Stereotype.Repository, ...nameOrOptions });
  }
  return Component({
    stereotype: Stereotype.Repository,
    name: nameOrOptions,
    metadata: maybeMetadata,
  });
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
export function Controller(options?: Omit<ComponentOptions, "stereotype">): any;
export function Controller(
  name?: ComponentName,
  metadata?: Record<string | number | symbol, unknown>,
): any;
export function Controller(
  nameOrOptions?: ComponentName | Omit<ComponentOptions, "stereotype">,
  maybeMetadata?: Record<string | number | symbol, unknown>,
): any {
  if (typeof nameOrOptions === "object") {
    return Component({ stereotype: Stereotype.Controller, ...nameOrOptions });
  }
  return Component({
    stereotype: Stereotype.Controller,
    name: nameOrOptions,
    metadata: maybeMetadata,
  });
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
    return target[Symbol.metadata]?.[COMPONENT_DETAILS];
  } catch {
    return undefined;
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
): any {
  return function (target: unknown, context: MethodDecoratorContext): any {
    if (context.kind !== "method") {
      throw new Error("Mapping decorator can only be used on methods");
    }
    if (context.static || context.private) {
      throw new Error(
        "Mapping decorator can only be used on public instance methods",
      );
    }
    if (!isValidMappingPattern(pattern)) {
      throw new Error(`Invalid mapping pattern: ${pattern}`);
    }

    const temp: Map<string | symbol, MappingDetails> =
      (context.metadata[MAPPING_DETAILS] as any) ?? new Map();
    temp.set(context.name, { pattern, metadata });
    context.metadata[MAPPING_DETAILS] = temp;

    return target;
  };
}

/**
 * Helper function to get the mapping details from a method.
 *
 * @param target - The target object containing the method
 * @param methodName - The name of the method
 * @returns The mapping details or undefined if not decorated
 */
export function getMappingDetails(
  target: any,
  methodName: string | symbol,
): MappingDetails | undefined {
  try {
    return target[Symbol.metadata]?.[MAPPING_DETAILS]?.get(methodName);
  } catch {
    return undefined;
  }
}

/**
 * Helper function to get all mapping details from a class.
 *
 * @param target - The class to get the mapping details from
 * @returns A Map of method names to their mapping details
 */
export function getAllMappingDetails(
  target: any,
): Map<string | symbol, MappingDetails> {
  try {
    return target[Symbol.metadata]?.[MAPPING_DETAILS] ?? new Map();
  } catch {
    return new Map();
  }
}

/**
 * Query options for filtering components
 */
export interface QueryComponentsInput {
  /**
   * Filter by stereotype. If provided, only components with this stereotype will be returned.
   */
  stereotype?: StereotypeKind;
  /**
   * Filter by namespace. If provided, only components with a namespace that matches or starts with this value will be returned.
   */
  namespace?: string;
  /**
   * Filter by name. If provided, only components with a name that matches or contains this value will be returned.
   */
  name?: string;
}

/**
 * Query registered components based on filtering criteria.
 *
 * @param query - Query options for filtering components
 * @returns Array of component registrations that match the query
 *
 * @example
 * ```typescript
 * // Find all controllers
 * const controllers = queryComponents({ stereotype: Stereotype.Controller })
 *
 * // Find components in a specific namespace
 * const appComponents = queryComponents({ namespace: 'com.example.app' })
 *
 * // Find component in the `default` namespace with name equal to  'UserService'
 * const userComponents = queryComponents({ name: 'UserService' })
 *
 * // Combine filters
 * const financeControllers = queryComponents({
 *   stereotype: Stereotype.Controller,
 *   namespace: 'finance'
 * })
 * ```
 */
export function queryComponents(
  query: QueryComponentsInput = {},
): ComponentRegistration[] {
  return components.filter((component) => {
    // Filter by stereotype if provided
    if (
      query.stereotype !== undefined &&
      component.stereotype !== query.stereotype
    ) {
      return false;
    }

    // Filter by namespace if provided
    if (
      typeof query.namespace === "string" &&
      (typeof component.namespace !== "string" ||
        !component.namespace.startsWith(query.namespace))
    ) {
      return false;
    }

    // Filter by name if provided
    if (
      typeof query.name === "string" &&
      (typeof component.name !== "string" || component.name !== query.name)
    ) {
      return false;
    }

    if (
      typeof query.name === "symbol" &&
      (typeof component.name !== "symbol" || component.name !== query.name)
    ) {
      return false;
    }

    return true;
  });
}

/**
 * Clear components decorated loaded from memory.
 * @internal
 */
export function _clearComponents() {
  components = [];
}
