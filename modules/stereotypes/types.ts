import type { ComponentKey, Scope } from '@catalyst-ts/registry'

/**
 * Defines the different stereotypes that a class can have.
 */
export type Stereotype = 'Component' | 'Service' | 'Repository' | 'Controller'

/**
 * Defines the different stereotypes that a class can have.
 */
export const Stereotype = {
  /**
   * The most basic building block of the application.
   */
  Component: 'Component',

  /**
   * Encapsulates business logic and operations.
   */
  Service: 'Service',

  /**
   * Used for data access and persistence operations.
   */
  Repository: 'Repository',

  /**
   * Handles incoming requests and returns responses.
   */
  Controller: 'Controller',
} as const satisfies Record<string, Stereotype>

/**
 * Validates whether a given stereotype name meets the naming requirements.
 *
 * @param stereotype - The stereotype name to validate
 * @returns boolean - True if the stereotype name is valid
 * @description Valid stereotype names must:
 *  - Start with a letter [a-zA-Z]
 *  - Can contain:
 *    * Letters [a-zA-Z]
 *    * Numbers [0-9]
 *    * Special characters: plus (+), period (.), hyphen (-)
 */
export function isValidStereotypeKind(stereotype: Stereotype | string): boolean {
  if (typeof stereotype !== 'string') return true
  return /^[a-zA-Z][a-zA-Z0-9+.-]*$/.test(stereotype)
}

/**
 * A type that represents a stereotype or a string.
 * Custom stereotypes must follow the naming rules defined in isValidStereotypeKind.
 */
export type StereotypeKind = Stereotype | string

/**
 * Represents a unique identifier that can be either a string or a symbol.
 * Could be used in a registry system to identify and reference registered components.
 */
export type ComponentName = string | symbol

/**
 * Validates whether a given name meets the component naming requirements.
 *
 * @param name - The name to validate
 * @returns boolean - True if the name is either a symbol or matches the allowed pattern
 * @description Valid names must:
 *  - Start with a letter [a-zA-Z]
 *  - Can contain:
 *    * Letters [a-zA-Z]
 *    * Numbers [0-9]
 *    * Special characters: underscore (_), hyphen (-), forward slash (/), curly braces ({})
 */
export function isValidComponentName(name: string | symbol): boolean {
  if (typeof name === 'symbol') return true
  return /^[a-zA-Z][a-zA-Z0-9_\-/{}]*$/.test(name)
}

/**
 * Represents a namespace for a component.
 */
export type ComponentNamespace = string

/**
 * Validates whether a given namespace meets the component naming requirements.
 *
 * @param namespace - The namespace to validate
 * @returns boolean - True if the namespace matches package naming conventions
 * @description Valid namespaces must:
 *  - Be all lowercase
 *  - Be composed of segments separated by dots (e.g., 'com.example.project')
 *  - Each segment must:
 *    * Start with a letter [a-z]
 *    * Contain only letters [a-z], numbers [0-9], hyphens [-], or underscores
 *  - Cannot:
 *    * Start or end with a dot
 *    * Have consecutive dots
 *    * Be empty
 */
export function isValidComponentNamespace(namespace: string): boolean {
  // Return false for empty strings
  if (namespace.length === 0) return false

  // Check for invalid start/end dots and consecutive dots
  if (namespace.startsWith('.') || namespace.endsWith('.') || namespace.includes('..')) return false

  // Split into segments and validate each one
  const segments = namespace.split('.')

  return segments.every((segment) => {
    // Must start with a lowercase letter and contain only valid characters
    return /^[a-z][a-z0-9_-]*$/.test(segment)
  })
}

/**
 * Represents the details stored on a component class.
 *
 * @interface ComponentDetails
 * @property {StereotypeKind} stereotype - The kind of stereotype applied to the component
 * @property {ComponentName} name - The name of the component
 * @property {string} [namespace] - Optional namespace to prevent name collisions between components.
 *                                 Components with the same name but different namespaces are considered distinct.
 */
export interface ComponentDetails {
  readonly stereotype: StereotypeKind
  readonly name: ComponentName
  readonly namespace?: string
  readonly metadata?: Record<string | number | symbol, unknown>
  /**
   * The registry key, when it is not the default. See `componentKey()`.
   */
  readonly key?: ComponentKey
  /**
   * The registry scope. The default is Application.
   */
  readonly scope?: Scope
}

export type MappingPattern = string

/**
 * Validates whether a given pattern meets the mapping pattern requirements.
 *
 * @param pattern - The pattern to validate
 * @returns boolean - True if the pattern is valid
 * @description Valid patterns must:
 *  - Start with a letter [a-zA-Z]
 *  - Can contain:
 *    * Letters [a-zA-Z]
 *    * Numbers [0-9]
 *    * Special characters: periods(.), underscore (_), hyphen (-), forward slash (/)
 *  - Can contain parameter placeholders in curly braces {param}
 *  - Cannot:
 *    * Start or end with a dot, slash, or brace
 *    * Have consecutive dots or slashes
 *    * Have unmatched braces
 *    * Have empty braces {}
 *    * Contain any other special characters
 */
export function isValidMappingPattern(pattern: string): boolean {
  // Check for empty string or whitespace
  if (pattern === undefined || pattern.trim().length === 0) return false

  // Check for empty or unmatched braces
  const openBraces = pattern.match(/{/g)?.length ?? 0
  const closeBraces = pattern.match(/}/g)?.length ?? 0
  if (openBraces !== closeBraces) return false
  if (pattern.includes('{}')) return false

  // Check for consecutive dots or slashes
  if (pattern.includes('..') || pattern.includes('//')) return false

  // Must start with a letter and only contain valid characters
  // A '+' is allowed only at the end of a parameter name, for a greedy parameter such as '{path+}'
  if (/\+(?!})/.test(pattern) || pattern.includes('{+')) return false

  return /^[a-zA-Z]([a-zA-Z0-9_\-/.{}+]*[a-zA-Z0-9_\-}])?$/.test(pattern)
}

/**
 * Represents the details stored on a component method.
 *
 * @interface MappingDetails
 * @property {string} pattern - The pattern to match against the request path
 */
export interface MappingDetails {
  readonly pattern: string
  readonly metadata?: Record<string | number | symbol, unknown>
}
