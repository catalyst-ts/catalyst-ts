/**
 * Additional metadata about the message can be added as key-value pairs.
 * These are application-specific attributes that provide extra information about the message.
 */
export interface MessageAttributes {
  readonly [key: string]: string | boolean | number
}

/**
 * An attribute that indicates the version of the message format. Both the sender and receiver
 * need to aggree on the format of the different message versions. The sender and receiver
 * do not need access to a shared respository with message formats.
 */
export interface SchemaVersionAttributes {
  readonly schemaVersion: string
}

/**
 * An attribute that indicates the location of the schema that describes the message format.
 * The foreign key is very compact and points to a common location for the schemas. The
 * sender and receiver can retrieve the much larger schema document from a shared repository.
 */
export interface SchemaForeignKeyAttributes {
  readonly schemaLocation: string
}

/**
 * A variation of the schema foreign key attribute that uses the the HTTP content-type
 * field spec (RFC7231, RFC6838) to define the media type (json, xml, csv, etc) and the
 * schema location. A common parameter to use is the `profile` parameter. For example:
 * `application/json; profile="https://schemas.org/document-123.json"`
 *
 * Alternatively a custom media type can be defined and indicate the base type with `+`
 * suffix, for example:
 * `application/vnd.example.user+json`
 */
export interface MimeTypeAttributes {
  readonly contentType: string
}

/**
 * To distinguish between different versions of a message, a format indicator is added to
 * help receivers to distinguish between different versions of a message when more than
 * one format or version of a message is sent on the same channel.
 *
 * An alternative method to share the schema is to embed it in the body of the message,
 * @see DocumentBodyWithSchema. Since this increases the size of each of the messages,
 * it is only desirable when it is not practical to use one of the methods included here.
 *
 * This is the Format Indicator pattern from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/FormatIndicator.html
 */
export type FormatIndicatorAttributes = SchemaVersionAttributes | SchemaForeignKeyAttributes | MimeTypeAttributes

/**
 * Attributes used to set an expiration time on a message.
 * Useful when messages become irrelevant after a certain time.
 *
 * This is the Message Expiration pattern from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/MessageExpiration.html
 */
export interface MessageExpiryAttributes {
  /**
   * The ISO 8601 date and time string when the message should expire.
   */
  readonly expireAt: string
}

/**
 * Sometimes a large amount of data needs to be sent via a channel, it may be impractical to send
 * it all in one message. In this case, the data can be split into multiple messages and sent as a
 * sequence.
 *
 * The sequenceId is a unique identifier for the sequence of messages. The sequenceIndex is the
 * index of the message in the sequence, starting at 0. The sequenceLength is the total number of
 * messages in the sequence.
 *
 * The alternative is to use a 'claim check' pattern, where the message contains a reference to
 * the data in a shared repository, rather than the data itself.
 *
 * This is the Message Sequence pattern from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/MessageSequence.html
 */
export interface MessageSequenceAttributes {
  /**
   * A unique identifier for the sequence of messages, assigned by the sender.
   */
  readonly sequenceId: string

  /**
   * The index of the message in the sequence, starting at 0.
   */
  readonly sequenceIndex: number

  /**
   * The total number of messages in the sequence.
   */
  readonly sequenceLength: number
}

/**
 * Used in the request-reply pattern to correlate a reply message with the original request message.
 * In the request message, the correlationId is optional; if not set, the messageId of the request message is used.
 * In the reply message, the correlationId is required.
 *
 * This is the Correlation Identifier pattern from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/CorrelationIdentifier.html
 */
export interface CorrelationIdentifierAttributes {
  /**
   * An identifier used to correlate a reply message with the original request message.
   */
  readonly correlationId: string
}

/**
 * Specifies where a reply message should be sent in the request-reply pattern.
 *
 * This is the Return Address pattern from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/ReturnAddress.html
 */
export interface ReturnAddressAttributes {
  /**
   * The address where the reply message should be sent.
   */
  readonly returnAddress: string
}

/**
 * Exception types classified as either a 'Fault' or an 'Error'.
 */
export type ExceptionType = 'Fault' | 'Error'

/**
 * Exception types classified as either a 'Fault' or an 'Error'.
 */
export const ExceptionType = {
  /**
   * Indicates a system failure or technical issue in the receiver's system.
   */
  Fault: 'Fault',

  /**
   * Indicates an error due to incorrect message format, business rule violation, or invalid data.
   */
  Error: 'Error',
} as const satisfies Record<string, ExceptionType>

/**
 * Attributes that identify the failure type encountered while processing a message.
 */
export interface MessageExceptionAttributes {
  /**
   * The type of failure that occurred.
   */
  readonly exceptionType: ExceptionType
}

/**
 * Attributes that are used to verify the integrity of a message.
 */
export interface MessageIntegrityAttributes {
  /**
   * A digest (hash) of the message body or part thereof, used for integrity verification or
   * content based de-duplication.
   */
  readonly bodyDigest?: string

  /**
   * The algorithm used to generate the digest, e.g., SHA-256, SHA-512, MD5.
   */
  readonly bodyDigestAlgorithm?: string
}

/**
 * A physical id will be the message id assigned to the message by the underlying messaging
 * system. But in some cases you want to assign an identifier that makes sense from an application
 * perspective. In messaging systems where the same message may be send / delivered more than
 * once, this ID is useful to ensure each message is processed exactly once.
 */
export interface LogicalIdAttributes {
  /**
   * The identifier assigned to the message by the application.
   */
  readonly logicalId: string
}

// TODO: ROUTING SLIP ATTRIBUTES
