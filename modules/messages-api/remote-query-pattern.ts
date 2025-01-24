import { CommandMessageHeaderAttributes } from './command-intent'
import { DocumentBody, DocumentMessageHeaderAttributes } from './document-intent'
import { Message, MessageHeader } from './basic-message'
import { CorrelationIdentifierAttributes, ReturnAddressAttributes } from './message-attributes'

/**
 * An opinionated body of a Remote Query request, containing the query and its arguments.
 */
export interface RemoteQueryBody<Parameters = Record<string, unknown>> {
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
 */
export type RemoteQueryRequestHeaderAttributes =
  & CommandMessageHeaderAttributes
  & ReturnAddressAttributes
  & CorrelationIdentifierAttributes

/**
 * The header for a Remote Query request.
 * Extends CommandMessageHeader and includes a return address and optional correlation identifier.
 */
export interface RemoteQueryRequestHeader<Attributes = RemoteQueryRequestHeaderAttributes>
  extends MessageHeader<Attributes> {}

/**
 * A Remote Query Request Message instructs the receiver to execute a query and return the results.
 * The sender expects a reply containing the data retrieved by the query. This follows the Request-Reply
 * pattern, where the request is a command message, and the reply is a document message.
 *
 * Remote query requests are typically sent over point-to-point channels to a specific receiver capable
 * of processing the query. Guaranteed delivery is important because the sender relies on the receiver to
 * execute the query and provide the results.
 *
 * The `RemoteQueryRequest` includes a return address in the header, indicating where the receiver should
 * send the reply. A correlation identifier is used to match the reply with the original request, allowing
 * the sender to associate responses with their corresponding queries.
 *
 * The message may have an expiration time if the query results are only relevant within a certain timeframe.
 * The sender may not want the receiver to execute the query after the expiration time has passed.
 */
export interface RemoteQueryRequest<Body = RemoteQueryBody, Header = RemoteQueryRequestHeader>
  extends Message<Body, Header> {}

/**
 * Attributes that may be included in a Remote Query Reply Header.
 */
export type RemoteQueryReplyHeaderAttributes = DocumentMessageHeaderAttributes & CorrelationIdentifierAttributes

/**
 * The header for a Remote Query reply.
 * Extends DocumentMessageHeader and includes a correlation identifier.
 */
export interface RemoteQueryReplyHeader<Attributes = RemoteQueryReplyHeaderAttributes>
  extends MessageHeader<Attributes> {}

/**
 * A Remote Query Reply Message contains the results of executing a query requested by a `RemoteQueryRequest`.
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
 */
export interface RemoteQueryReply<Body = DocumentBody, Header = RemoteQueryReplyHeader> extends Message<Body, Header> {}
