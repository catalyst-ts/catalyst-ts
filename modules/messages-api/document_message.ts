import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type { BasicMessage, BasicMessageAttributes } from './basic_message.ts'
import type { MessageExpiryAttributes, MessageSequenceAttributes } from './message_attributes.ts'

/**
 * An opinionated document message body, this message body does not indicate the format
 * of the document, it is best practice to add a format indicator attribute to the header
 * of the message, @see FormatIndicatorAttributes.
 */
export interface DocumentEnvelope<Data = unknown> {
  /**
   * The simple document id in the source system. The document id could also be a composite
   * key that includes the document type name (from the source system) and a unique
   * identifier for the document.
   */
  readonly documentId: string

  /**
   * The data of the document.
   */
  readonly data: Data
}

/**
 * An opinionated document message body. In addition to the id and data, it contains
 * an embedded schema. Embedding the schema with each message sent increases the size
 * of messages significantly. More concise ways of communicating the base format and
 * schema of a document is to add a schema foreign key attribute or a schema version
 * attribute, @see FormatIndicatorAttributes.
 */
export interface DocumentEnvelopeWithSchema<Data = unknown> {
  /**
   * The simple document id in the source system. The document id could also be a composite
   * key that includes the document type name (from the source system) and a unique
   * identifier for the document.
   */
  readonly documentId: string

  /**
   * The full schema of the data attribute of the message.
   */
  readonly schema: string

  /**
   * The data of the document.
   */
  readonly data: Data
}

/**
 * Attributes that may be included in a Document Message Header.
 * May include message sequence attributes.
 */
export type DocumentMessageAttributes = BasicMessageAttributes &
  Partial<MessageSequenceAttributes> &
  Partial<MessageExpiryAttributes>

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
 * to receive the content. Less frequently, it may have expiry times, because the document may not be
 * relevant after a certain time.
 *
 * This is the Document Message pattern from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/DocumentMessage.html
 */
export interface DocumentMessage<Body = DocumentEnvelope, Principal = SecurityPrincipal>
  extends BasicMessage<Body, Principal, DocumentMessageAttributes> {}
