import type { BasicMessage } from './basic_message.ts'
import type { MessageResult } from './message_result.ts'
import type { DocumentSequenceMessage } from './document_sequence.ts'

/**
 * A technology agnostic controller to receive messages on a channel. The channel may be a
 * point-to-point channel, publish-subscribe channel or an event-bus.
 */
export interface MessageChannelReceiver<Message extends BasicMessage = BasicMessage> {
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
