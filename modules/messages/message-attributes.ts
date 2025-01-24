/**
 * Additional metadata about the message can be added as key-value pairs.
 * These are application-specific attributes that provide extra information about the message.
 */
export interface MessageAttributes {
  readonly [key: string]: string | boolean | number
}

/**
 * To indicate the format of the message there are three options (either in the header or the
 * message itself):
 *  - The message can contain a version number that indicates the version of the message format.
 *  - The message can contain a reference to the schema that describes the message format.
 *  - The message itself can contain the format document (schema).
 */
export interface FormatIndicatorAttributes {
  /**
   * The MIME type of the message body, e.g., application/json, application/xml, text/plain.
   */
  readonly contentType: string

  /**
   * The version of the message format.
   */
  readonly version?: string

  /**
   * The location of the schema that describes the message format.
   */
  readonly schema?: string
}

/**
 * Attributes used to set an expiration time on a message.
 * Useful when messages become irrelevant after a certain time.
 */
export interface MessageExpirationAttributes {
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
 * index of the message in the sequence, starting at 0. The sequenceSize is the total number of
 * messages in the sequence.
 *
 * The alternative is to use a 'claim check' pattern, where the message contains a reference to
 * the data in a shared repository, rather than the data itself.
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
  readonly sequenceSize: number
}

/**
 * Used in the request-reply pattern to correlate a reply message with the original request message.
 * In the request message, the correlationId is optional; if not set, the messageId of the request message is used.
 * In the reply message, the correlationId is required.
 */
export interface CorrelationIdentifierAttributes {
  /**
   * An identifier used to correlate a reply message with the original request message.
   */
  readonly correlationId: string
}

/**
 * Specifies where a reply message should be sent in the request-reply pattern.
 */
export interface ReturnAddressAttributes {
  /**
   * The address where the reply message should be sent.
   */
  readonly replyTo: string
}

/**
 * Error types classified as either a 'Fault' or an 'Error'.
 * A 'Fault' is caused by a system failure or technical issue in the receiver's system,
 * while an 'Error' is caused by incorrect message format, business rule violations, or invalid data.
 */
export const ErrorType = {
  /**
   * Indicates a system failure or technical issue in the receiver's system.
   */
  Fault: 'Fault',

  /**
   * Indicates an error due to incorrect message format, business rule violation, or invalid data.
   */
  Error: 'Error',
} as const
export type ErrorType = typeof ErrorType[keyof typeof ErrorType] // eslint-disable-line @typescript-eslint/no-redeclare

/**
 * Attributes that identify the error type encountered while processing a message.
 */
export interface MessageErrorAttributes {
  /**
   * The type of error that occurred.
   */
  readonly errorType: ErrorType
}

export interface BodyDigestAttributes {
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


//
  // /**
  //  * The signature of the sender of the message.
  //  */
  // readonly senderSignature?: string


// TODO SQS header digest
  // /**
  //  * A digest (hash) of the message header or part thereof, used for integrity verification.
  //  */
  // readonly digestOfHeader?: string

