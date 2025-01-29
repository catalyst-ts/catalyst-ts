import type { SecurityPrincipal } from '@catalyst/security-principal'

import type { DocumentMessageAttributes } from './document_intent.ts'
import type { BasicMessage } from './basic_message.ts'
import type { CorrelationIdentifierAttributes, MessageExceptionAttributes } from './message_attributes.ts'

/**
 * A common structure for exceptions.
 */
export interface ExceptionDetails {
  /**
   * A code representing the type of faulure.
   */
  readonly code?: string

  /**
   * A human-readable message describing the failure.
   */
  readonly message: string
}

/**
 * An oppinionated exception message body, applicable in request-response patterns.
 */
export interface ExpandedExceptionDetails extends ExceptionDetails {
  /**
   * Optional stack trace information for debugging.
   * This is typically included in development environments but not in production.
   */
  readonly stackTrace?: string

  /**
   * Additional attributes associated with the exception.
   */
  readonly attributes?: { [key: string]: unknown }
}

/**
 * The header for an exception message in a request-response pattern.
 * Extends DocumentMessageHeader and includes correlation and exception attributes.
 */
export type ExceptionMessageAttributes =
  & DocumentMessageAttributes
  & CorrelationIdentifierAttributes
  & MessageExceptionAttributes

/**
 * An Exception Message indicates that an exception occurred when the receiver was processing the contents of the
 * request in a request-response pattern. Instead of a successful reply, the receiver sends an exception message
 * back to the sender, providing details about the exception encountered.
 *
 * Exception messages are sent over point-to-point channels to the return address specified in the original request.
 * The exception message includes a correlation identifier matching the request, enabling the sender to associate
 * the exception with the original request.
 *
 * The exception message contains information such as exception codes, messages, and possibly additional attributes
 * to aid in diagnosing the issue. Proper handling of exception messages allows the sender to react appropriately
 * to failures in query execution, such as retrying the query, alerting users, or logging the exception.
 *
 * Guaranteed delivery of exception messages is important to ensure that the sender is aware of issues and can
 * take necessary actions to address them.
 */
export interface ExceptionMessage<
  Body = ExceptionDetails,
  Attributes = ExceptionMessageAttributes,
  Principal = SecurityPrincipal,
> extends BasicMessage<Body, Attributes, Principal> {}
