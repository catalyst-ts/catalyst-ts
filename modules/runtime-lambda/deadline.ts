import type { Context } from 'aws-lambda'

/** The default time before the Lambda timeout at which the signal of an event aborts: 500 ms. */
export const DEFAULT_DEADLINE_MARGIN_MS = 500

/**
 * The option of the Lambda handlers for the signal of each event.
 */
export interface DeadlineOptions {
  /**
   * The time before the Lambda timeout at which the signal of the event aborts, in milliseconds. In that time the
   * handler logs, audits and answers after a call that the signal stopped. The default is
   * {@link DEFAULT_DEADLINE_MARGIN_MS}.
   */
  readonly deadlineMarginMs?: number
}

/**
 * Returns a signal that aborts `marginMs` before the Lambda timeout of the invocation, or at once when less time is
 * left. The Lambda handlers give it to the event scope, so `activeSignal()` of `@catalyst-ts/async-context` returns
 * it.
 *
 * @param context - The Lambda context
 * @param marginMs - The time before the timeout, in milliseconds
 * @returns The signal, or undefined when the context has no `getRemainingTimeInMillis` (for example in a test)
 */
export function deadlineSignal(
  context: Pick<Context, 'getRemainingTimeInMillis'>,
  marginMs: number = DEFAULT_DEADLINE_MARGIN_MS,
): AbortSignal | undefined {
  if (typeof context.getRemainingTimeInMillis !== 'function') {
    return undefined
  }
  return AbortSignal.timeout(Math.max(0, context.getRemainingTimeInMillis() - marginMs))
}
