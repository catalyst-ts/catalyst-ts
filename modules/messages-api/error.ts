import { DocumentMessageHeaderAttributes } from './document-intent'
import { Message, MessageHeader } from './basic-message'
import { CorrelationIdentifierAttributes, MessageErrorAttributes } from './message-attributes'

/**
 * An oppinionated error message body, applicable in request-response patterns.
 */
export interface ErrorMessageBody {
  /**
   * A code representing the type of error.
   */
  readonly code: string

  /**
   * A human-readable message describing the error.
   */
  readonly message: string

  /**
   * Optional stack trace information for debugging.
   * This is typically included in development environments but not in production.
   */
  readonly stackTrace?: string

  /**
   * Additional attributes associated with the error.
   */
  readonly attributes?: { [key: string]: any }
}

/**
 * Attributes for an error message header.
 */
export type ErrorMessageHeaderAttributes =
  & DocumentMessageHeaderAttributes
  & CorrelationIdentifierAttributes
  & MessageErrorAttributes

/**
 * The header for an error message in a request-response pattern.
 * Extends DocumentMessageHeader and includes correlation and error attributes.
 */
export interface ErrorMessageHeader<Attributes = ErrorMessageHeaderAttributes> extends MessageHeader<Attributes> {}

/**
 * An Error Message indicates that an error occurred during the execution of the response in a request-response
 * pattern. Instead of a successful reply, the receiver sends an error message back to the sender, providing
 * details about the error encountered.
 *
 * Error messages are sent over point-to-point channels to the return address specified in the original request.
 * The error message includes a correlation identifier matching the request, enabling the sender to associate
 * the error with the original request.
 *
 * The error message contains information such as error codes, messages, and possibly additional attributes
 * to aid in diagnosing the issue. Proper handling of error messages allows the sender to react appropriately
 * to failures in query execution, such as retrying the query, alerting users, or logging the error.
 *
 * Guaranteed delivery of error messages is important to ensure that the sender is aware of issues and can
 * take necessary actions to address them.
 */
export interface ErrorMessage<Body = ErrorMessageBody, Header = ErrorMessageHeader> extends Message<Body, Header> {}
