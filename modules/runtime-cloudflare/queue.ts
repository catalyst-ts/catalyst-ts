import { getLibraryLogger } from '@catalyst-ts/logger-api'
import { type BasicMessage, MessageDisposition, type MessageReceiver, type ReceiverFn } from '@catalyst-ts/messages-api'
import { type BatchItemResult, type ProcessBatchOptions, processBatch } from '@catalyst-ts/messages-controller'
import type { SecurityPrincipal } from '@catalyst-ts/principal-api'
import { type FromEnv, resolveFromEnv } from './env.ts'
import { checkEnvelope, isMarkedEnvelope } from './queue_envelope.ts'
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

/** The receiver of {@link createWorkerQueueHandler}: a receiver object or a receiver function. */
export type WorkerQueueReceiver<Body = unknown, Principal = SecurityPrincipal> =
  MessageReceiver<BasicMessage<Body, Principal>> | ReceiverFn<BasicMessage<Body, Principal>>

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

  /**
   * Unwrap the envelope of a {@link createWorkerQueueSender} (a body with a `$catalyst` field): the message gets the id,
   * sent time, attributes and `propagation` of the envelope, and `parseBody` gets the body in it. A body without the
   * field is used as it is. The default is true. With false, each body is used as it is.
   */
  readonly envelope?: boolean
}

/**
 * Options of {@link createWorkerQueueHandler}.
 */
export interface WorkerQueueOptions<Env = unknown, Body = unknown, Principal = SecurityPrincipal>
  extends FromQueueMessageOptions<Body, Principal>,
    ProcessBatchOptions<BasicMessage<Body, Principal>> {
  /** See {@link WorkerDeadLetterHandling}. The default is `retry`. Not with `onDeadLetter`. */
  readonly deadLetters?: WorkerDeadLetterHandling<Env>
}

/** The principal of a queue: a system identity that the account's access control authenticates (`IAM`). */
export function queuePrincipal(queue: string): SecurityPrincipal {
  return { subject: { id: queue, type: 'System' }, authentication: { id: queue, login: queue, method: 'IAM' } }
}

/**
 * Maps one queue message to a message. The channel is the queue name. For an envelope of a {@link createWorkerQueueSender},
 * the id, sent time, attributes and `propagation` come from the envelope. For another body, the message id is the
 * queue message id and `sentAt` is the time that the message was sent; Queues have no message attributes, so the
 * message has none.
 *
 * @throws when `parseBody` throws, or when the envelope is not valid
 */
export function fromQueueMessage<Body = unknown, Principal = SecurityPrincipal>(
  message: WorkerQueueMessage,
  queue: string,
  options: FromQueueMessageOptions<Body, Principal> = {},
): BasicMessage<Body, Principal> {
  const principal = options.principal?.(queue) ?? (queuePrincipal(queue) as unknown as Principal)
  const parse = (body: unknown): Body => (options.parseBody === undefined ? (body as Body) : options.parseBody(body))
  if (options.envelope !== false && isMarkedEnvelope(message.body)) {
    const envelope = checkEnvelope(message.body)
    return {
      messageId: envelope.messageId,
      channel: queue,
      principal,
      sentAt: envelope.sentAt,
      ...(envelope.attributes === undefined ? {} : { attributes: envelope.attributes }),
      ...(envelope.propagation === undefined ? {} : { propagation: envelope.propagation }),
      body: parse(envelope.body),
    }
  }
  return {
    messageId: message.id,
    channel: queue,
    principal,
    sentAt: message.timestamp.toISOString(),
    body: parse(message.body),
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
 * Queues are not ordered, so `ordered` is false by default. For the bindings in the receiver, make the receiver
 * with {@link fromEnv}.
 *
 * @example
 * ```ts
 * export default {
 *   queue: createWorkerQueueHandler<Env>(dispatcher, { deadLetters: (env) => env.ORDERS_DLQ }),
 * }
 * ```
 */
export function createWorkerQueueHandler<Env = unknown, Body = unknown, Principal = SecurityPrincipal>(
  receiver: WorkerQueueReceiver<Body, Principal> | FromEnv<Env, WorkerQueueReceiver<Body, Principal>>,
  options: WorkerQueueOptions<Env, Body, Principal> = {},
): (batch: WorkerMessageBatch, env: Env, ctx: WorkerExecutionContext) => Promise<void> {
  if (typeof options.deadLetters === 'function' && options.onDeadLetter !== undefined) {
    throw new TypeError('Give a dead letter queue or onDeadLetter, not both')
  }
  return async (batch, env) => {
    // By the message object: the id of an envelope comes from the sender, so it is not always unique in a batch
    const sources = new Map<BasicMessage<Body, Principal>, WorkerQueueMessage>()
    const messages: BasicMessage<Body, Principal>[] = []
    const invalid: { readonly message: WorkerQueueMessage; readonly error: unknown }[] = []
    for (const message of batch.messages) {
      try {
        const mapped = fromQueueMessage(message, batch.queue, options)
        messages.push(mapped)
        sources.set(mapped, message)
      } catch (error) {
        invalid.push({ message, error })
      }
    }

    const deadLetterQueue = typeof options.deadLetters === 'function' ? options.deadLetters(env) : undefined
    const onDeadLetter =
      deadLetterQueue === undefined
        ? options.onDeadLetter
        : async (item: BatchItemResult<BasicMessage<Body, Principal>>) => {
            await deadLetterQueue.send(sources.get(item.message)?.body)
          }
    const retryDeadLetters = options.deadLetters === undefined || options.deadLetters === 'retry'

    const result = await processBatch(messages, resolveFromEnv(receiver, env), { ...options, onDeadLetter })
    for (const item of result.items) {
      const source = sources.get(item.message)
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
