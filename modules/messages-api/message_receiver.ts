import type { BasicMessage } from './basic_message.ts'
import type { MessageResult } from './message_result.ts'

/**
 * A technology agnostic controller to receive messages on a channel. The channel may be a
 * point-to-point channel, publish-subscribe channel or an event-bus.
 *
 * This is the Event-Driven Consumer pattern from Enterprise Integration Patterns: the messaging system calls
 * `onMessage` when a message arrives.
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
