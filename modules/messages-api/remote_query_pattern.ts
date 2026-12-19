import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type { CommandMessageAttributes } from './command_message.ts'
import type { DocumentEnvelope, DocumentMessageAttributes } from './document_message.ts'
import type { BasicMessage } from './basic_message.ts'
import type { CorrelationIdentifierAttributes, ReturnAddressAttributes } from './message_attributes.ts'

/**
 * An opinionated body of a Remote Query request, containing the query and its arguments.
 */
export interface RemoteQuery<Parameters = Record<string, unknown>> {
  /**
   * The query to be executed.
   */
  readonly query: string

  /**
   * The arguments to pass to the query.
   */
  readonly parameters: Parameters
}

/**
 * Attributes that may be included in a Remote Query Request Header.
 * The header for a Remote Query request.
 * Extends CommandMessageHeader and includes a return address and optional correlation identifier.
 */
export type RemoteQueryMessageAttributes = CommandMessageAttributes &
  ReturnAddressAttributes &
  CorrelationIdentifierAttributes

/**
 * A Remote Query Request Message instructs the receiver to execute a query and return the results.
 * The sender expects a reply containing the data retrieved by the query. This follows the Request-Reply
 * pattern, where the request is a command message, and the reply is a document message.
 *
 * Remote query requests are typically sent over point-to-point channels to a specific receiver capable
 * of processing the query. Guaranteed delivery is important because the sender relies on the receiver to
 * execute the query and provide the results.
 *
 * The `RemoteQueryMessage` includes a return address in the header, indicating where the receiver should
 * send the reply. A correlation identifier is used to match the reply with the original request, allowing
 * the sender to associate responses with their corresponding queries.
 *
 * The message may have an expiration time if the query results are only relevant within a certain timeframe.
 * The sender may not want the receiver to execute the query after the expiration time has passed.
 *
 * This is the request of the Messaging Query type of Request-Reply, from Enterprise Integration Patterns.
 * See also `RPCMessage` (Messaging RPC) and `NotifyMessage` (Notify/Acknowledge).
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/RequestReply.html
 */
export interface RemoteQueryMessage<Body = RemoteQuery, Principal = SecurityPrincipal>
  extends BasicMessage<Body, Principal, RemoteQueryMessageAttributes> {}

/**
 * Attributes that may be included in a Remote Query Reply Header.
 * The header for a Remote Query reply.
 * Extends DocumentMessageHeader and includes a correlation identifier.
 */
export type QueryResultMessageAttributes = DocumentMessageAttributes & CorrelationIdentifierAttributes

/**
 * A Remote Query Reply Message contains the results of executing a query requested by a `RemoteQueryMessage`.
 * It is sent by the receiver back to the sender, providing the data retrieved by the query. The reply could
 * be a single document or a sequence of documents, depending on the query results.
 *
 * Remote query replies are sent over point-to-point channels, directed to the return address specified in
 * the original request's header. The reply message includes a correlation identifier that matches the one
 * provided in the request, allowing the sender to associate the reply with the original query.
 *
 * Guaranteed delivery of the reply message is important because the sender relies on receiving the query results
 * to proceed with its processing. The reply may include data sets, status information, or other relevant details
 * obtained from the query execution.
 *
 * This is the reply of the Messaging Query type of Request-Reply, from Enterprise Integration Patterns: a
 * Document Message.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/RequestReply.html
 */
export interface QueryResultMessage<Body = DocumentEnvelope, Principal = SecurityPrincipal>
  extends BasicMessage<Body, Principal, QueryResultMessageAttributes> {}
