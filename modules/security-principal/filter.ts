/**
 * A filter that applies a login policy, for a chain of `@catalyst-ts/filters`.
 *
 * @module
 */

import type { LoginPolicy } from './policy.ts'
import type { SecurityPrincipal } from './types.ts'

/**
 * The filter of {@link createLoginPolicyFilter}: a filter of `@catalyst-ts/filters` (give it to
 * `createFilterChain().use()`). This package declares the shape itself, so it does not depend on
 * `@catalyst-ts/filters`.
 */
export interface LoginPolicyFilter<Event, Result, Context> {
  around(event: Event, context: Context, next: (event: Event) => Promise<Result>): Promise<Result>
}

/**
 * Options for {@link createLoginPolicyFilter}.
 */
export interface LoginPolicyFilterOptions<Event, Result, Context> {
  /** The policy to apply. */
  readonly policy: LoginPolicy
  /** Gives the principal of an event, or undefined when the event is not authenticated. */
  readonly principal: (event: Event, context: Context) => SecurityPrincipal | undefined
  /**
   * Gives the result when the policy refuses the principal, for example a 401 or 403 response. The chain stops
   * with this result, and the outer filters get it from `next`. To throw an error instead, throw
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
 * const loginPolicy = createLoginPolicyFilter<HttpApiRequest, HttpApiResponse, Context>({
 *   policy: allOf(requireAuthenticated, requireAnyRole('admin', 'support')),
 *   principal: (request) => request.principal,
 *   reject: (request, context, principal) =>
 *     HttpApiResponse.of({ statusCode: principal === undefined ? 401 : 403 }),
 * })
 * ```
 */
export function createLoginPolicyFilter<Event, Result, Context>(
  options: LoginPolicyFilterOptions<Event, Result, Context>,
): LoginPolicyFilter<Event, Result, Context> {
  return new LoginPolicyFilterImpl(options)
}

class LoginPolicyFilterImpl<Event, Result, Context> implements LoginPolicyFilter<Event, Result, Context> {
  readonly #options: LoginPolicyFilterOptions<Event, Result, Context>

  constructor(options: LoginPolicyFilterOptions<Event, Result, Context>) {
    this.#options = options
  }

  async around(event: Event, context: Context, next: (event: Event) => Promise<Result>): Promise<Result> {
    const principal = this.#options.principal(event, context)
    if (await this.#options.policy(principal)) {
      return await next(event)
    }
    return await this.#options.reject(event, context, principal)
  }
}
