import { BasicMessage } from './basic-message.ts'
import { MessageChannelReceiver } from './message-channel-receiver.ts'
import {
  MessageChannelSender,
  SendMessageBatchOutput,
  SendMessageFaultOutput,
  SendMessageInput,
  SendMessageOptions,
  SendMessageSuccessOutput,
} from './message-channel-sender.ts'

/**
 * An in-memory channel for testing and development purposes.
 */
export class InMemoryChannel<Message extends BasicMessage = BasicMessage> {
  private readonly receivers: Array<MessageChannelReceiver<Message>>
  private messages: Array<Message>

  /**
   * Creates a new instance of the channel.
   *
   * @param maxBufferSize - The maximum number of messages that are cached before they are 'flushed'
   */
  constructor(
    private readonly name: string,
    private readonly principal: string,
    private readonly maxBufferSize: number = 1,
  ) {
    this.messages = []
    this.receivers = []
  }

  /**
   * Adds a receiver to the channel.
   *
   * @param receiver - The receiver to add
   */
  addReceiver(receiver: MessageChannelReceiver<Message>): void {
    this.receivers.push(receiver)
  }

  /**
   * Called by the InMemoryChannelSender to queue a message.
   *
   * @internal
   * @param message
   */
  async _queueMessage(input: SendMessageInput<Message>): Promise<SendMessageSuccessOutput<Message>> {
    const message = {
      messageId: String(Math.trunc(Math.random() * 100_000)),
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

  async flush(): Promise<void> {
    const items = this.messages
    for (let i: number = 0; i < items.length; i++) {
      const item = items[i]
      await this._deliverMessage(item)
      this.messages = this.messages.filter((m) => m !== item)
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
        console.error(e)
        // TODO print. Discarding the result, there is no dead letter queue.
      }
    }
  }
}

/**
 * An in-memory channel sender, will queue messages with an in memory channel.
 */
export class InMemoryChannelSender<Message extends BasicMessage = BasicMessage>
  implements MessageChannelSender<Message> {
  constructor(private readonly channel: InMemoryChannel<Message>) {}

  async sendMessage(
    message: SendMessageInput<Message>,
    options?: SendMessageOptions | undefined,
  ): Promise<SendMessageSuccessOutput<Message>> {
    return await this.channel._queueMessage(message)
  }

  async sendMessageBatch(
    messages: SendMessageInput<Message>[],
    options?: SendMessageOptions | undefined,
  ): Promise<SendMessageBatchOutput<Message>> {
    const results: (SendMessageSuccessOutput<Message> | SendMessageFaultOutput<Message>)[] = []
    for (const message of messages) {
      results.push(await this.channel._queueMessage(message))
    }
    return { results }
  }
}
