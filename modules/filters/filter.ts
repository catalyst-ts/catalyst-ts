export interface Filter<Event, Result, Context, TargetEvent = Event, TargetResult = Result> {
  before?(event: Event, context: Context): Promise<TargetEvent>
  success?(event: Event, result: TargetResult, context: Context): Promise<Result>
  failure(event: Event, error: unknown, context: Context): Promise<Result>
}

export type ExecuteFn<E, R, C> = (event: E, context: C) => Promise<R>

export interface FilterTarget<E, R, C> {
  execute: ExecuteFn<E, R, C>
}

export interface FilterChainBuilder<
  Event = unknown,
  Result = unknown,
  Context = unknown,
  TargetEvent = Event,
  TargetResult = Result,
> {
  addFilter<EventNext, ResultNext>(
    filter: Filter<TargetEvent, TargetResult, Context, EventNext, ResultNext>,
  ): FilterChainBuilder<Event, Result, Context, EventNext, ResultNext>
  setTarget(
    target: ExecuteFn<TargetEvent, TargetResult, Context> | FilterTarget<TargetEvent, TargetResult, Context>,
  ): FilterChainBuilder<Event, Result, Context, TargetEvent, TargetResult>
  build(): FilterChain<Event, Result, Context>
}

export interface FilterChain<Event, Result, Context> {
  execute(event: Event, context: Context): Promise<Result>
}

/**
 * Default implementation of the FilterChain that supports type transformation.
 */
export class DefaultFilterChain<Event, Result, Context> implements FilterChain<Event, Result, Context> {
  constructor(
    private readonly filters: Filter<unknown, unknown, Context, unknown, unknown>[],
    private readonly target?: ExecuteFn<unknown, unknown, Context>,
  ) {}

  async execute(event: Event, context: Context): Promise<Result> {
    if (this.filters.length === 0) {
      throw new Error('No filters in chain')
    }
    if (this.target === undefined) {
      throw new Error('No target in chain')
    }

    const events: unknown[] = [event]
    const results: unknown[] = [undefined]
    let error: unknown | undefined

    // Step forward through the before filters
    let depth = 0
    for (; depth < this.filters.length; depth++) {
      const filter = this.filters[depth]
      let forward: unknown = events[depth]
      try {
        if (filter.before !== undefined) {
          forward = await filter.before(events[depth], context)
        }
      } catch (e: unknown) {
        error = e
      }
      events[depth + 1] = forward
      results[depth + 1] = undefined
      if (error) {
        break
      }
    }

    // Execute the target if there was no error during the before filters
    if (error === undefined) {
      try {
        results[depth + 1] = await this.target(events[depth + 1], context)
      } catch (e: unknown) {
        error = e
      }
    }

    // Step backward through the after filters
    for (; depth >= 0; depth--) {
      const filter = this.filters[depth]
      let backward: unknown = results[depth + 1]
      try {
        if (error === undefined && filter.success !== undefined) {
          backward = await filter.success(events[depth], results[depth + 1], context)
          error = undefined
        }
        if (error !== undefined && filter.failure !== undefined) {
          backward = await filter.failure(events[depth], error, context)
          error = undefined
        }
      } catch (e: unknown) {
        error = e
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
 * Default implementation of the FilterChainBuilder.
 */
export class DefaultFilterChainBuilder<
  Event = unknown,
  Result = unknown,
  Context = unknown,
  TargetEvent = Event,
  TargetResult = Result,
> implements FilterChainBuilder<Event, Result, Context, TargetEvent, TargetResult> {
  private filters: Filter<unknown, unknown, Context, unknown, unknown>[] = []
  private target?: ExecuteFn<unknown, unknown, Context>

  addFilter<EventNext, ResultNext>(
    filter: Filter<TargetEvent, TargetResult, Context, EventNext, ResultNext>,
  ): FilterChainBuilder<Event, Result, Context, EventNext, ResultNext> {
    this.filters.push(filter as Filter<unknown, unknown, Context, unknown, unknown>)
    return this as any
  }

  setTarget(
    target: ExecuteFn<TargetEvent, TargetResult, Context> | FilterTarget<TargetEvent, TargetResult, Context>,
  ): FilterChainBuilder<Event, Result, Context, TargetEvent, TargetResult> {
    if (typeof target === 'function') {
      this.target = target as ExecuteFn<unknown, unknown, Context>
    } else {
      this.target = target.execute.bind(target) as ExecuteFn<unknown, unknown, Context>
    }
    return this
  }

  build(): FilterChain<Event, Result, Context> {
    return new DefaultFilterChain(this.filters, this.target)
  }
}

/**
 * Create a new filter chain builder.
 */
export function createFilterChainBuilder<
  Event = unknown,
  Result = unknown,
  Context = unknown,
>(): FilterChainBuilder<Event, Result, Context> {
  return new DefaultFilterChainBuilder()
}

// Example usage
interface E1 {
  e1: number
}

interface E2 {
  e2: number
}

interface E3 {
  e3: number
}

interface R1 {
  r1: number
}

interface R2 {
  r2: number
}

interface R3 {
  r3: number
}

const f1: Filter<E1, R1, unknown, E2, R2> = {
  before: async (event) => {
    return {
      e2: event.e1,
    }
  },
  success: async (event, result) => {
    return {
      r1: result.r2,
    }
  },
  failure: async (event, error) => {
    throw error
  },
}

const f2: Filter<E2, R2, unknown, E3, R3> = {
  before: async (event) => {
    return {
      e3: event.e2,
    }
  },
  success: async (event, result) => {
    return {
      r2: result.r3,
    }
  },
  failure: async (event, error) => {
    throw error
  },
}

// Example target function
const target: ExecuteFn<E3, R3, unknown> = async (event) => {
  return {
    r3: event.e3,
  }
}

const b1: FilterChainBuilder<E1, R1> = createFilterChainBuilder<E1, R1>()

const b2 = b1.addFilter(f1).addFilter(f2).setTarget(target)
