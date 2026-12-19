/**
 * @module filter
 *
 * A flexible and type-safe filter chain implementation for processing events through a series of filters
 * before reaching a target, with support for error handling and type transformations.
 *
 * Key features:
 * - Type-safe filter chains with support for type transformations
 * - Flexible error handling with recovery options
 * - Builder pattern for easy chain construction
 * - Comprehensive error context and phase tracking
 *
 * Basic usage:
 * ```typescript
 * // Define your event, result and context types
 * interface MyEvent { data: string }
 * interface MyResult { processed: boolean }
 * interface MyContext { userId: string }
 *
 * // Create a filter
 * const myFilter: Filter<MyEvent, MyResult, MyContext> = {
 *   before: async (event, context) => {
 *     // Transform or validate event
 *     return event
 *   },
 *   success: async (event, result, context) => {
 *     // Transform or process result
 *     return result
 *   },
 *   failure: async (event, error, context) => {
 *     // Handle or transform error
 *     throw error
 *   }
 * }
 *
 * // Create and execute a chain
 * const chain = new DefaultFilterChainBuilder<MyEvent, MyResult, MyContext>()
 *   .addFilter(myFilter)
 *   .setTarget(async (event, context) => ({ processed: true }))
 *   .build()
 *
 * const result = await chain.execute({ data: "test" }, { userId: "123" })
 * ```
 *
 * Type Transformation:
 * ```typescript
 * interface StringEvent { text: string }
 * interface NumberEvent { value: number }
 * interface BooleanResult { success: boolean }
 *
 * // Transform string to number in before handler
 * const transformFilter: Filter<StringEvent, BooleanResult, Context, NumberEvent, BooleanResult> = {
 *   before: async (event) => ({ value: event.text.length }),
 *   success: async (event, result) => result
 * }
 * ```
 *
 * Error Handling:
 * ```typescript
 * const errorHandler: Filter<Event, Result, Context> = {
 *   failure: async (event, error, context) => {
 *     if (error instanceof ValidationError) {
 *       return { success: false }
 *     }
 *     throw error
 *   }
 * }
 * ```
 *
 * @see {@link Filter} for the filter interface
 * @see {@link FilterChain} for the chain interface
 * @see {@link FilterChainBuilder} for the builder interface
 */

import type { FilterChainBuilder } from './filter.ts'
import { DefaultFilterChainBuilder } from './filter.ts'

export type {
  ExecuteFn,
  ExecuteTarget,
  Filter,
  FilterChain,
  FilterChainBuilder,
  FilterPhase,
  ShortCircuit,
} from './filter.ts'

export {
  DefaultFilterChain,
  DefaultFilterChainBuilder,
  FilterChainConfigError,
  FilterChainError,
  FilterOperationError,
  isShortCircuit,
  shortCircuit,
  TargetExecutionError,
  unwrap,
} from './filter.ts'

export type { FilterPredicate, PredicateFilterOptions } from './predicate_filter.ts'
export { PredicateFilter } from './predicate_filter.ts'

export type { CalculateRouteFn, ContentBasedRouterOptions } from './content_based_router.ts'
export { ContentBasedRouter, RouteCalculationError } from './content_based_router.ts'

export type {
  DynamicRouterOptions,
  ResolvedTarget,
  ResolveTargetFn,
  Route,
  RouterCacheOptions,
} from './dynamic_router.ts'
export { DynamicRouter, RouteResolutionError } from './dynamic_router.ts'

export type { RegistryResolverOptions, TargetRegistry } from './registry_resolver.ts'
export { registryResolver } from './registry_resolver.ts'

export { getErrorRoute } from './route_errors.ts'

export type { ScopeCleanupFilterOptions, ScopedRegistry } from './scope_cleanup_filter.ts'
export { ScopeCleanupFilter } from './scope_cleanup_filter.ts'

export type { LoggingFilterOptions } from './logging_filter.ts'
export { LoggingFilter } from './logging_filter.ts'

/**
 * Creates a new filter chain builder.
 *
 * @returns A new filter chain builder instance
 */
export function createFilterChainBuilder<Event = unknown, Result = unknown, Context = unknown>(): FilterChainBuilder<
  Event,
  Result,
  Context
> {
  return new DefaultFilterChainBuilder()
}
