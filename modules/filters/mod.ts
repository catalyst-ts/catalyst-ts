/**
 * @module filter
 *
 * A flexible and type-safe filter chain implementation for processing events through a series of filters
 * before reaching a target, with support for error handling and type transformations.
 *
 * Key features:
 * - One filter primitive: `around(event, context, next)`. The filter code stays on the call stack while the rest
 *   of the chain runs, so it can set an async context (a span, a transaction, a timeout) for it
 * - A plain function `(event, context, next) => result` is also a filter (`FilterFn`)
 * - `phaseFilter()` for filters with `before`, `success` and `failure` handlers
 * - Type-safe filter chains with support for type transformations
 * - Error handling with recovery options, and the position of the failed filter
 * - Builder pattern for easy chain construction
 *
 * Basic usage:
 * ```typescript
 * interface MyEvent { data: string }
 * interface MyResult { processed: boolean }
 * interface MyContext { userId: string }
 *
 * // A filter that wraps the rest of the chain
 * const timing: Filter<MyEvent, MyResult, MyContext> = {
 *   async around(event, context, next) {
 *     const start = Date.now()
 *     try {
 *       return await next(event)
 *     } finally {
 *       console.log('took', Date.now() - start)
 *     }
 *   },
 * }
 *
 * // A filter in the phase form
 * const validate = phaseFilter<MyEvent, MyResult, MyContext>({
 *   before: async (event) => {
 *     if (event.data === '') throw new Error('No data')
 *     return event
 *   },
 * })
 *
 * const chain = new DefaultFilterChainBuilder<MyEvent, MyResult, MyContext>()
 *   .addFilter(timing)
 *   .addFilter(validate)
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
 * // Transform string to number for the rest of the chain
 * const transformFilter: Filter<StringEvent, BooleanResult, Context, NumberEvent, BooleanResult> = {
 *   around: (event, context, next) => next({ value: event.text.length }),
 * }
 * ```
 *
 * Error Handling:
 * ```typescript
 * const errorHandler = phaseFilter<Event, Result, Context>({
 *   failure: async (event, error, context) => {
 *     if (unwrap(error) instanceof ValidationError) {
 *       return { success: false }
 *     }
 *     throw error
 *   },
 * })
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
  FilterFn,
  FilterChain,
  FilterChainBuilder,
  NextFn,
  PhaseHandlers,
  ShortCircuit,
} from './filter.ts'

export {
  asFilter,
  DefaultFilterChain,
  DefaultFilterChainBuilder,
  FilterChainConfigError,
  FilterChainError,
  FilterOperationError,
  isShortCircuit,
  phaseFilter,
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
