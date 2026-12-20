import type { BasicMessage } from './basic_message.ts'
import { asMessageReceiver, type MessageReceiver, type ReceiverFn } from './message_receiver.ts'
import { MessageResult } from './message_result.ts'

/**
 * Options for {@link createMessageDispatcher}.
 */
export interface MessageDispatcherOptions<Message extends BasicMessage<unknown, unknown>> {
  /**
   * Gives the route of a message. The default is the channel name.
   */
  readonly route?: (message: Message) => string
  /**
   * Finds a receiver for a route that has no registered receiver, for example from the registry. Its result is not
   * cached, so it can use Event-scoped components.
   */
  readonly resolve?: (
    route: string,
    message: Message,
  ) => Promise<MessageReceiver<Message> | ReceiverFn<Message> | undefined>
}

/**
 * Routes each message to the receiver for its route, from {@link createMessageDispatcher}.
 *
 * @template Message - The message type
 */
export interface MessageDispatcher<Message extends BasicMessage<unknown, unknown> = BasicMessage>
  extends MessageReceiver<Message> {
  /**
   * Adds the receiver for a route. A route has one receiver.
   */
  route(route: string, receiver: MessageReceiver<Message> | ReceiverFn<Message>): this
  /** The routes with a registered receiver. */
  routes(): string[]
}

/**
 * Routes each message to the receiver for its channel (or another route), so one function can consume several
 * channels. A message with no receiver gets an Error result (`NoReceiver`), so it goes to the dead letter channel
 * and is not retried.
 *
 * This is a Message Dispatcher from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/MessageDispatcher.html
 *
 * @example
 * ```typescript
 * const dispatcher = createMessageDispatcher()
 *   .route('orders', ordersReceiver)
 *   .route('payments', paymentsReceiver)
 * const result = await processBatch(messages, dispatcher)
 * ```
 */
export function createMessageDispatcher<Message extends BasicMessage<unknown, unknown> = BasicMessage>(
  options: MessageDispatcherOptions<Message> = {},
): MessageDispatcher<Message> {
  return new Dispatcher<Message>(options)
}

class Dispatcher<Message extends BasicMessage<unknown, unknown> = BasicMessage> implements MessageDispatcher<Message> {
  readonly #receivers = new Map<string, MessageReceiver<Message>>()
  readonly #options: MessageDispatcherOptions<Message>

  constructor(options: MessageDispatcherOptions<Message> = {}) {
    this.#options = options
  }

  /**
   * Adds the receiver for a route. A route has one receiver.
   */
  route(route: string, receiver: MessageReceiver<Message> | ReceiverFn<Message>): this {
    if (this.#receivers.has(route)) {
      throw new Error(`Route already has a receiver: '${route}'`)
    }
    this.#receivers.set(route, asMessageReceiver(receiver))
    return this
  }

  /** The routes with a registered receiver. */
  routes(): string[] {
    return [...this.#receivers.keys()]
  }

  async onMessage(message: Message): Promise<MessageResult> {
    const route = this.#options.route?.(message) ?? message.channel
    const receiver = this.#receivers.get(route) ?? (await this.#options.resolve?.(route, message))
    if (receiver === undefined) {
      return MessageResult.error({ code: 'NoReceiver', message: `No receiver for route: '${route}'` })
    }
    return await asMessageReceiver(receiver).onMessage(message)
  }
}
