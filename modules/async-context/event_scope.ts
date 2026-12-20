import { sharedContextVariable } from './variable.ts'

/**
 * What starts an event. Use `http`, `message` and `schedule`, or another value for another trigger.
 */
export type EventTrigger = 'http' | 'message' | 'schedule' | (string & {})

/**
 * The facts of one event (one HTTP request, one message delivery, one scheduled run) that code deep in a handler,
 * and library code, can read: logs, audit records and event-scoped components use them.
 *
 * It holds no principal and no business data. A handler gets those as arguments, so they are visible in the code.
 */
export interface EventScope {
  /** The id of the event: the request id, the message id or the id of the scheduled run. */
  readonly eventId: string
  /** What started the event. */
  readonly trigger: EventTrigger
  /**
   * The correlation id of the event: the `x-correlation-id` of a request (or its request id), or the `correlationId`
   * attribute of a message.
   */
  readonly correlationId?: string
  /**
   * Aborts when the event must stop: when the time of the runtime is almost over (the Lambda timeout), or when the
   * client has gone. Give it to the calls that can take long, for example `fetch(url, { signal: activeSignal() })`.
   */
  readonly signal?: AbortSignal
}

/** A callback that runs when an event scope ends. */
export type EventScopeEndCallback = () => void | Promise<void>

interface ActiveScope {
  readonly scope: EventScope
  readonly onEnd: EventScopeEndCallback[]
  ended: boolean
}

const active = sharedContextVariable<ActiveScope>('@catalyst-ts/async-context.eventScope')

/**
 * Runs a function in the scope of one event. The runtime entry points call it for each event (`createHttpHandler`,
 * `processBatch`, the scheduled handlers), so a handler does not.
 *
 * When the function ends, the callbacks of {@link onEventScopeEnd} run, the last one first. A callback that throws
 * does not fail the event: the callback must write its own errors to the log.
 *
 * @param scope - The facts of the event
 * @param fn - The function that handles the event
 * @returns The result of the function
 */
export async function runInEventScope<R>(scope: EventScope, fn: () => Promise<R>): Promise<R> {
  const state: ActiveScope = { scope: Object.freeze({ ...scope }), onEnd: [], ended: false }
  try {
    return await active.run(state, fn)
  } finally {
    state.ended = true
    for (const callback of state.onEnd.reverse()) {
      try {
        await callback()
      } catch {
        // The callback writes its own errors to the log
      }
    }
  }
}

/**
 * Returns the scope of the current event, or undefined outside an event (or when the runtime has no async context).
 */
export function activeEventScope(): EventScope | undefined {
  return active.get()?.scope
}

/**
 * Returns the abort signal of the current event: it aborts when the event must stop, for example shortly before the
 * Lambda timeout, or when the client of a request has gone. Give it to calls that can take long, so they stop in time
 * for the handler to log, audit and answer.
 *
 * @example
 * ```ts
 * const response = await fetch(url, { signal: activeSignal() })
 * ```
 *
 * @returns The signal, or undefined outside an event, or when the runtime gives no signal
 */
export function activeSignal(): AbortSignal | undefined {
  return active.get()?.scope.signal
}

/**
 * Adds a callback that runs when the current event ends, for example to destroy the event-scoped components.
 *
 * @param callback - The callback
 * @returns False when there is no current event, or when it has ended: then the callback does not run
 */
export function onEventScopeEnd(callback: EventScopeEndCallback): boolean {
  const state = active.get()
  if (state === undefined || state.ended) {
    return false
  }
  state.onEnd.push(callback)
  return true
}
