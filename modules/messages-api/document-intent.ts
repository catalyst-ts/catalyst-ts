import { Message, MessageHeader } from './basic-message'
import { MessageAttributes, MessageExpiryAttributes, MessageSequenceAttributes } from './message-attributes'

/**
 * An opinionated document message body, containing the document ID and its data.
 */
export interface DocumentBody<Data = unknown> {
  /**
   * The type of the document. This can be a type reference, an uri, or a schema.
   */
  readonly type: string

  /**
   * The unique identifier of the document will likely be a composite key that includes the
   * document type and a unique identifier for the document.
   */
  readonly id: string

  /**
   * The data of the document.
   */
  readonly data: Data
}

/**
 * Attributes that may be included in a Document Message Header.
 */
export type DocumentMessageHeaderAttributes =
  & MessageAttributes
  & Partial<MessageSequenceAttributes>
  & Partial<MessageExpiryAttributes>

/**
 * Represents the header for a Document Message, which carries data without specifying how it should be processed.
 * May include message sequence attributes.
 */
export interface DocumentMessageHeader<Attributes = DocumentMessageHeaderAttributes>
  extends MessageHeader<Attributes> {}

/**
 * Document messages are similar to event messages, but the difference is in timing and content.
 *
 * The important part of a document message is the content, it is important to successfully deliver
 * the content to the receiver. However, event messages are about notifying the receiver of something
 * that happened in the sender's context.
 *
 * Document messages are usually sent over point-to-point channels, but can also be sent over
 * publish-subscribe channels. Document messages are about the sender sending the receiver some
 * information without knowledge of what the receiver will do with it (if anything).
 *
 * Guaranteed delivery is important for document messages, because the sender expects the receiver
 * to receive the content. However, it may have expiry times, because the document may not be
 * relevant after a certain time.
 */
export interface DocumentMessage<Body = DocumentBody, Header = DocumentMessageHeader> extends Message<Body, Header> {}
