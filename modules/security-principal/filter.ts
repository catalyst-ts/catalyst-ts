/**
 * A filter that applies a login policy. It needs `@catalyst-ts/filters`.
 *
 * @module
 */
import { type Filter, type ShortCircuit, shortCircuit } from '@catalyst-ts/filters'

import type { LoginPolicy } from './policy.ts'
import type { SecurityPrincipal } from './types.ts'

/**
 * Options for {@link LoginPolicyFilter}.
 */
export interface LoginPolicyFilterOptions<Event, Result, Context> {
  /** The policy to apply. */
  readonly policy: LoginPolicy
  /** Gives the principal of an event, or undefined when the event is not authenticated. */
  readonly principal: (event: Event, context: Context) => SecurityPrincipal | undefined
  /**
   * Gives the result when the policy refuses the principal, for example a 401 or 403 response. The chain stops
   * with this result, and the outer filters see it in their success handlers. To throw an error instead, throw
   * it here.
   */
  readonly reject: (
    event: Event,
    context: Context,
    principal: SecurityPrincipal | undefined,
  ) => Result | Promise<Result>
}

/**
 * A filter that stops the chain when a login policy refuses the principal of the event.
 *
 * @example
 * ```typescript
 * const loginPolicy = new LoginPolicyFilter<HttpApiRequest, HttpApiResponse, Context>({
 *   policy: allOf(requireAuthenticated, requireAnyRole('admin', 'support')),
 *   principal: (request) => request.principal,
 *   reject: (request, context, principal) =>
 *     HttpApiResponse.of({ statusCode: principal === undefined ? 401 : 403 }),
 * })
 * ```
 */
export class LoginPolicyFilter<Event, Result, Context> implements Filter<Event, Result, Context> {
  readonly #options: LoginPolicyFilterOptions<Event, Result, Context>

  constructor(options: LoginPolicyFilterOptions<Event, Result, Context>) {
    this.#options = options
  }

  async before(event: Event, context: Context): Promise<Event | ShortCircuit<Result>> {
    const principal = this.#options.principal(event, context)
    if (await this.#options.policy(principal)) {
      return event
    }
    return shortCircuit(await this.#options.reject(event, context, principal))
  }
}
