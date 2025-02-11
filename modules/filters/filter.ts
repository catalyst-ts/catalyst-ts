/**
 * A Filter represents a processing unit in a filter chain that can intercept and transform events
 * before they reach a target, and process or transform results after the target execution.
 *
 * Each filter can have three optional handlers:
 * - before: Transforms the event before target execution
 * - success: Transforms the result after successful target execution
 * - failure: Handles or transforms errors during execution
 *
 * Type Parameters:
 * @template Event - The input event type for this filter
 * @template Result - The result type this filter produces
 * @template Context - The context type shared across the filter chain
 * @template TargetEvent - The transformed event type passed to the next filter (defaults to Event)
 * @template TargetResult - The result type received from the next filter (defaults to Result)
 */
export interface Filter<Event, Result, Context, TargetEvent = Event, TargetResult = Result> {
  /**
   * The before handler transforms the input event before it reaches the target.
   * This is useful for:
   * - Input validation
   * - Event transformation
   * - Adding context or metadata
   * - Logging or monitoring
   *
   * @param event - The input event to transform
   * @param context - Shared context object for the entire filter chain
   * @returns A promise resolving to the transformed event
   */
  before?(event: Event, context: Context): Promise<TargetEvent>

  /**
   * The success handler processes the result after successful target execution.
   * This is useful for:
   * - Result transformation
   * - Post-processing
   * - Cleanup operations
   * - Metrics collection
   *
   * @param event - The original input event
   * @param result - The result from the target or previous filter
   * @param context - Shared context object for the entire filter chain
   * @returns A promise resolving to the transformed result
   */
  success?(event: Event, result: TargetResult, context: Context): Promise<Result>

  /**
   * The failure handler processes errors that occur during execution.
   * This is useful for:
   * - Error recovery
   * - Error transformation
   * - Fallback logic
   * - Error logging and monitoring
   *
   * @param event - The original input event
   * @param error - The error that occurred
   * @param context - Shared context object for the entire filter chain
   * @returns A promise resolving to a recovery result
   * @throws If the error cannot be handled, it should be rethrown
   */
  failure?(event: Event, error: unknown, context: Context): Promise<Result>
}

/**
 * Represents the phase of filter chain execution where an error occurred.
 * - before: Error occurred in a filter's before handler
 * - target: Error occurred in the target execution
 * - after: Error occurred in a filter's success or failure handler
 */
export type FilterPhase = 'before' | 'target' | 'after'

/**
 * Base error class for all filter chain errors.
 * Provides context about where in the chain the error occurred.
 */
abstract class FilterChainError extends Error {
  constructor(
    message: string,
    public readonly phase: FilterPhase,
    public readonly filterIndex?: number,
    cause?: unknown,
  ) {
    super(message, { cause })
  }
}

/**
 * Error thrown when the filter chain configuration is invalid.
 * This typically occurs when:
 * - No filters are added to the chain
 * - No target is set for the chain
 */
export class FilterChainConfigError extends FilterChainError {
  override readonly name = 'FilterChainConfigError'

  constructor(message: string) {
    super(message, 'before')
  }
}

/**
 * Error thrown when a filter operation fails.
 * This includes failures in:
 * - before handlers
 * - success handlers
 * - failure handlers
 */
export class FilterOperationError extends FilterChainError {
  override readonly name = 'FilterOperationError'

  constructor(
    message: string,
    phase: FilterPhase,
    filterIndex: number,
    cause: unknown,
  ) {
    super(message, phase, filterIndex, cause)
  }
}

/**
 * Error thrown when the target execution fails.
 */
export class TargetExecutionError extends FilterChainError {
  override readonly name = 'TargetExecutionError'

  constructor(message: string, cause: unknown) {
    super(message, 'target', undefined, cause)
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
  | ExecuteTarget<Event, Result, Context>
  | ExecuteFn<Event, Result, Context>

/**
 * Builder interface for constructing a filter chain.
 * Supports type-safe addition of filters and setting the target.
 *
 * Type Parameters:
 * @template Event - The input event type for the chain
 * @template Result - The final result type of the chain
 * @template Context - The context type shared across the chain
 * @template TargetEvent - The current event type in the chain
 * @template TargetResult - The current result type in the chain
 */
export interface FilterChainBuilder<
  Event = unknown,
  Result = unknown,
  Context = unknown,
  TargetEvent = Event,
  TargetResult = Result,
> {
  /**
   * Adds a filter to the chain.
   * The filter's types determine how the chain's type parameters are transformed.
   *
   * @param filter - The filter to add
   * @returns A new builder with updated type parameters
   */
  addFilter<EventNext, ResultNext>(
    filter: Filter<TargetEvent, TargetResult, Context, EventNext, ResultNext>,
  ): FilterChainBuilder<Event, Result, Context, EventNext, ResultNext>

  /**
   * Sets the target for the chain.
   * The target is the final operation that processes the transformed event.
   *
   * @param target - The target function or object
   * @returns The builder instance
   */
  setTarget(
    target: FilterChainTarget<TargetEvent, TargetResult, Context>,
  ): FilterChainBuilder<Event, Result, Context, TargetEvent, TargetResult>

  /**
   * Builds and returns the filter chain.
   *
   * @returns The constructed filter chain
   * @throws {FilterChainConfigError} If the chain configuration is invalid
   */
  build(): FilterChain<Event, Result, Context>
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
   * Executes the filter chain with the given event and context.
   *
   * The execution flow is:
   * 1. Forward pass through before handlers
   * 2. Target execution
   * 3. Backward pass through success handlers
   * 4. Error handling through failure handlers if needed
   *
   * @param event - The input event
   * @param context - The shared context
   * @returns A promise resolving to the final result
   * @throws {FilterChainError} If an unhandled error occurs
   */
  execute(event: Event, context: Context): Promise<Result>
}

/**
 * Default implementation of FilterChain that supports type transformation.
 * Implements the complete filter chain execution flow with error handling.
 */
export class DefaultFilterChain<Event, Result, Context> implements FilterChain<Event, Result, Context> {
  constructor(
    private readonly filters: Filter<unknown, unknown, Context, unknown, unknown>[],
    private readonly target?: FilterChainTarget<unknown, unknown, Context>,
  ) {}

  async execute(event: Event, context: Context): Promise<Result> {
    // Validate chain configuration
    if (this.filters.length === 0) {
      throw new FilterChainConfigError('No filters in chain')
    }
    if (this.target === undefined) {
      throw new FilterChainConfigError('No target in chain')
    }

    const events: unknown[] = [event]
    const results: unknown[] = [undefined]
    let error: FilterChainError | undefined

    // Step forward through the before filters
    let depth = 0
    for (; depth < this.filters.length; depth++) {
      const filter = this.filters[depth]
      console.log('before', depth, filter)
      let forward: unknown = events[depth]
      try {
        if (filter.before !== undefined) {
          forward = await filter.before(events[depth], context)
        }
      } catch (e: unknown) {
        console.log('before error', depth, e)
        error = new FilterOperationError(
          `Filter ${depth} before operation failed`,
          'before',
          depth,
          e,
        )
      }
      events[depth + 1] = forward
      results[depth + 1] = undefined
      if (error !== undefined) {
        break
      }
    }

    // Execute the target if there was no error during the before filters
    if (error === undefined) {
      try {
        if (typeof this.target === 'function') {
          results[depth] = await this.target(events[depth], context)
        } else {
          results[depth] = await this.target.execute(events[depth], context)
        }
        console.log('target', depth, results[depth])
      } catch (e: unknown) {
        console.log('target', depth, e)
        error = new TargetExecutionError(
          'Target execution failed',
          e,
        )
      }
      depth--
    }

    // Step backward through the after filters
    for (; depth >= 0; depth--) {
      const filter = this.filters[depth]
      console.log('after', depth, filter)
      let backward: unknown = results[depth + 1]
      if (error === undefined && filter.success !== undefined) {
        try {
          backward = await filter.success(events[depth], results[depth + 1], context)
          error = undefined
          console.log('success', depth, backward)
        } catch (e: unknown) {
          console.log('success error', depth, e)
          error = new FilterOperationError(
            `Filter ${depth} success operation failed`,
            'after',
            depth,
            e,
          )
        }
      } else if (error !== undefined && filter.failure !== undefined) {
        try {
          backward = await filter.failure(events[depth], error, context)
          error = undefined
          console.log('failure', depth, backward)
        } catch (e: unknown) {
          console.log('failure error', depth, e)
          if (e instanceof TargetExecutionError || e instanceof FilterOperationError) {
            throw e
          }
          error = new FilterOperationError(
            `Filter ${depth} failure handler failed`,
            'after',
            depth,
            e,
          )
        }
      }
      results[depth] = backward
    }

    if (error !== undefined) {
      throw error
    }
    return results[0] as Result
  }
}

/**
 * Default implementation of FilterChainBuilder.
 * Provides a fluent interface for constructing filter chains with type safety.
 */
export class DefaultFilterChainBuilder<
  Event = unknown,
  Result = unknown,
  Context = unknown,
  TargetEvent = Event,
  TargetResult = Result,
> implements FilterChainBuilder<Event, Result, Context, TargetEvent, TargetResult> {
  private filters: Filter<unknown, unknown, Context, unknown, unknown>[] = []
  private target?: FilterChainTarget<TargetEvent, TargetResult, Context>

  addFilter<EventNext, ResultNext>(
    filter: Filter<TargetEvent, TargetResult, Context, EventNext, ResultNext>,
  ): FilterChainBuilder<Event, Result, Context, EventNext, ResultNext> {
    this.filters.push(filter as Filter<unknown, unknown, Context, unknown, unknown>)
    // deno-lint-ignore no-explicit-any
    return this as any
  }

  setTarget(
    target: FilterChainTarget<TargetEvent, TargetResult, Context>,
  ): FilterChainBuilder<Event, Result, Context, TargetEvent, TargetResult> {
    this.target = target
    // deno-lint-ignore no-explicit-any
    return this as any
  }

  build(): FilterChain<Event, Result, Context> {
    return new DefaultFilterChain(this.filters, this.target as FilterChainTarget<unknown, unknown, Context>)
  }
}
