/*
 * The parts of the Workers runtime types that this package uses. They are structural, so the types that
 * `wrangler types` generates and the types of `@cloudflare/workers-types` both fit them, and the package needs
 * neither. `types_test.ts` checks this against `@cloudflare/workers-types`.
 */

/** The part of the Workers `ExecutionContext` that this package uses. */
export interface WorkerExecutionContext {
  /** Keeps the Worker running until the promise settles, after the response is sent. */
  waitUntil(promise: Promise<unknown>): void
}

/** The part of the Workers `ScheduledController` of a Cron Trigger that this package uses. */
export interface WorkerScheduledController {
  /** The time that the run was scheduled for, in milliseconds since the epoch. */
  readonly scheduledTime: number
  /** The cron expression of the trigger. */
  readonly cron: string
}

/** The options of `retry()` of a queue message. */
export interface WorkerQueueRetryOptions {
  /** The delay before the next delivery, in seconds (at most 12 hours). */
  delaySeconds?: number
}

/** A message of a Workers queue batch. */
export interface WorkerQueueMessage<Body = unknown> {
  readonly id: string
  readonly timestamp: Date
  readonly body: Body
  /** The number of deliveries of the message, starting at 1. */
  readonly attempts: number
  ack(): void
  retry(options?: WorkerQueueRetryOptions): void
}

/** A batch of messages for the `queue` handler of a Worker. */
export interface WorkerMessageBatch<Body = unknown> {
  /** The name of the queue. */
  readonly queue: string
  readonly messages: readonly WorkerQueueMessage<Body>[]
}

/** The content type of a queue message. The default of the Workers runtime is `v8` (structured clone). */
export type WorkerQueueContentType = 'text' | 'bytes' | 'json' | 'v8'

/** The options of one message that a Worker sends to a queue. */
export interface WorkerQueueSendOptions {
  contentType?: WorkerQueueContentType
  /** Seconds before the message is delivered: 0 to 43200 (12 hours). */
  delaySeconds?: number
}

/** One message of `sendBatch`. */
export interface WorkerQueueSendRequest extends WorkerQueueSendOptions {
  body: unknown
}

/**
 * The part of a queue producer binding that this package uses: a queue for a {@link createWorkerQueueSender}, or a dead
 * letter queue. `sendBatch` is optional, so a test can give an object with `send` only.
 */
export interface WorkerQueueProducer {
  send(body: unknown, options?: WorkerQueueSendOptions): Promise<unknown>
  sendBatch?(messages: Iterable<WorkerQueueSendRequest>, options?: { delaySeconds?: number }): Promise<unknown>
}
