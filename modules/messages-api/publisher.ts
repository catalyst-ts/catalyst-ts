import type { EventMessage } from './event_message.ts'
import { asMessageReceiver, type MessageReceiver, type ReceiverFn } from './message_receiver.ts'
import { MessageResult } from './message_result.ts'
import type {
  MessageSenderBatchOutput,
  MessageSenderInput,
  MessageSenderOptions,
  MessageSenderSuccessOutput,
} from './message_sender.ts'
import { addTraceContextToMessage } from './trace_propagation.ts'

/**
 * Publishes Event Messages to a topic: a Publish-Subscribe Channel that delivers a copy of each event to every
 * subscriber. Use it for fan-out, where the publisher does not know the receivers. Point-to-point messages
 * (commands, requests) use a `MessageSender`.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/PublishSubscribeChannel.html
 *
 * @template Event - The event message type
 */
export interface Publisher<
  Event extends EventMessage<unknown, unknown> = EventMessage,
  Options = MessageSenderOptions,
> {
  publish(event: MessageSenderInput<Event>, options?: Options): Promise<MessageSenderSuccessOutput<Event>>
  publishBatch(events: MessageSenderInput<Event>[], options?: Options): Promise<MessageSenderBatchOutput<Event>>
}

/**
 * The result of a delivery to one subscriber of an {@link createInMemoryTopic}.
 */
export interface TopicDelivery<Event> {
  readonly event: Event
  readonly subscriber: number
  readonly result: MessageResult
}

/**
 * An in-memory topic for tests and development, from {@link createInMemoryTopic}.
 *
 * @template Event - The event message type
 */
export interface InMemoryTopic<Event extends EventMessage<unknown, unknown> = EventMessage> extends Publisher<Event> {
  readonly name: string
  readonly deliveries: TopicDelivery<Event>[]
  /**
   * Adds a subscriber, and returns a function that removes it.
   */
  subscribe(receiver: MessageReceiver<Event> | ReceiverFn<Event>): () => void
}

/**
 * An in-memory topic for tests and development. Each published event is delivered at once to every subscriber.
 * The results of the deliveries are kept in `deliveries`.
 */
export function createInMemoryTopic<Event extends EventMessage<unknown, unknown> = EventMessage>(
  name: string,
  principal: Event['principal'],
): InMemoryTopic<Event> {
  return new MemoryTopic<Event>(name, principal)
}

class MemoryTopic<Event extends EventMessage<unknown, unknown> = EventMessage> implements InMemoryTopic<Event> {
  readonly name: string
  readonly #principal: Event['principal']
  readonly #subscribers: (MessageReceiver<Event> | undefined)[] = []
  readonly deliveries: TopicDelivery<Event>[] = []

  constructor(name: string, principal: Event['principal']) {
    this.name = name
    this.#principal = principal
  }

  /**
   * Adds a subscriber, and returns a function that removes it.
   */
  subscribe(receiver: MessageReceiver<Event> | ReceiverFn<Event>): () => void {
    const index = this.#subscribers.push(asMessageReceiver(receiver)) - 1
    return () => {
      this.#subscribers[index] = undefined
    }
  }

  async publish(
    event: MessageSenderInput<Event>,
    _options?: MessageSenderOptions,
  ): Promise<MessageSenderSuccessOutput<Event>> {
    const message = {
      messageId: crypto.randomUUID(),
      sentAt: new Date().toISOString(),
      channel: this.name,
      principal: this.#principal,
      ...addTraceContextToMessage(event),
    } as Event
    for (const [subscriber, receiver] of this.#subscribers.entries()) {
      if (receiver === undefined) continue
      let result: MessageResult
      try {
        result = await receiver.onMessage(message)
      } catch (error: unknown) {
        result = MessageResult.fromError(error)
      }
      this.deliveries.push({ event: message, subscriber, result })
    }
    return message
  }

  async publishBatch(
    events: MessageSenderInput<Event>[],
    options?: MessageSenderOptions,
  ): Promise<MessageSenderBatchOutput<Event>> {
    const results: MessageSenderSuccessOutput<Event>[] = []
    for (const event of events) {
      results.push(await this.publish(event, options))
    }
    return { results }
  }
}
