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
 * - `createPhaseFilter()` for filters with `before`, `success` and `failure` handlers
 * - Type-safe filter chains with support for type transformations
 * - Error handling with recovery options, and the position of the failed filter
 * - `createFilterChain()`: add the filters with `use` and end with the target with `to`; the types follow each filter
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
 * const validate = createPhaseFilter<MyEvent, MyResult, MyContext>({
 *   before: async (event) => {
 *     if (event.data === '') throw new Error('No data')
 *     return event
 *   },
 * })
 *
 * const chain = createFilterChain<MyEvent, MyResult, MyContext>()
 *   .use(timing)
 *   .use(validate)
 *   .to(async (event, context) => ({ processed: true }))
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
 * const errorHandler = createPhaseFilter<Event, Result, Context>({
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
 * @see {@link createFilterChain} to make a chain
 */

export type { CalculateRouteFn, ContentBasedRouterOptions } from './content_based_router.ts'
export { createContentBasedRouter, RouteCalculationError } from './content_based_router.ts'
export type {
  DynamicRouter,
  DynamicRouterOptions,
  ResolvedTarget,
  ResolveTargetFn,
  Route,
  RouterCacheOptions,
} from './dynamic_router.ts'
export { createDynamicRouter, RouteResolutionError } from './dynamic_router.ts'
export type {
  ExecuteFn,
  ExecuteTarget,
  Filter,
  FilterChain,
  FilterChainSteps,
  FilterChainTarget,
  FilterFn,
  NextFn,
  PhaseHandlers,
  ShortCircuit,
} from './filter.ts'
export {
  asFilter,
  createFilterChain,
  createPhaseFilter,
  FilterChainConfigError,
  FilterChainError,
  FilterOperationError,
  isShortCircuit,
  shortCircuit,
  TargetExecutionError,
  unwrap,
} from './filter.ts'
export type { LoggingFilterOptions } from './logging_filter.ts'
export { createLoggingFilter } from './logging_filter.ts'
export type { FilterPredicate, PredicateFilterOptions } from './predicate_filter.ts'
export { createPredicateFilter } from './predicate_filter.ts'
export type { RegistryResolverOptions, TargetRegistry } from './registry_resolver.ts'
export { createRegistryResolver } from './registry_resolver.ts'
export { getErrorRoute } from './route_errors.ts'
export type { ScopeCleanupFilterOptions, ScopedRegistry } from './scope_cleanup_filter.ts'
export { createScopeCleanupFilter } from './scope_cleanup_filter.ts'
export type {
  InferSchemaOutput,
  StandardSchemaIssue,
  StandardSchemaProps,
  StandardSchemaResult,
  StandardSchemaV1,
} from './schema.ts'
export { issuePointer, SchemaValidationError, validate } from './schema.ts'
