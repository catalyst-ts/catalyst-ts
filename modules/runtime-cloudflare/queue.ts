import { getLibraryLogger } from '@catalyst-ts/logger-api'
import {
  type BasicMessage,
  type BatchItemResult,
  MessageDisposition,
  type MessageReceiver,
  type ProcessBatchOptions,
  processBatch,
  type ReceiverFn,
} from '@catalyst-ts/messages-api'
import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type {
  WorkerExecutionContext,
  WorkerMessageBatch,
  WorkerQueueMessage,
  WorkerQueueProducer,
  WorkerQueueRetryOptions,
} from './types.ts'

const logger = getLibraryLogger('@catalyst-ts/runtime-cloudflare')

/** The longest delay of a queue message retry: 12 hours. */
const MAX_RETRY_DELAY_SECONDS = 43_200

/**
 * What the `queue` handler does with a message that must go to the dead letters (an Error result, or a body that
 * cannot be parsed), when no `onDeadLetter` took it:
 *
 * - `retry`: deliver it again. After `max_retries`, Cloudflare moves it to the dead letter queue of the consumer, so
 *   nothing is lost, but the retries are wasted.
 * - `ack`: remove it. The log has the only record.
 * - a function that returns a queue binding: send the body to that queue at once, then remove the message. When the
 *   send fails, the message is delivered again.
 */
export type WorkerDeadLetterHandling<Env = unknown> = 'retry' | 'ack' | ((env: Env) => WorkerQueueProducer)

/**
 * Options of the functions that map queue messages to messages.
 */
export interface FromQueueMessageOptions<Body = unknown, Principal = SecurityPrincipal> {
  /**
   * Checks or converts the body. The default uses the body as it is: Queues keep the structure of a JSON or
   * structured clone body. A message whose body this throws for is invalid, see {@link WorkerDeadLetterHandling}.
   */
  readonly parseBody?: (body: unknown) => Body

  /**
   * The principal of a message. The default is the queue as a system identity: only a Worker with a binding to the
   * queue in the same account can send to it, so the account's access control authenticates it (`IAM`).
   */
  readonly principal?: (queue: string) => Principal
}

/**
 * Options of {@link workerQueueHandler}.
 */
export interface WorkerQueueOptions<Env = unknown, Body = unknown, Principal = SecurityPrincipal>
  extends FromQueueMessageOptions<Body, Principal>,
    ProcessBatchOptions<BasicMessage<Body, Principal>> {
  /** See {@link WorkerDeadLetterHandling}. The default is `retry`. Not with `onDeadLetter`. */
  readonly deadLetters?: WorkerDeadLetterHandling<Env>
}

function systemPrincipal(queue: string): SecurityPrincipal {
  return { subject: { id: queue, type: 'System' }, authentication: { id: queue, method: 'IAM' } }
}

/**
 * Maps one queue message to a message. The message id is the queue message id, the channel is the queue name, and
 * `sentAt` is the time that the message was sent. Queues have no message attributes, so the message has none.
 *
 * @throws when `parseBody` throws
 */
export function fromQueueMessage<Body = unknown, Principal = SecurityPrincipal>(
  message: WorkerQueueMessage,
  queue: string,
  options: FromQueueMessageOptions<Body, Principal> = {},
): BasicMessage<Body, Principal> {
  return {
    messageId: message.id,
    channel: queue,
    principal: options.principal?.(queue) ?? (systemPrincipal(queue) as unknown as Principal),
    sentAt: message.timestamp.toISOString(),
    body: options.parseBody === undefined ? (message.body as Body) : options.parseBody(message.body),
  }
}

function retryOptions(item: BatchItemResult<BasicMessage<unknown, unknown>>): WorkerQueueRetryOptions | undefined {
  const seconds = item.result.retryAfter
  return seconds === undefined ? undefined : { delaySeconds: Math.min(MAX_RETRY_DELAY_SECONDS, Math.ceil(seconds)) }
}

/**
 * Makes the `queue` handler of a Worker. It maps the batch to messages, runs them through the receiver with
 * `processBatch()`, and then acknowledges or retries each message: only the failed messages are delivered again.
 * A Fault with `retryAfter` is delivered again after that delay. See {@link WorkerDeadLetterHandling} for the dead
 * letters.
 *
 * Queues are not ordered, so `ordered` is false by default. For the bindings in the receiver, use
 * `import { env } from 'cloudflare:workers'`.
 *
 * @example
 * ```ts
 * export default {
 *   queue: workerQueueHandler<Env>(dispatcher, { deadLetters: (env) => env.ORDERS_DLQ }),
 * }
 * ```
 */
export function workerQueueHandler<Env = unknown, Body = unknown, Principal = SecurityPrincipal>(
  receiver: MessageReceiver<BasicMessage<Body, Principal>> | ReceiverFn<BasicMessage<Body, Principal>>,
  options: WorkerQueueOptions<Env, Body, Principal> = {},
): (batch: WorkerMessageBatch, env: Env, ctx: WorkerExecutionContext) => Promise<void> {
  if (typeof options.deadLetters === 'function' && options.onDeadLetter !== undefined) {
    throw new TypeError('Give a dead letter queue or onDeadLetter, not both')
  }
  return async (batch, env) => {
    const sources = new Map<string, WorkerQueueMessage>()
    const messages: BasicMessage<Body, Principal>[] = []
    const invalid: { readonly message: WorkerQueueMessage; readonly error: unknown }[] = []
    for (const message of batch.messages) {
      try {
        messages.push(fromQueueMessage(message, batch.queue, options))
        sources.set(message.id, message)
      } catch (error) {
        invalid.push({ message, error })
      }
    }

    const deadLetterQueue = typeof options.deadLetters === 'function' ? options.deadLetters(env) : undefined
    const onDeadLetter =
      deadLetterQueue === undefined
        ? options.onDeadLetter
        : async (item: BatchItemResult<BasicMessage<Body, Principal>>) => {
            await deadLetterQueue.send(sources.get(item.message.messageId)?.body)
          }
    const retryDeadLetters = options.deadLetters === undefined || options.deadLetters === 'retry'

    const result = await processBatch(messages, receiver, { ...options, onDeadLetter })
    for (const item of result.items) {
      const source = sources.get(item.message.messageId)
      if (source === undefined) {
        continue
      }
      if (item.disposition === MessageDisposition.Retry) {
        source.retry(retryOptions(item))
      } else if (item.disposition === MessageDisposition.DeadLetter && onDeadLetter === undefined && retryDeadLetters) {
        source.retry()
      } else {
        source.ack()
      }
    }

    for (const { message } of invalid) {
      if (deadLetterQueue !== undefined) {
        try {
          await deadLetterQueue.send(message.body)
          message.ack()
        } catch (error) {
          logger.warn('An invalid message cannot be sent to the dead letter queue', { messageId: message.id, error })
          message.retry()
        }
      } else if (retryDeadLetters) {
        message.retry()
      } else {
        message.ack()
      }
    }

    const failed = result.items.filter((item) => item.disposition !== MessageDisposition.Acknowledge)
    if (failed.length > 0 || invalid.length > 0) {
      logger.warn('Some messages were not processed', {
        source: batch.queue,
        failed: failed.map((item) => ({ messageId: item.message.messageId, status: item.result.status })),
        invalid: invalid.map(({ message, error }) => ({ messageId: message.id, error })),
      })
    }
  }
}
