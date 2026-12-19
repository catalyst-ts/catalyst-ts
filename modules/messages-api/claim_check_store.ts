import type { BasicMessage } from './basic_message.ts'
import type { MessageSenderInput } from './message_sender.ts'

/**
 * Represents a reference to a stored message body.
 * Used in the claim check pattern to handle large messages by storing them
 * externally and passing a reference/pointer to the storage location.
 */
export interface ClaimCheck {
  readonly location: string
}

/**
 * Handles storing and retrieving message bodies using the claim check pattern.
 * This pattern is useful when dealing with large messages that shouldn't be
 * passed directly through message channels.
 *
 * This is the store of the Claim Check pattern from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/StoreInLibrary.html
 */
export interface ClaimCheckStore {
  /**
   * Stores a message body and returns a claim check reference.
   * Use this when sending large messages to avoid passing them directly through the message channel.
   *
   * @param message The original message with its full body
   * @returns A new message containing a claim check reference to the stored body
   */
  storeMessageBody: <Body = unknown>(
    message: MessageSenderInput<BasicMessage<Body>>,
  ) => Promise<MessageSenderInput<BasicMessage<ClaimCheck>>>

  /**
   * Retrieves the original message body using a claim check reference.
   * Use this when receiving messages to get the full content that was stored.
   *
   * @param message The message containing the claim check reference
   * @returns The original message with its full body
   */
  retrieveMessageBody: <Body = unknown>(message: BasicMessage<ClaimCheck>) => Promise<BasicMessage<Body>>
}
