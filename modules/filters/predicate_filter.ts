import type { Filter, ShortCircuit } from './filter.ts'

/**
 * A test that decides if a phase of the wrapped filter runs. It can be a constant.
 */
export type FilterPredicate<Args extends unknown[]> = boolean | ((...args: Args) => boolean | Promise<boolean>)

/**
 * The predicates of a {@link PredicateFilter}. A phase that has no predicate uses `when`, and when there is no
 * `when`, the phase always runs.
 *
 * @template Event - The event type
 * @template Result - The result type
 * @template Context - The context type
 */
export interface PredicateFilterOptions<Event, Result, Context> {
  /**
   * The default predicate for all phases. It gets the event and the context.
   */
  readonly when?: FilterPredicate<[event: Event, context: Context]>

  /**
   * Decides if `before` of the wrapped filter runs. When it does not run, the event goes on unchanged.
   */
  readonly before?: FilterPredicate<[event: Event, context: Context]>

  /**
   * Decides if `success` of the wrapped filter runs. When it does not run, the result goes back unchanged.
   */
  readonly success?: FilterPredicate<[event: Event, result: Result, context: Context]>

  /**
   * Decides if `failure` of the wrapped filter runs. When it does not run, the error goes on unchanged.
   */
  readonly failure?: FilterPredicate<[event: Event, error: unknown, context: Context]>
}

async function test<Args extends unknown[]>(
  predicate: FilterPredicate<Args> | undefined,
  args: Args,
): Promise<boolean> {
  if (predicate === undefined) {
    return true
  }
  return typeof predicate === 'boolean' ? predicate : await predicate(...args)
}

/**
 * Runs the phases of another filter only when their predicates are true. Use it to apply a filter to some events
 * only, for example to skip an auth filter for a health check.
 *
 * The wrapped filter must not change the event or result type, because a phase that does not run passes the value
 * on unchanged.
 *
 * @example
 * ```typescript
 * const auth = new PredicateFilter(authFilter, { when: (request) => request.path !== 'health' })
 * ```
 *
 * @template Event - The event type
 * @template Result - The result type
 * @template Context - The context type
 */
export class PredicateFilter<Event, Result, Context> implements Filter<Event, Result, Context> {
  readonly #filter: Filter<Event, Result, Context>
  readonly #options: PredicateFilterOptions<Event, Result, Context>

  /**
   * @param filter - The filter to wrap
   * @param options - The predicates. Without predicates, every phase runs.
   */
  constructor(filter: Filter<Event, Result, Context>, options: PredicateFilterOptions<Event, Result, Context> = {}) {
    this.#filter = filter
    this.#options = options
  }

  async before(event: Event, context: Context): Promise<Event | ShortCircuit<Result>> {
    if (
      this.#filter.before === undefined ||
      !(await test(this.#options.before ?? this.#options.when, [event, context]))
    ) {
      return event
    }
    return await this.#filter.before(event, context)
  }

  async success(event: Event, result: Result, context: Context): Promise<Result> {
    const predicate = this.#options.success ?? this.#whenFor<[Event, Result, Context]>()
    if (this.#filter.success === undefined || !(await test(predicate, [event, result, context]))) {
      return result
    }
    return await this.#filter.success(event, result, context)
  }

  async failure(event: Event, error: unknown, context: Context): Promise<Result> {
    const predicate = this.#options.failure ?? this.#whenFor<[Event, unknown, Context]>()
    if (this.#filter.failure === undefined || !(await test(predicate, [event, error, context]))) {
      throw error
    }
    return await this.#filter.failure(event, error, context)
  }

  /**
   * Adapts `when`, which gets the event and the context, to a phase that also gets a result or an error.
   */
  #whenFor<Args extends [Event, unknown, Context]>(): FilterPredicate<Args> | undefined {
    const when = this.#options.when
    if (when === undefined || typeof when === 'boolean') {
      return when
    }
    return (event, _value, context) => when(event, context)
  }
}
