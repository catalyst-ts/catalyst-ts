import { ExecuteFn, Filter, FilterChain, FilterTarget } from './filter.ts'
import { RouterConfig, RouterTarget } from './router.ts'

/**
 * Default implementation of the FilterChain interface.
 */
export class DefaultFilterChain<E, R, C> implements FilterChain<E, R, C> {
  private filters: Filter<E, R, C>[] = []
  private target?: ExecuteFn<E, R, C>

  /**
   * Add a filter to the end of the chain.
   */
  addFilter(filter: Filter<E, R, C>): void {
    this.filters.push(filter)
  }

  /**
   * Remove a filter from the chain.
   */
  removeFilter(filter: Filter<E, R, C>): void {
    const index = this.filters.indexOf(filter)
    if (index !== -1) {
      this.filters.splice(index, 1)
    }
  }

  /**
   * Set the target for this filter chain.
   */
  setTarget(target: ExecuteFn<E, R, C> | FilterTarget<E, R, C>): void {
    if (typeof target === 'function') {
      this.target = target
    } else {
      this.target = target.execute.bind(target)
    }
  }

  /**
   * Execute the filter chain with the given event and context.
   */
  async execute(event: E, context: C): Promise<R> {
    if (!this.target) {
      throw new Error('No target set for filter chain')
    }

    let currentEvent = event
    try {
      // Execute 'before' filters
      for (const filter of this.filters) {
        if (filter.before) {
          currentEvent = await filter.before(currentEvent, context)
        }
      }

      // Execute the target operation
      const result = await this.target(currentEvent, context)

      // Execute 'success' filters in reverse order
      let currentResult = result
      for (let i = this.filters.length - 1; i >= 0; i--) {
        const filter = this.filters[i]
        if (filter.success) {
          currentResult = await filter.success(
            currentEvent,
            currentResult,
            context,
          )
        }
      }

      return currentResult
    } catch (error) {
      // Execute 'failure' filters in reverse order
      let currentError = error
      for (let i = this.filters.length - 1; i >= 0; i--) {
        const filter = this.filters[i]
        try {
          // Attempt to recover from the error
          const result = await filter.failure(
            currentEvent,
            currentError,
            context,
          )
          // If we get here, the filter handled the error and returned a valid result
          return result
        } catch (e) {
          // Update the error for the next filter
          currentError = e
        }
      }
      // If we get here, no filter could handle the error
      throw currentError
    }
  }
}

/**
 * Create a new filter chain instance.
 */
export function createFilterChain<E, R, C>(): FilterChain<E, R, C> {
  return new DefaultFilterChain<E, R, C>()
}

/**
 * Create a new router target instance.
 */
export function createRouter<E, R, C>(config: RouterConfig<E, R, C>): RouterTarget<E, R, C> {
  return new RouterTarget<E, R, C>(config)
}
