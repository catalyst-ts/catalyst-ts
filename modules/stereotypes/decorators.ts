const STEREOTYPE_METADATA = Symbol('@catalyst/stereotypes.decorators.STEREOTYPE_METADATA')

interface ClassDecoratorContext {
  kind: 'class'
  name: string | undefined
  metadata: Record<string | number | symbol, unknown>
  addInitializer: (initializer: () => void) => void
}

/**
 * Defines the different stereotypes that a class can have.
 * 
 * @enum {string}
 * @description
 * - Component: The most basic building block of the application.
 * - Service: Encapsulates business logic and operations.
 * - Repository: Used for data access and persistence operations.
 * - Controller: Handles incoming requests and returns responses.
 */
export enum Stereotype {
  Component = 'Component',
  Service = 'Service',
  Repository = 'Repository',
  Controller = 'Controller'
}

/**
 * Class decorator for marking a class as a Component.
 * Components are the most basic building blocks of the application.
 * 
 * @param stereotype Optional custom stereotype name. If not provided, defaults to Stereotype.Component.
 *                   Which allows for definition of custom stereotypes beyond the built-in ones.
 * @example
 * ```typescript
 * // Using default Component stereotype
 * @Component()
 * class BasicComponent {
 *   // ...
 * }
 * 
 * // Using custom stereotype
 * @Component('CustomFeature')
 * class CustomComponent {
 *   // ...
 * }
 * ```
 */
export function Component(stereotype?: string): any {
  return function (target: Function, context: ClassDecoratorContext): any {
    if (context.kind !== 'class') {
      throw new Error('@Component can only be used on classes')
    }
    context.metadata[STEREOTYPE_METADATA] = stereotype ?? Stereotype.Component
    return target
  }
}

/**
 * Class decorator for marking a class as a Service.
 * Services typically encapsulate business logic and operations.
 */
export function Service(): any {
  return function (target: Function, context: ClassDecoratorContext): any {
    if (context.kind !== 'class') {
      throw new Error('@Service can only be used on classes')
    }
    context.metadata[STEREOTYPE_METADATA] = Stereotype.Service
    return target
  }
}

/**
 * Class decorator for marking a class as a Repository.
 * Repositories are used for data access and persistence operations.
 */
export function Repository(): any {
  return function (target: Function, context: ClassDecoratorContext): any {
    if (context.kind !== 'class') {
      throw new Error('@Repository can only be used on classes')
    }
    context.metadata[STEREOTYPE_METADATA] = Stereotype.Repository
    return target
  }
}

/**
 * Class decorator for marking a class as a Controller.
 * Controllers handle incoming requests and return responses.
 */
export function Controller(): any {
  return function (target: Function, context: ClassDecoratorContext): any {
    if (context.kind !== 'class') {
      throw new Error('@Controller can only be used on classes')
    }
    context.metadata[STEREOTYPE_METADATA] = Stereotype.Controller
    return target
  }
}

/**
 * Helper function to get the stereotype of a class.
 * 
 * @param target The class to get the stereotype from
 * @returns The stereotype string or undefined if not found
 */
export function getStereotype(target: any): Stereotype | string | undefined {
  return target[Symbol.metadata]?.[STEREOTYPE_METADATA]
}
