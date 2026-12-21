import { type EventScope, runInEventScope } from '@catalyst-ts/async-context'
import { TraceContextAPI } from '@catalyst-ts/trace-context'

import type { BasicMessage } from './basic_message.ts'
import { asMessageReceiver, type MessageReceiver, type ReceiverFn } from './message_receiver.ts'
import { MessageDisposition, MessageResult, ProcessingStatus } from './message_result.ts'
import { traceContextOf } from './trace_propagation.ts'

/**
 * The result of one message of a batch.
 */
export interface BatchItemResult<Message extends BasicMessage<unknown, unknown>> {
  readonly message: Message
  readonly result: MessageResult
  readonly disposition: MessageDisposition
}

/**
 * The result of a batch. A runtime adapter maps it to its platform, for example `retryMessageIds` to the SQS
 * `batchItemFailures` of a partial batch response.
 */
export interface BatchResult<Message extends BasicMessage<unknown, unknown>> {
  /** The result of each message, in the order of the batch. */
  readonly items: readonly BatchItemResult<Message>[]
  /** The ids of the messages to deliver again (Fault, and in an ordered batch the messages after a Fault). */
  readonly retryMessageIds: readonly string[]
  /** The messages that went to the dead letter handler (Error). */
  readonly deadLetters: readonly BatchItemResult<Message>[]
}

/**
 * Options for {@link processBatch}.
 */
export interface ProcessBatchOptions<Message extends BasicMessage<unknown, unknown>> {
  /**
   * Keep the order of the batch, as a FIFO queue needs: the messages are processed one at a time, and after the
   * first Fault the next messages are not processed but retried, so they are not processed before the failed
   * message. The default is false.
   */
  readonly ordered?: boolean
  /** The number of messages to process at the same time when the batch is not ordered. The default is 1. */
  readonly concurrency?: number
  /**
   * Handles a message with an Error result, for example by sending it to an invalid message channel. When it
   * throws, the message is retried instead. Without it, the message is acknowledged, so the channel removes it:
   * the result in `deadLetters` is the only record.
   */
  readonly onDeadLetter?: (item: BatchItemResult<Message>) => Promise<void>
  /**
   * Aborts when the batch must stop, for example shortly before the Lambda timeout. Each message gets it in its event
   * scope (`activeSignal()` of `@catalyst-ts/async-context`). After it aborts, the messages that have not started are
   * not processed but retried.
   */
  readonly signal?: AbortSignal
  /**
   * Gives the principal of each message before the receiver gets it, for example with a directory lookup or the check
   * of a token in the attributes. It runs in the event scope of the message, and can be async. The receiver gets a
   * copy of the message with this principal; the results keep the message as it came. When it throws, the message
   * gets the result of {@link MessageResult.fromError}, as when the receiver throws.
   */
  readonly resolvePrincipal?: (message: Message) => Message['principal'] | PromiseLike<Message['principal']>
}

const SKIPPED_AFTER_FAULT: MessageResult = Object.freeze({
  status: ProcessingStatus.Fault,
  details: Object.freeze({ code: 'NotProcessed', message: 'An earlier message in the ordered batch failed' }),
})

const SKIPPED_AFTER_ABORT: MessageResult = Object.freeze({
  status: ProcessingStatus.Fault,
  details: Object.freeze({ code: 'NotProcessed', message: 'The batch stopped before the message started' }),
})

/** The event scope of one message: its id, the `correlationId` attribute when it has one, and the signal. */
function messageScope(message: BasicMessage<unknown, unknown>, signal: AbortSignal | undefined): EventScope {
  const correlationId = (message.attributes as { correlationId?: unknown } | undefined)?.correlationId
  return {
    eventId: message.messageId,
    trigger: 'message',
    ...(typeof correlationId === 'string' ? { correlationId } : {}),
    ...(signal === undefined ? {} : { signal }),
  }
}

/**
 * Processes a batch of messages with a receiver, and reports the result of each message, so a channel can remove
 * the messages that succeeded and deliver only the failed messages again (partial batch failure). A receiver that
 * throws gives the result of {@link MessageResult.fromError}.
 *
 * Each message runs in its own event scope (its message id and correlation id, see `@catalyst-ts/async-context`),
 * with the trace context of the sender as the active trace context when no tracing library gives one. The dead
 * letter handler runs in the same scope.
 *
 * @example
 * ```typescript
 * const result = await processBatch(messages, receiver, { onDeadLetter: async ({ message }) => dlq.send(message) })
 * return { batchItemFailures: result.retryMessageIds.map((itemIdentifier) => ({ itemIdentifier })) }
 * ```
 *
 * @param messages - The batch
 * @param receiver - The receiver of each message: a receiver object or a receiver function
 * @param options - Order, concurrency, the dead letter handler and the principal
 * @returns The result of each message, the ids to retry and the dead letters
 */
export async function processBatch<Message extends BasicMessage<unknown, unknown>>(
  messages: readonly Message[],
  receiver: MessageReceiver<Message> | ReceiverFn<Message>,
  options: ProcessBatchOptions<Message> = {},
): Promise<BatchResult<Message>> {
  const target = asMessageReceiver(receiver)
  const concurrency = options.ordered === true ? 1 : (options.concurrency ?? 1)
  if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
    throw new Error(`Invalid concurrency: '${concurrency}'`)
  }

  const items: BatchItemResult<Message>[] = new Array(messages.length)
  let stopped = false

  const handleOne = async (message: Message): Promise<BatchItemResult<Message>> => {
    let result: MessageResult
    try {
      const resolve = options.resolvePrincipal
      const received = resolve === undefined ? message : ({ ...message, principal: await resolve(message) } as Message)
      result = await target.onMessage(received)
    } catch (error: unknown) {
      result = MessageResult.fromError(error)
    }
    let disposition = MessageResult.dispositionOf(result)
    if (disposition === MessageDisposition.DeadLetter && options.onDeadLetter !== undefined) {
      try {
        await options.onDeadLetter({ message, result, disposition })
      } catch {
        disposition = MessageDisposition.Retry
      }
    }
    return { message, result, disposition }
  }

  const processOne = async (index: number): Promise<void> => {
    const message = messages[index]
    if (stopped) {
      items[index] = { message, result: SKIPPED_AFTER_FAULT, disposition: MessageDisposition.Retry }
      return
    }
    if (options.signal?.aborted === true) {
      items[index] = { message, result: SKIPPED_AFTER_ABORT, disposition: MessageDisposition.Retry }
      return
    }
    items[index] = await runInEventScope(messageScope(message, options.signal), () =>
      TraceContextAPI.run(traceContextOf(message), () => handleOne(message)),
    )
    if (options.ordered === true && items[index].disposition === MessageDisposition.Retry) {
      stopped = true
    }
  }

  let next = 0
  const worker = async (): Promise<void> => {
    while (next < messages.length) {
      const index = next++
      await processOne(index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, messages.length) }, worker))

  return {
    items,
    retryMessageIds: items
      .filter((item) => item.disposition === MessageDisposition.Retry)
      .map((i) => i.message.messageId),
    deadLetters: items.filter(
      (item) => item.result.status === ProcessingStatus.Error && item.disposition === MessageDisposition.DeadLetter,
    ),
  }
}
