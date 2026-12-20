import { getLibraryLogger } from '@catalyst-ts/logger-api'
import type { BasicMessage } from './basic_message.ts'
import { asMessageReceiver, type MessageReceiver, type ReceiverFn } from './message_receiver.ts'
import { MessageDisposition, MessageResult } from './message_result.ts'
import type {
  MessageSender,
  MessageSenderBatchOutput,
  MessageSenderFaultOutput,
  MessageSenderInput,
  MessageSenderOptions,
  MessageSenderSuccessOutput,
} from './message_sender.ts'
import { addTraceContextToMessage } from './trace_propagation.ts'

const logger = getLibraryLogger('@catalyst-ts/messages-api')

/**
 * A message that an {@link createInMemoryChannel} could not deliver: the last result was Error, or Fault after the last
 * attempt.
 */
export interface DeadLetter<Message> {
  readonly message: Message
  readonly receiver: number
  readonly attempts: number
  readonly result: MessageResult
}

/**
 * Options for {@link createInMemoryChannel}.
 */
export interface InMemoryChannelOptions {
  /** The number of deliveries to a receiver for a message with a Fault result. The default is 3. */
  readonly maxAttempts?: number
}

/**
 * An in-memory channel for testing and development purposes, from {@link createInMemoryChannel}.
 *
 * @template Message - The message type
 */
export interface InMemoryChannel<Message extends BasicMessage<unknown, unknown> = BasicMessage> {
  /**
   * The messages that could not be delivered, like the dead letter channel of a real messaging system.
   */
  readonly deadLetters: DeadLetter<Message>[]
  /**
   * Adds a receiver to the channel.
   *
   * @param receiver - The receiver to add
   */
  addReceiver(receiver: MessageReceiver<Message> | ReceiverFn<Message>): void
  /**
   * Called by the sender from `createInMemoryChannelSender` to queue a message.
   *
   * @internal
   * @param message
   */
  _queueMessage(input: MessageSenderInput<Message>): Promise<MessageSenderSuccessOutput<Message>>
  /**
   * Delivers all buffered messages. Messages queued while the flush runs (for
   * example a receiver that sends a reply) stay in the buffer for the next flush.
   */
  flush(): Promise<void>
  /**
   * Called by the channel to deliver a message to all receivers.
   *
   * @internal
   * @param message
   */
  _deliverMessage(message: Message): Promise<void>
}

/**
 * Returns an in-memory channel for testing and development purposes.
 *
 * @param name - The name of the channel
 * @param principal - The principal of the messages that the channel sends
 * @param maxBufferSize - The maximum number of messages that are kept before they are flushed
 * @param options - The number of delivery attempts
 */
export function createInMemoryChannel<Message extends BasicMessage<unknown, unknown> = BasicMessage>(
  name: string,
  principal: Message['principal'],
  maxBufferSize = 1,
  options: InMemoryChannelOptions = {},
): InMemoryChannel<Message> {
  return new MemoryChannel<Message>(name, principal, maxBufferSize, options)
}

class MemoryChannel<Message extends BasicMessage<unknown, unknown> = BasicMessage> implements InMemoryChannel<Message> {
  private readonly receivers: Array<MessageReceiver<Message>>
  private messages: Array<Message>

  /**
   * Creates a new instance of the channel.
   *
   * @param maxBufferSize - The maximum number of messages that are cached before they are 'flushed'
   */
  private readonly name: string
  private readonly principal: Message['principal']
  private readonly maxBufferSize: number
  private readonly maxAttempts: number

  /**
   * The messages that could not be delivered, like the dead letter channel of a real messaging system.
   */
  readonly deadLetters: DeadLetter<Message>[] = []

  constructor(
    name: string,
    principal: Message['principal'],
    maxBufferSize: number = 1,
    options: InMemoryChannelOptions = {},
  ) {
    const maxAttempts = options.maxAttempts ?? 3
    if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
      throw new Error(`Invalid maximum attempts: '${maxAttempts}'`)
    }
    this.maxAttempts = maxAttempts
    this.name = name
    this.principal = principal
    this.maxBufferSize = maxBufferSize
    this.messages = []
    this.receivers = []
  }

  /**
   * Adds a receiver to the channel.
   *
   * @param receiver - The receiver to add
   */
  addReceiver(receiver: MessageReceiver<Message> | ReceiverFn<Message>): void {
    this.receivers.push(asMessageReceiver(receiver))
  }

  /**
   * Called by the sender from `createInMemoryChannelSender` to queue a message.
   *
   * @internal
   * @param message
   */
  async _queueMessage(input: MessageSenderInput<Message>): Promise<MessageSenderSuccessOutput<Message>> {
    const message = {
      messageId: crypto.randomUUID(),
      sentAt: new Date().toISOString(),
      channel: this.name,
      principal: this.principal,
      ...addTraceContextToMessage(input),
    }

    this.messages.push(message as Message)
    if (this.messages.length === this.maxBufferSize) {
      await this.flush()
    }

    return message
  }

  /**
   * Delivers all buffered messages. Messages queued while the flush runs (for
   * example a receiver that sends a reply) stay in the buffer for the next flush.
   */
  async flush(): Promise<void> {
    const items = this.messages
    this.messages = []
    for (const item of items) {
      await this._deliverMessage(item)
    }
  }

  /**
   * Called by the channel to deliver a message to all receivers.
   *
   * @internal
   * @param message
   */
  async _deliverMessage(message: Message): Promise<void> {
    for (const [index, receiver] of this.receivers.entries()) {
      let attempts = 0
      let result: MessageResult
      let disposition: MessageDisposition
      do {
        attempts++
        try {
          result = await receiver.onMessage(message)
        } catch (e: unknown) {
          result = MessageResult.fromError(e)
        }
        disposition = MessageResult.dispositionOf(result)
      } while (disposition === MessageDisposition.Retry && attempts < this.maxAttempts)

      if (disposition !== MessageDisposition.Acknowledge) {
        logger.error('Failed to deliver message to receiver', {
          messageId: message.messageId,
          channel: message.channel,
          attempts,
          result,
        })
        this.deadLetters.push({ message, receiver: index, attempts, result })
      }
    }
  }
}

/**
 * Returns a sender that queues the messages in an in-memory channel.
 *
 * @param channel - The channel
 */
export function createInMemoryChannelSender<Message extends BasicMessage<unknown, unknown> = BasicMessage>(
  channel: InMemoryChannel<Message>,
): MessageSender<Message> {
  return new MemoryChannelSender<Message>(channel)
}

class MemoryChannelSender<Message extends BasicMessage<unknown, unknown> = BasicMessage>
  implements MessageSender<Message>
{
  private readonly channel: InMemoryChannel<Message>

  constructor(channel: InMemoryChannel<Message>) {
    this.channel = channel
  }

  async sendMessage(
    message: MessageSenderInput<Message>,
    _?: MessageSenderOptions,
  ): Promise<MessageSenderSuccessOutput<Message>> {
    return await this.channel._queueMessage(message)
  }

  async sendMessageBatch(
    messages: MessageSenderInput<Message>[],
    _?: MessageSenderOptions,
  ): Promise<MessageSenderBatchOutput<Message>> {
    const results: (MessageSenderSuccessOutput<Message> | MessageSenderFaultOutput<Message>)[] = []
    for (const message of messages) {
      results.push(await this.channel._queueMessage(message))
    }
    return { results }
  }
}
