import { runInEventScope } from '@catalyst-ts/async-context'

/**
 * One run of a scheduled task, as a runtime gives it: an EventBridge schedule on Lambda, a Cron Trigger on Workers, or
 * the local scheduler of `@catalyst-ts/runtime-node`.
 */
export interface ScheduledEvent {
  /** The time that the run was scheduled for. */
  readonly scheduledTime: Date

  /** The name of the schedule, when the runtime gives one (an EventBridge rule or schedule, a local schedule). */
  readonly name?: string

  /** The cron expression of the schedule, when the runtime gives one (a Cron Trigger, a local schedule). */
  readonly cron?: string
}

/**
 * A scheduled task. It runs on each runtime, so it does not depend on the context unless it must.
 *
 * @typeParam Context - What the runtime gives with each run, for example the Worker `env`.
 */
export type ScheduledHandler<Context = unknown> = (event: ScheduledEvent, context: Context) => Promise<void>

/**
 * Options of {@link runScheduledHandler}.
 */
export interface RunScheduledHandlerOptions {
  /** The id of the run, for example the request id of the invocation. The default is a random UUID. */
  readonly eventId?: string
  /**
   * Aborts when the run must stop, for example shortly before the Lambda timeout. The handler gets it with
   * `activeSignal()` of `@catalyst-ts/async-context`.
   */
  readonly signal?: AbortSignal
}

/**
 * Runs a scheduled handler in the scope of one event (trigger `schedule`), so its logs, audit records and
 * event-scoped components have the id of the run. The scheduled handlers of the runtime adapters call it.
 *
 * @param handler - The handler
 * @param event - The scheduled event
 * @param context - The runtime context
 * @param options - The id of the run and the signal
 */
export async function runScheduledHandler<Context>(
  handler: ScheduledHandler<Context>,
  event: ScheduledEvent,
  context: Context,
  options: RunScheduledHandlerOptions = {},
): Promise<void> {
  const { eventId = crypto.randomUUID(), signal } = options
  await runInEventScope({ eventId, trigger: 'schedule', ...(signal === undefined ? {} : { signal }) }, () =>
    handler(event, context),
  )
}
