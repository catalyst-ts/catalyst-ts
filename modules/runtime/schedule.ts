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
