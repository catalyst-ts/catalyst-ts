import { runScheduledHandler, type ScheduledEvent, type ScheduledHandler } from '@catalyst-ts/runtime'
import { type FromEnv, resolveFromEnv } from './env.ts'
import type { WorkerExecutionContext, WorkerScheduledController } from './types.ts'

/**
 * What the `scheduled` handler gives the task with each run: the controller of the Cron Trigger, the bindings and the
 * execution context. Code that must also run on other runtimes does not use it.
 */
export interface WorkerScheduledInvocation<Env = unknown> {
  readonly controller: WorkerScheduledController
  readonly env: Env
  readonly ctx: WorkerExecutionContext
}

/** Maps the controller of a Cron Trigger to a scheduled event. */
export function toScheduledEvent(controller: WorkerScheduledController): ScheduledEvent {
  return { scheduledTime: new Date(controller.scheduledTime), cron: controller.cron }
}

/**
 * Makes the `scheduled` handler of a Worker for Cron Triggers. The event has the scheduled time and the cron
 * expression, so one task can serve several triggers. An error of the task fails the run. The handler can also be
 * made from the bindings with {@link fromEnv}.
 *
 * @example
 * ```ts
 * export default {
 *   scheduled: createWorkerScheduledHandler(async (event) => {
 *     if (event.cron === '0 3 * * *') await cleanup()
 *   }),
 * }
 * ```
 */
export function createWorkerScheduledHandler<Env = unknown>(
  handler:
    | ScheduledHandler<WorkerScheduledInvocation<Env>>
    | FromEnv<Env, ScheduledHandler<WorkerScheduledInvocation<Env>>>,
): (controller: WorkerScheduledController, env: Env, ctx: WorkerExecutionContext) => Promise<void> {
  return async (controller, env, ctx) => {
    await runScheduledHandler(resolveFromEnv(handler, env), toScheduledEvent(controller), { controller, env, ctx })
  }
}
