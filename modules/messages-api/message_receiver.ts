import type { BasicMessage } from './basic_message.ts'
import type { MessageResult } from './message_result.ts'

/**
 * A technology agnostic controller to receive messages on a channel. The channel may be a
 * point-to-point channel, publish-subscribe channel or an event-bus.
 *
 * This is the Event-Driven Consumer pattern from Enterprise Integration Patterns: the messaging system calls
 * `onMessage` when a message arrives. A plain function is also a receiver: see {@link ReceiverFn}.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/EventDrivenConsumer.html
 */
export interface MessageReceiver<Message extends BasicMessage<unknown, unknown> = BasicMessage> {
  /**
   * This method will be called by the framework or the underlying messaging system to deliver
   * a message to the application.
   *
   * If the application throws, it will be considerred to be a technical issue or system failure.
   * To indicate a business rule violation, or invallid data, return a status of `ProcessingStatus.Error`
   *
   * @param message
   * @returns
   */
  onMessage: (message: Message) => Promise<MessageResult>
}

/**
 * A receiver as a plain function: the same as the `onMessage` method of a {@link MessageReceiver}. Dispatchers,
 * channels, topics and `processBatch` of `@catalyst-ts/messages-controller` accept it where they accept a receiver.
 *
 * @example
 * ```typescript
 * dispatcher.route('orders', async (message) => {
 *   await orders.save(message.body)
 *   return MessageResult.success()
 * })
 * ```
 */
export type ReceiverFn<Message extends BasicMessage<unknown, unknown> = BasicMessage> = (
  message: Message,
) => Promise<MessageResult>

/**
 * Returns the receiver of a {@link ReceiverFn} or of a {@link MessageReceiver}. A receiver object is returned as it
 * is.
 *
 * @param receiver - The receiver function or object
 * @returns The receiver object
 */
export function asMessageReceiver<Message extends BasicMessage<unknown, unknown> = BasicMessage>(
  receiver: MessageReceiver<Message> | ReceiverFn<Message>,
): MessageReceiver<Message> {
  if (typeof receiver === 'function') {
    return { onMessage: receiver }
  }
  if (typeof (receiver as { onMessage?: unknown } | undefined)?.onMessage !== 'function') {
    throw new Error('A receiver needs an onMessage method')
  }
  return receiver
}
