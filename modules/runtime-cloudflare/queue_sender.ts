import {
  addTraceContextToMessage,
  type BasicMessage,
  checkSenderOptions,
  type MessageSender,
  type MessageSenderBatchOutput,
  type MessageSenderFaultOutput,
  type MessageSenderInput,
  type MessageSenderOptions,
  type MessageSenderSuccessOutput,
} from '@catalyst-ts/messages-api'
import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import { traceContextToHeaders } from '@catalyst-ts/trace-context'
import { queuePrincipal } from './queue.ts'
import type { WorkerQueueEnvelope } from './queue_envelope.ts'
import type { WorkerQueueContentType, WorkerQueueProducer, WorkerQueueSendRequest } from './types.ts'

/** The longest delay of a queue message: 12 hours. */
const MAX_DELAY_SECONDS = 43_200

/** The most messages in one `sendBatch` call. */
const MAX_BATCH_SIZE = 100

/**
 * Options of {@link createWorkerQueueSender}.
 */
export interface WorkerQueueSenderOptions<Principal = SecurityPrincipal> {
  /** The name of the queue: the `channel` of the messages that are sent. */
  readonly queue: string

  /**
   * Send each message in a {@link WorkerQueueEnvelope}, so the attributes and the trace context get to the receiver.
   * The default is true. With false, only the body is sent: use this for a consumer that does not use catalyst.
   */
  readonly envelope?: boolean

  /** The principal in the send results. The default is the queue as a system identity, as the receiver sees it. */
  readonly principal?: Principal

  /** The content type of each message. The default is the one of the Workers runtime (`v8`). */
  readonly contentType?: WorkerQueueContentType
}

/**
 * Sends messages to a Cloudflare queue through its producer binding. Each message is sent in a
 * {@link WorkerQueueEnvelope}, because a Queues message has no attributes: the queue handler of the receiver unwraps
 * it. The trace context comes from the message, or else from the active context.
 *
 * The `delaySeconds` option is supported (0 to 43200). Queues have no ordering and no deduplication, so a `groupId`
 * or `deduplicationId` throws. A batch is sent with `sendBatch`, at most 100 messages in each call; when a call fails,
 * all its messages are faults.
 *
 * @example
 * ```ts
 * const commands = createWorkerQueueSender<PlaceOrder>(env.ORDERS, { queue: 'orders' })
 * await commands.sendMessage({ body: { command: 'PlaceOrder', parameters: order } })
 * ```
 */
export function createWorkerQueueSender<
  Message extends BasicMessage<unknown, unknown> = BasicMessage<unknown, SecurityPrincipal>,
>(producer: WorkerQueueProducer, options: WorkerQueueSenderOptions<Message['principal']>): MessageSender<Message> {
  return new WorkerQueueSenderImpl<Message>(producer, options)
}

class WorkerQueueSenderImpl<Message extends BasicMessage<unknown, unknown> = BasicMessage<unknown, SecurityPrincipal>>
  implements MessageSender<Message>
{
  readonly #producer: WorkerQueueProducer
  readonly #options: WorkerQueueSenderOptions<Message['principal']>

  constructor(producer: WorkerQueueProducer, options: WorkerQueueSenderOptions<Message['principal']>) {
    this.#producer = producer
    this.#options = options
  }

  async sendMessage(
    input: MessageSenderInput<Message>,
    options?: MessageSenderOptions,
  ): Promise<MessageSenderSuccessOutput<Message>> {
    const delaySeconds = checkOptions(options)
    const { output, request } = this.#prepare(input)
    await this.#producer.send(request.body, {
      ...(request.contentType === undefined ? {} : { contentType: request.contentType }),
      ...(delaySeconds === undefined ? {} : { delaySeconds }),
    })
    return output
  }

  async sendMessageBatch(
    inputs: MessageSenderInput<Message>[],
    options?: MessageSenderOptions,
  ): Promise<MessageSenderBatchOutput<Message>> {
    const delaySeconds = checkOptions(options)
    const prepared = inputs.map((input) => this.#prepare(input))
    const results: (MessageSenderSuccessOutput<Message> | MessageSenderFaultOutput<Message>)[] = []
    for (let start = 0; start < prepared.length; start += MAX_BATCH_SIZE) {
      const chunk = prepared.slice(start, start + MAX_BATCH_SIZE)
      try {
        await this.#sendChunk(
          chunk.map(({ request }) => request),
          delaySeconds,
        )
        results.push(...chunk.map(({ output }) => output))
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        for (const { output } of chunk) {
          results.push({
            messageId: output.messageId,
            ...(output.attributes === undefined ? {} : { attributes: output.attributes }),
            code: 'SendFailed',
            message,
          })
        }
      }
    }
    return { results }
  }

  async #sendChunk(requests: WorkerQueueSendRequest[], delaySeconds: number | undefined): Promise<void> {
    if (this.#producer.sendBatch !== undefined) {
      await this.#producer.sendBatch(requests, delaySeconds === undefined ? undefined : { delaySeconds })
      return
    }
    for (const { body, ...options } of requests) {
      await this.#producer.send(body, delaySeconds === undefined ? options : { ...options, delaySeconds })
    }
  }

  #prepare(input: MessageSenderInput<Message>): {
    output: MessageSenderSuccessOutput<Message>
    request: WorkerQueueSendRequest
  } {
    const traced = addTraceContextToMessage(input)
    const propagation =
      traced.propagation ?? (traced.traceContext === undefined ? undefined : traceContextToHeaders(traced.traceContext))
    const messageId = crypto.randomUUID()
    const sentAt = new Date().toISOString()
    const queue = this.#options.queue
    const output = {
      messageId,
      channel: queue,
      principal: this.#options.principal ?? queuePrincipal(queue),
      sentAt,
      ...(traced.attributes === undefined ? {} : { attributes: traced.attributes }),
      ...(traced.traceContext === undefined ? {} : { traceContext: traced.traceContext }),
      ...(propagation === undefined ? {} : { propagation }),
    } as MessageSenderSuccessOutput<Message>

    const body =
      this.#options.envelope === false
        ? traced.body
        : ({
            $catalyst: 1,
            messageId,
            sentAt,
            ...(traced.attributes === undefined ? {} : { attributes: traced.attributes }),
            ...(propagation === undefined ? {} : { propagation }),
            body: traced.body,
          } as WorkerQueueEnvelope)
    const contentType = this.#options.contentType
    return { output, request: contentType === undefined ? { body } : { body, contentType } }
  }
}

function checkOptions(options: MessageSenderOptions | undefined): number | undefined {
  checkSenderOptions(options, MAX_DELAY_SECONDS)
  if (options?.groupId !== undefined || options?.deduplicationId !== undefined) {
    throw new Error('Cloudflare Queues have no message groups and no deduplication')
  }
  return options?.delaySeconds
}
