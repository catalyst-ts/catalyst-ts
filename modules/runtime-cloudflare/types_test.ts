// Checks that the Cloudflare types fit the types of this package, so a Worker can pass its own values and export the
// handlers. The module form of @cloudflare/workers-types adds no globals.
import type {
  ExecutionContext,
  ExportedHandler,
  MessageBatch,
  Queue,
  ScheduledController,
} from '@cloudflare/workers-types/index.ts'
import { describe, expectTypeOf, it } from 'vitest'
import { workerFetchHandler } from './fetch.ts'
import { workerQueueHandler } from './queue.ts'
import { workerScheduledHandler } from './scheduled.ts'
import type {
  WorkerExecutionContext,
  WorkerMessageBatch,
  WorkerQueueProducer,
  WorkerScheduledController,
} from './types.ts'

interface Env {
  readonly ORDERS_DLQ: Queue<unknown>
}

describe('Cloudflare types', () => {
  it('fit the types of the package', () => {
    expectTypeOf<ExecutionContext>().toExtend<WorkerExecutionContext>()
    expectTypeOf<ScheduledController>().toExtend<WorkerScheduledController>()
    expectTypeOf<MessageBatch<{ n: number }>>().toExtend<WorkerMessageBatch>()
    expectTypeOf<Queue<{ n: number }>>().toExtend<WorkerQueueProducer>()
  })

  it('accept the handlers in an exported handler', () => {
    const worker = {
      fetch: workerFetchHandler<Env>(async () => ({ statusCode: 204, headers: {} })),
      scheduled: workerScheduledHandler<Env>(async () => undefined),
      queue: workerQueueHandler<Env>(async () => ({ status: 'Success' }), { deadLetters: (env) => env.ORDERS_DLQ }),
    }
    expectTypeOf(worker.scheduled).toExtend<NonNullable<ExportedHandler<Env>['scheduled']>>()
    expectTypeOf(worker.queue).toExtend<NonNullable<ExportedHandler<Env>['queue']>>()
  })
})
