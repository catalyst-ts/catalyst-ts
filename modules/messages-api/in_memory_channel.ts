import type { BasicMessage } from './basic_message.ts'
import type { MessageReceiver } from './message_receiver.ts'
import type {
  MessageSender,
  MessageSenderBatchOutput,
  MessageSenderFaultOutput,
  MessageSenderInput,
  MessageSenderOptions,
  MessageSenderSuccessOutput,
} from './message_sender.ts'
import { _diag } from '@catalyst-ts/logger-api/internal'

/**
 * An in-memory channel for testing and development purposes.
 */
export class InMemoryChannel<Message extends BasicMessage<unknown, unknown> = BasicMessage> {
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

  constructor(name: string, principal: Message['principal'], maxBufferSize: number = 1) {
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
  addReceiver(receiver: MessageReceiver<Message>): void {
    this.receivers.push(receiver)
  }

  /**
   * Called by the InMemoryChannelSender to queue a message.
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
      ...input,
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
   * Called by the InMemoryChannel to deliver a message to all receivers.
   *
   * @internal
   * @param message
   */
  async _deliverMessage(message: Message): Promise<void> {
    for (const receiver of this.receivers) {
      try {
        const _ = await receiver.onMessage(message)
        // TODO print. Discarding the result, there is no dead letter queue.
      } catch (e: unknown) {
        _diag.error('Failed to deliver message to receiver', {
          error: e instanceof Error ? e.message : String(e),
          messageId: message.messageId,
          channel: message.channel,
        })
        // TODO print. Discarding the result, there is no dead letter queue.
      }
    }
  }
}

/**
 * An in-memory channel sender, will queue messages with an in memory channel.
 */
export class InMemoryChannelSender<Message extends BasicMessage<unknown, unknown> = BasicMessage>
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
