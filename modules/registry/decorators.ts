import {
  ComponentKey,
  EventContext,
  KeyParameters,
  LateBindingFn,
  LifecycleManagerCtor,
  OPTIONAL_TOKEN,
  Registry,
  REQUIRED_TOKEN,
  Scope,
} from "./types.ts";
import { RegistryAPI } from "./api.ts";

interface ClassDecoratorContext {
  kind: "class";
  name: string | undefined;
  metadata: Record<string | number | symbol, unknown>;
  addInitializer: (initializer: () => void) => void;
}

interface ClassFieldDecoratorContext {
  kind: "field";
  name: string | symbol;
  access: { get: () => unknown; set: (value: unknown) => void };
  static: boolean;
  private: boolean;
  metadata: Record<string | number | symbol, unknown>;
  addInitializer: (initializer: () => void) => void;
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

type DecoratorContext =
  | ClassDecoratorContext
  | ClassFieldDecoratorContext;
// | ClassMethodDecoratorContext
// | ClassGetterDecoratorContext
// | ClassSetterDecoratorContext

const KEY_FIELD_NAME = Symbol("@catalyst/registry.decorators.KEY_FIELD_NAME");
const OPTIONS_FIELD_NAME = Symbol(
  "@catalyst/registry.decorators.OPTIONS_FIELD_NAME",
);
const REGISTRY_FIELD_NAME = Symbol(
  "@catalyst/registry.decorators.REGISTRY_FIELD_NAME",
);
const EVENT_FIELD_NAME = Symbol(
  "@catalyst/registry.decorators.EVENT_FIELD_NAME",
);
const LOCATE_FIELD_METADATA = Symbol(
  "@catalyst/registry.decorators.LOCATE_METADATA_KEY",
);

/**
 * Metadata for locating dependencies within the registry.
 * @internal
 */
export interface _LocateFieldMetadata {
  readonly field: string | symbol;
  readonly key: ComponentKey;
  readonly parameters?: KeyParameters;
}

/**
 * Registration options for the @Builder decorator
 */
export interface BuilderOptions<
  T,
  E extends EventContext = EventContext,
  R extends Registry<E> = Registry<E>,
> {
  readonly key: ComponentKey;
  readonly scope: Scope;
  readonly binding?: LateBindingFn<T, E, R>;
  readonly lifecycle?: LifecycleManagerCtor<T>;
  readonly registry?: R;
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
    if (context.kind !== "field" || context.static) {
      throw new Error("@key can only be used on class instance fields");
    }

    context.metadata[KEY_FIELD_NAME] = context.name;

    return function (initialValue: unknown) {
      if (initialValue !== REQUIRED_TOKEN) {
        throw new Error(
          "fields with a @key decorator must be assigned $required()",
        );
      }
      return initialValue;
    };
  };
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
    if (context.kind !== "field" || context.static) {
      throw new Error("@parameters can only be used on class instance fields");
    }

    context.metadata[OPTIONS_FIELD_NAME] = context.name;

    return function (initialValue: unknown) {
      if (initialValue !== REQUIRED_TOKEN) {
        throw new Error(
          "fields with a @parameters decorator must be assigned $required()",
        );
      }
      return initialValue;
    };
  };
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
    if (context.kind !== "field" || context.static) {
      throw new Error("@registry can only be used on class instance fields");
    }

    context.metadata[REGISTRY_FIELD_NAME] = context.name;

    return function (initialValue: unknown) {
      if (initialValue !== REQUIRED_TOKEN) {
        throw new Error(
          "fields with a @registry decorator must be assigned $required()",
        );
      }
      return initialValue;
    };
  };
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
    if (context.kind !== "field" || context.static) {
      throw new Error("@event can only be used on class instance fields");
    }

    context.metadata[EVENT_FIELD_NAME] = context.name;

    return function (initialValue: unknown) {
      if (initialValue !== REQUIRED_TOKEN && initialValue !== OPTIONAL_TOKEN) {
        throw new Error(
          "fields with a @event decorator must be assigned $required() or $optional()",
        );
      }
      return initialValue;
    };
  };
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
    if (context.kind !== "field" || context.static) {
      throw new Error("@locate can only be used on class instance fields");
    }

    const temp: _LocateFieldMetadata[] =
      (context.metadata[LOCATE_FIELD_METADATA] as _LocateFieldMetadata[]) ?? [];
    temp.push({ field: context.name, key, parameters: parameters });
    context.metadata[LOCATE_FIELD_METADATA] = temp;

    return function (initialValue: unknown) {
      if (initialValue !== REQUIRED_TOKEN && initialValue !== OPTIONAL_TOKEN) {
        throw new Error(
          "fields with a @locate decorator must be assigned $required() or $optional()",
        );
      }
      return initialValue;
    };
  };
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
export function Builder<
  T,
  E extends EventContext = EventContext,
  R extends Registry<E> = Registry<E>,
>(
  key: ComponentKey,
  scope?: Scope,
): any;
export function Builder<
  T,
  E extends EventContext = EventContext,
  R extends Registry<E> = Registry<E>,
>(
  options: BuilderOptions<T, E, R>,
): any;
export function Builder<
  T,
  E extends EventContext = EventContext,
  R extends Registry<E> = Registry<E>,
>(
  keyOrOptions: ComponentKey | BuilderOptions<T, E, R>,
  maybeScope?: Scope,
): any {
  return function (target: unknown, context: DecoratorContext) {
    if (context.kind !== "class") {
      throw new Error("@Builder can only be used on classes");
    }

    let options: BuilderOptions<T, E, R>;

    if (typeof keyOrOptions === "object") {
      options = keyOrOptions;
    } else {
      if (maybeScope === undefined) {
        throw new Error(
          "Scope must be provided when using key-scope signature",
        );
      }
      options = {
        key: keyOrOptions,
        scope: maybeScope,
      };
    }

    // Get the registry
    const registry = options.registry ?? RegistryAPI.getRegistry();

    // Register the class
    registry.add({
      key: options.key,
      scope: options.scope,
      lifecycle: options.lifecycle,
      binding: options.binding as any,
      builder: target as any,
    });

    return target;
  };
}

/**
 * Gets the locate metadata for a target object.
 * @internal
 */
export function _getLocateFieldMetadata(target: any): _LocateFieldMetadata[] {
  return target[Symbol.metadata]?.[LOCATE_FIELD_METADATA] ?? [];
}

/**
 * Gets the field name for registry injection.
 * @internal
 */
export function _getRegistryFieldName(target: any): string | undefined {
  return target[Symbol.metadata]?.[REGISTRY_FIELD_NAME];
}

/**
 * Gets the field name for event injection.
 * @internal
 */
export function _getEventFieldName(target: any): string | undefined {
  return target[Symbol.metadata]?.[EVENT_FIELD_NAME];
}

/**
 * Gets the field name for key injection.
 * @internal
 */
export function _getKeyFieldName(target: any): string | undefined {
  return target[Symbol.metadata]?.[KEY_FIELD_NAME];
}

/**
 * Gets the field name for parameter injection.
 * @internal
 */
export function _getParametersFieldName(target: any): string | undefined {
  return target[Symbol.metadata]?.[OPTIONS_FIELD_NAME];
}
