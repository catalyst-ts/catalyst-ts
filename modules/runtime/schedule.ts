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
 * Runs a scheduled handler in the scope of one event (trigger `schedule`), so its logs, audit records and
 * event-scoped components have the id of the run. The scheduled handlers of the runtime adapters call it.
 *
 * @param handler - The handler
 * @param event - The scheduled event
 * @param context - The runtime context
 * @param eventId - The id of the run, for example the request id of the invocation. The default is a random UUID.
 */
export async function runScheduledHandler<Context>(
  handler: ScheduledHandler<Context>,
  event: ScheduledEvent,
  context: Context,
  eventId: string = crypto.randomUUID(),
): Promise<void> {
  await runInEventScope({ eventId, trigger: 'schedule' }, () => handler(event, context))
}
