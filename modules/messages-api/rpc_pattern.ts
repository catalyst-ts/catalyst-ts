import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type { CommandMessageAttributes } from './command_message.ts'
import type { BasicMessage } from './basic_message.ts'
import type { CorrelationIdentifierAttributes, ReturnAddressAttributes } from './message_attributes.ts'
import type { DocumentMessageAttributes } from './document_message.ts'

/**
 * An opinionated body of an RPC request, containing the procedure name and its arguments.
 */
export interface RPC<Parameters = Record<string, unknown>> {
  /**
   * The name of the procedure to invoke.
   */
  readonly procedure: string

  /**
   * The parameters to pass to the procedure.
   */
  readonly parameters: Parameters
}

/**
 * Attributes for a Remote Procedure Invocation request.
 * The header for a Remote Procedure Invocation request.
 * Extends CommandMessageHeader and includes a return address and optional correlation identifier.
 */
export type RPCMessageAttributes = CommandMessageAttributes & ReturnAddressAttributes & CorrelationIdentifierAttributes

/**
 * An RPC (Remote Procedure Call) request message instructs the receiver to execute a specific procedure
 * or function with the provided parameters. The sender expects a reply containing the result of the procedure
 * execution. This follows the Request-Reply pattern, where the request is a command message, and the reply
 * is a document message.
 *
 * RPC requests are typically sent over point-to-point channels to ensure the message reaches a specific
 * receiver capable of handling the procedure invocation. Guaranteed delivery is crucial because the sender
 * relies on the receiver to perform the requested action and provide a response.
 *
 * The `RPCMessage` includes a return address in the header, indicating where the receiver should send the reply.
 * A correlation identifier is also used to match the reply with the original request, enabling the sender
 * to associate responses with their corresponding requests.
 *
 * The message may have an expiration time, after which the sender may no longer require the procedure to be
 * executed.
 *
 * This is the request of the Messaging RPC type of Request-Reply, from Enterprise Integration Patterns.
 * See also `RemoteQueryMessage` (Messaging Query) and `NotifyMessage` (Notify/Acknowledge).
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/RequestReply.html
 */
export interface RPCMessage<Body = RPC, Principal = SecurityPrincipal>
  extends BasicMessage<Body, Principal, RPCMessageAttributes> {}

/**
 * An opinionated body of an RPC reply, containing the result of the procedure execution.
 */
export interface RPCResult<Result = unknown> {
  /**
   * The result is like the output of a method call, a single value or void. If the procedure returns multiple
   * values, they are contained in an array. If the procedure failed an ExceptionMessage will be returned on
   * the same channel as this reply would be sent.
   */
  readonly result: Result
}

/**
 * Attributes for an RPC reply: the attributes of a Document Message and a Correlation Identifier.
 */
export type RPCResultMessageAttributes = DocumentMessageAttributes & CorrelationIdentifierAttributes

/**
 * An RPC (Remote Procedure Call) reply message contains the result of executing a procedure invoked by an
 * `RPCMessage`. It is sent by the receiver back to the sender, providing the outcome of the procedure execution,
 * which may include return values or output data.
 *
 * RPC replies are sent over point-to-point channels, typically directed to the return address specified in
 * the original `RPCMessage`. The reply message includes a correlation identifier that matches the one
 * provided in the request, allowing the sender to associate the reply with the original request.
 *
 * Guaranteed delivery of the reply message is important because the sender relies on receiving the result of the
 * procedure execution to proceed with its processing. The reply may also include additional metadata or attributes
 * relevant to the procedure's outcome.
 *
 * This is the reply of the Messaging RPC type of Request-Reply, from Enterprise Integration Patterns: a Document
 * Message.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/RequestReply.html
 */
export interface RPCResultMessage<Body = RPCResult, Principal = SecurityPrincipal>
  extends BasicMessage<Body, Principal, RPCResultMessageAttributes> {}
