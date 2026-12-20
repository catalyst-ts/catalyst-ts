const SHORT_CIRCUIT = Symbol('@catalyst-ts/filters.filter.SHORT_CIRCUIT')

/**
 * The value that the `before` handler of a {@link createPhaseFilter} returns to stop the chain early with a result.
 * Make it with {@link shortCircuit}.
 *
 * @template Result - The result type of the filter that stops the chain
 */
export interface ShortCircuit<Result> {
  readonly [SHORT_CIRCUIT]: true
  readonly result: Result
}

/**
 * Stops the chain early with a result. Return it from the `before` handler of a {@link createPhaseFilter}.
 *
 * @example
 * ```typescript
 * const auth = createPhaseFilter<Request, Response, Context>({
 *   before: async (request) => (isAllowed(request) ? request : shortCircuit(Response.forbidden())),
 * })
 * ```
 *
 * @param result - The result of the filter that stops the chain
 * @returns The value to return from `before`
 */
export function shortCircuit<Result>(result: Result): ShortCircuit<Result> {
  return Object.freeze({ [SHORT_CIRCUIT]: true as const, result })
}

/**
 * Returns true when the value is a short circuit from {@link shortCircuit}.
 */
export function isShortCircuit(value: unknown): value is ShortCircuit<unknown> {
  return typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[SHORT_CIRCUIT] === true
}

/**
 * Runs the rest of the chain, the next filters and the target, with an event. A filter calls it at most once, and
 * only while its own `around` runs.
 *
 * `next` takes only the event: the chain gives the same context to all filters and to the target, and a filter
 * cannot replace it. To give data to the steps after it, a filter puts the data in the event (also with a new event
 * type), or in an async context.
 *
 * @template TargetEvent - The event type of the rest of the chain
 * @template TargetResult - The result type of the rest of the chain
 */
export type NextFn<TargetEvent, TargetResult> = (event: TargetEvent) => Promise<TargetResult>

/**
 * A step of a filter chain. It gets the event and a `next` function that runs the rest of the chain, and it gives
 * the result. So the code of the filter stays on the call stack while the next filters and the target run: it can
 * transform the event and the result, recover from errors, stop the chain, and set an async context (for example
 * an OpenTelemetry span, a transaction or a timeout) for everything after it.
 *
 * - Call `next(event)` once to go on. To stop the chain early, return a result without a call to `next`.
 * - When `next` rejects, it rejects with a {@link FilterChainError}. Use {@link unwrap} to get the original value.
 *   Rethrow that error unchanged to pass it on to the outer filters.
 * - An error from the code of the filter itself reaches the outer filters as a {@link FilterOperationError}.
 *
 * A plain function with the signature of `around` is also a filter: see {@link FilterFn}. For a filter with separate
 * `before`, `success` and `failure` handlers, use {@link createPhaseFilter}.
 *
 * @example
 * ```typescript
 * const timing: Filter<Request, Response, Context> = {
 *   async around(request, context, next) {
 *     const start = Date.now()
 *     try {
 *       return await next(request)
 *     } finally {
 *       context.metrics.record(Date.now() - start)
 *     }
 *   },
 * }
 * ```
 *
 * @template Event - The input event type for this filter
 * @template Result - The result type this filter produces
 * @template Context - The context type shared across the filter chain
 * @template TargetEvent - The event type that this filter gives to the next filter (defaults to Event)
 * @template TargetResult - The result type that this filter gets from the next filter (defaults to Result)
 */
export interface Filter<Event, Result, Context, TargetEvent = Event, TargetResult = Result> {
  /**
   * Runs this step of the chain.
   *
   * @param event - The input event
   * @param context - The context object of the chain
   * @param next - Runs the rest of the chain
   * @returns The result
   */
  around(event: Event, context: Context, next: NextFn<TargetEvent, TargetResult>): Promise<Result>
}

/**
 * A filter as a plain function: the same as the `around` method of a {@link Filter}. The chain and
 * {@link PredicateFilter} accept it where they accept a filter.
 *
 * @example
 * ```typescript
 * const timing: FilterFn<Request, Response, Context> = async (request, context, next) => {
 *   const start = Date.now()
 *   try {
 *     return await next(request)
 *   } finally {
 *     context.metrics.record(Date.now() - start)
 *   }
 * }
 * ```
 *
 * @template Event - The input event type for this filter
 * @template Result - The result type this filter produces
 * @template Context - The context type shared across the filter chain
 * @template TargetEvent - The event type that this filter gives to the next filter (defaults to Event)
 * @template TargetResult - The result type that this filter gets from the next filter (defaults to Result)
 */
export type FilterFn<Event, Result, Context, TargetEvent = Event, TargetResult = Result> = (
  event: Event,
  context: Context,
  next: NextFn<TargetEvent, TargetResult>,
) => Promise<Result>

/**
 * Returns the filter of a {@link FilterFn} or of a {@link Filter}. A filter object is returned as it is.
 *
 * @param filter - The filter function or object
 * @returns The filter object
 * @throws {FilterChainConfigError} When the value is not a function and has no `around` method
 */
export function asFilter<Event, Result, Context, TargetEvent = Event, TargetResult = Result>(
  filter:
    | Filter<Event, Result, Context, TargetEvent, TargetResult>
    | FilterFn<Event, Result, Context, TargetEvent, TargetResult>,
): Filter<Event, Result, Context, TargetEvent, TargetResult> {
  if (typeof filter === 'function') {
    return { around: filter }
  }
  if (typeof (filter as { around?: unknown } | undefined)?.around !== 'function') {
    throw new FilterChainConfigError(
      'A filter needs an around method. Use createPhaseFilter() for before, success and failure handlers',
    )
  }
  return filter
}

/**
 * The handlers of a filter in the phase form. Make the filter with {@link createPhaseFilter}. Each handler is optional.
 *
 * @template Event - The input event type for this filter
 * @template Result - The result type this filter produces
 * @template Context - The context type shared across the filter chain
 * @template TargetEvent - The event type that this filter gives to the next filter (defaults to Event)
 * @template TargetResult - The result type that this filter gets from the next filter (defaults to Result)
 */
export interface PhaseHandlers<Event, Result, Context, TargetEvent = Event, TargetResult = Result> {
  /**
   * Transforms the event before the rest of the chain runs. To stop the chain early, return
   * {@link shortCircuit}(result), for example for an auth reject or a cache hit: then the rest of the chain and the
   * `success` handler of this filter do not run.
   */
  before?(event: Event, context: Context): Promise<TargetEvent | ShortCircuit<Result>>

  /**
   * Transforms the result after the rest of the chain succeeded.
   */
  success?(event: Event, result: TargetResult, context: Context): Promise<Result>

  /**
   * Handles an error of the rest of the chain. The error is a {@link FilterChainError}: use {@link unwrap} to get
   * the original value. Return a result to recover, or rethrow the error unchanged to pass it on. An error of the
   * `before` or `success` handler of the same filter does not come here.
   */
  failure?(event: Event, error: unknown, context: Context): Promise<Result>
}

/**
 * Makes a filter from `before`, `success` and `failure` handlers.
 *
 * @example
 * ```typescript
 * const auth = createPhaseFilter<Request, Response, Context>({
 *   before: async (request) => (isAllowed(request) ? request : shortCircuit(Response.forbidden())),
 * })
 * ```
 *
 * @param handlers - The handlers. A missing handler passes the value on unchanged.
 * @returns The filter
 */
export function createPhaseFilter<Event, Result, Context, TargetEvent = Event, TargetResult = Result>(
  handlers: PhaseHandlers<Event, Result, Context, TargetEvent, TargetResult>,
): Filter<Event, Result, Context, TargetEvent, TargetResult> {
  return {
    async around(event, context, next) {
      const forward = handlers.before === undefined ? event : await handlers.before(event, context)
      if (isShortCircuit(forward)) {
        return forward.result
      }
      let result: TargetResult
      try {
        result = await next(forward as TargetEvent)
      } catch (error: unknown) {
        if (handlers.failure === undefined) {
          throw error
        }
        return await handlers.failure(event, error, context)
      }
      return handlers.success === undefined
        ? (result as unknown as Result)
        : await handlers.success(event, result, context)
    },
  }
}

/**
 * The base class of the errors that a filter chain throws. The value that a filter or the target threw is the
 * `cause`. Use {@link unwrap} to get it.
 */
export abstract class FilterChainError extends Error {
  /** The position of the filter in the chain, from 0 for the outer filter. Undefined for the target. */
  readonly filterIndex?: number

  constructor(message: string, filterIndex?: number, cause?: unknown) {
    super(message, { cause })
    this.filterIndex = filterIndex
  }
}

/**
 * Error thrown when the filter chain configuration is invalid: the chain has no filters or no target, or a filter
 * has no `around` method.
 */
export class FilterChainConfigError extends FilterChainError {
  override readonly name = 'FilterChainConfigError'

  constructor(message: string) {
    super(message)
  }
}

/**
 * Error thrown when the code of a filter fails. An error that only passes through a filter from `next` is not
 * wrapped again.
 */
export class FilterOperationError extends FilterChainError {
  override readonly name = 'FilterOperationError'

  constructor(message: string, filterIndex: number, cause: unknown) {
    super(message, filterIndex, cause)
  }
}

/**
 * Error thrown when the target execution fails.
 */
export class TargetExecutionError extends FilterChainError {
  override readonly name = 'TargetExecutionError'

  constructor(message: string, cause: unknown) {
    super(message, undefined, cause)
  }
}

/**
 * Function type for executing an operation in the filter chain.
 * This can be either a target function or a filter's execute method.
 */
export type ExecuteFn<Event, Result, Context> = (event: Event, context: Context) => Promise<Result>

/**
 * Interface for objects that can be used as a target in the filter chain.
 * Provides an alternative to using a plain function as the target.
 */
export interface ExecuteTarget<Event, Result, Context> {
  execute: ExecuteFn<Event, Result, Context>
}

/**
 * Type for a target in a filter chain.
 * This can be either a target function or a filter's execute method.
 */
export type FilterChainTarget<Event, Result, Context> =
  ExecuteTarget<Event, Result, Context> | ExecuteFn<Event, Result, Context>

/**
 * The steps of a filter chain that is being made, from {@link createFilterChain}. Each {@link FilterChainSteps.use} adds
 * a filter and returns new steps, with the event and result types that the filter gives to the rest of the chain.
 * {@link FilterChainSteps.to} sets the target and returns the chain. The steps do not change: a step that is kept
 * and used again starts a new chain from that point.
 *
 * @template Event - The event type of the chain
 * @template Result - The result type of the chain
 * @template Context - The context type, the same for all filters and the target
 * @template TargetEvent - The event type that the next filter, or the target, gets
 * @template TargetResult - The result type that the next filter, or the target, gives
 */
export interface FilterChainSteps<
  Event = unknown,
  Result = unknown,
  Context = unknown,
  TargetEvent = Event,
  TargetResult = Result,
> {
  /**
   * Adds a filter. The filter runs after the filters added before it.
   *
   * @param filter - A {@link Filter} or a {@link FilterFn}
   * @returns New steps, with the event and result types of the rest of the chain after this filter
   */
  use<EventNext = TargetEvent, ResultNext = TargetResult>(
    filter:
      | Filter<TargetEvent, TargetResult, Context, EventNext, ResultNext>
      | FilterFn<TargetEvent, TargetResult, Context, EventNext, ResultNext>,
  ): FilterChainSteps<Event, Result, Context, EventNext, ResultNext>

  /**
   * Sets the target, which runs after the last filter, and returns the chain.
   *
   * @param target - A target function, or an object with an `execute` method
   * @returns The filter chain
   */
  to(target: FilterChainTarget<TargetEvent, TargetResult, Context>): FilterChain<Event, Result, Context>
}

/**
 * Interface for executing a filter chain.
 *
 * Type Parameters:
 * @template Event - The input event type
 * @template Result - The result type
 * @template Context - The context type
 */
export interface FilterChain<Event, Result, Context> {
  /**
   * Executes the filter chain with the given event and context. The first filter runs first, and each filter runs
   * the rest of the chain with `next`. The target runs last.
   *
   * @param event - The input event
   * @param context - The shared context
   * @returns A promise resolving to the final result
   * @throws {FilterChainError} If an unhandled error occurs
   */
  execute(event: Event, context: Context): Promise<Result>
}

const NO_ERROR = Symbol('no error')

/**
 * Default implementation of FilterChain that supports type transformation.
 */
export class DefaultFilterChain<Event, Result, Context> implements FilterChain<Event, Result, Context> {
  private readonly filters: readonly Filter<unknown, unknown, Context, unknown, unknown>[]
  private readonly target: FilterChainTarget<unknown, unknown, Context>

  /**
   * @param filters - The filters, in the order in which they run. A chain can have no filters.
   * @param target - The target
   * @throws {FilterChainConfigError} If the target is not a function or an object with an `execute` method
   */
  constructor(
    filters: readonly Filter<unknown, unknown, Context, unknown, unknown>[],
    target: FilterChainTarget<unknown, unknown, Context>,
  ) {
    if (
      typeof target !== 'function' &&
      (typeof target !== 'object' || target === null || typeof target.execute !== 'function')
    ) {
      throw new FilterChainConfigError('The target of a filter chain must be a function or have an execute method')
    }
    this.filters = [...filters]
    this.target = target
  }

  async execute(event: Event, context: Context): Promise<Result> {
    return (await this.run(0, event, context, this.target)) as Result
  }

  private async run(
    depth: number,
    event: unknown,
    context: Context,
    target: FilterChainTarget<unknown, unknown, Context>,
  ): Promise<unknown> {
    if (depth === this.filters.length) {
      try {
        return typeof target === 'function' ? await target(event, context) : await target.execute(event, context)
      } catch (e: unknown) {
        throw new TargetExecutionError('Target execution failed', e)
      }
    }

    let state: 'open' | 'called' | 'ended' = 'open'
    // The error that `next` rejected with: it goes on unchanged when the filter rethrows it
    let passed: unknown = NO_ERROR
    const next = async (forward: unknown): Promise<unknown> => {
      if (state !== 'open') {
        throw new Error(
          state === 'called'
            ? `Filter ${depth} called next more than once`
            : `Filter ${depth} called next after it ended`,
        )
      }
      state = 'called'
      try {
        return await this.run(depth + 1, forward, context, target)
      } catch (e: unknown) {
        passed = e
        throw e
      }
    }

    try {
      return await this.filters[depth].around(event, context, next)
    } catch (e: unknown) {
      if (e === passed) {
        throw e
      }
      throw new FilterOperationError(`Filter ${depth} failed`, depth, e)
    } finally {
      state = 'ended'
    }
  }
}

function steps<Event, Result, Context, TargetEvent, TargetResult>(
  filters: readonly Filter<unknown, unknown, Context, unknown, unknown>[],
): FilterChainSteps<Event, Result, Context, TargetEvent, TargetResult> {
  return {
    use<EventNext = TargetEvent, ResultNext = TargetResult>(
      filter:
        | Filter<TargetEvent, TargetResult, Context, EventNext, ResultNext>
        | FilterFn<TargetEvent, TargetResult, Context, EventNext, ResultNext>,
    ): FilterChainSteps<Event, Result, Context, EventNext, ResultNext> {
      return steps([...filters, asFilter(filter) as Filter<unknown, unknown, Context, unknown, unknown>])
    },
    to(target: FilterChainTarget<TargetEvent, TargetResult, Context>): FilterChain<Event, Result, Context> {
      return new DefaultFilterChain(filters, target as FilterChainTarget<unknown, unknown, Context>)
    },
  }
}

/**
 * Starts a filter chain. Add the filters with `use`, in the order in which they run, and end with the target with
 * `to`, which returns the chain. The types follow each filter: a filter that changes the event or the result type
 * gives the new type to the filters after it and to the target.
 *
 * @example
 * ```typescript
 * const chain = createFilterChain<HttpApiRequest, HttpApiResponse>()
 *   .use(createCorsFilter({ origins: ['https://shop.example.com'] }))
 *   .use(createErrorFilter())
 *   .to((request) => dispatcher.dispatch(request))
 * ```
 *
 * @template Event - The event type of the chain
 * @template Result - The result type of the chain
 * @template Context - The context type, the same for all filters and the target
 * @returns The first step of the chain
 */
export function createFilterChain<Event = unknown, Result = unknown, Context = unknown>(): FilterChainSteps<
  Event,
  Result,
  Context
> {
  return steps([])
}

/**
 * Returns the value that a filter or the target threw. A filter chain wraps that value in a
 * {@link FilterChainError} (`FilterOperationError` or `TargetExecutionError`), and a nested chain wraps it again.
 * This function follows the `cause` of those errors. Other values are returned as they are.
 *
 * @example
 * ```typescript
 * async around(request, context, next) {
 *   try {
 *     return await next(request)
 *   } catch (error) {
 *     if (unwrap(error) instanceof NotFoundError) {
 *       return Response.notFound()
 *     }
 *     throw error
 *   }
 * }
 * ```
 *
 * @param error - The value that a chain, `next` or a failure handler threw
 * @returns The original value
 */
export function unwrap(error: unknown): unknown {
  let current = error
  while (current instanceof FilterChainError) {
    current = current.cause
  }
  return current
}
