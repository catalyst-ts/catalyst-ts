import { BasicMessage } from './basic-message.ts'
import { ExceptionDetails } from './exception.ts'

/**
 * Indicates the processing status of a message.
 */
export enum ProcessingStatus {
  /**
   * Indicates the message was successfully processed.
   */
  Success = 'Success',

  /**
   * Indicates the message was skipped (usually because it has already been received).
   */
  Skipped = 'Skipped',

  /**
   * Indicates a system failure or technical issue in the receiver's system.
   */
  Fault = 'Fault',

  /**
   * Indicates an error due to incorrect message format, business rule violation, or invalid data.
   */
  Error = 'Error',
}

/**
 * A result of a message being processed by the receiver.
 */
export interface MessageResult {
  /**
   * The processing status of the message
   */
  readonly status: ProcessingStatus

  /**
   * Additional details about the message processing, such as error codes, messages, etc.
   */
  readonly details?: ExceptionDetails
}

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
