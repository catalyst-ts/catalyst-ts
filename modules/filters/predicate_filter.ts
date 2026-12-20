import { asFilter, type Filter, type FilterFn, type NextFn } from './filter.ts'

/**
 * A test that decides if the wrapped filter runs. It can be a constant.
 */
export type FilterPredicate<Args extends unknown[]> = boolean | ((...args: Args) => boolean | Promise<boolean>)

/**
 * The options of {@link createPredicateFilter}.
 *
 * @template Event - The event type
 * @template Context - The context type
 */
export interface PredicateFilterOptions<Event, Context> {
  /**
   * Decides if the wrapped filter runs for an event. It gets the event and the context. Without it, the filter
   * always runs.
   */
  readonly when?: FilterPredicate<[event: Event, context: Context]>
}

/**
 * Runs another filter only when a predicate is true. Use it to apply a filter to some events only, for example to
 * skip an auth filter for a health check. When the predicate is false, the event goes on to the rest of the chain
 * as if the wrapped filter was not there.
 *
 * The wrapped filter must not change the event or result type, because the event and the result go on unchanged
 * when it does not run.
 *
 * @example
 * ```typescript
 * const auth = createPredicateFilter(authFilter, { when: (request) => request.path !== 'health' })
 * ```
 *
 * @template Event - The event type
 * @template Result - The result type
 * @template Context - The context type
 */
export function createPredicateFilter<Event, Result, Context>(
  filter: Filter<Event, Result, Context> | FilterFn<Event, Result, Context>,
  options: PredicateFilterOptions<Event, Context> = {},
): Filter<Event, Result, Context> {
  return new PredicateFilterImpl(filter, options)
}

class PredicateFilterImpl<Event, Result, Context> implements Filter<Event, Result, Context> {
  readonly #filter: Filter<Event, Result, Context>
  readonly #when: FilterPredicate<[event: Event, context: Context]>

  /**
   * @param filter - The filter to wrap: a filter object or a filter function
   * @param options - The predicate. Without a predicate, the filter always runs.
   */
  constructor(
    filter: Filter<Event, Result, Context> | FilterFn<Event, Result, Context>,
    options: PredicateFilterOptions<Event, Context> = {},
  ) {
    this.#filter = asFilter(filter)
    this.#when = options.when ?? true
  }

  async around(event: Event, context: Context, next: NextFn<Event, Result>): Promise<Result> {
    const when = this.#when
    const runs = typeof when === 'boolean' ? when : await when(event, context)
    return runs ? await this.#filter.around(event, context, next) : await next(event)
  }
}
