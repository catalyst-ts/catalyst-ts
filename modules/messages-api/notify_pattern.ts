import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type { BasicMessage } from './basic_message.ts'
import type { DocumentMessageAttributes } from './document_message.ts'
import type { EventMessageAttributes } from './event_message.ts'
import type { CorrelationIdentifierAttributes, ReturnAddressAttributes } from './message_attributes.ts'

/**
 * An opinionated body of a Notify message: the notification. It is often a short text, because the fact that the
 * notification was sent is more important than its content.
 */
export interface Notification {
  readonly message: string
}

/**
 * The attributes of a Notify message: the attributes of an Event Message, a Return Address and a Correlation
 * Identifier.
 */
export type NotifyMessageAttributes = EventMessageAttributes & ReturnAddressAttributes & CorrelationIdentifierAttributes

/**
 * The request of the **Notify/Acknowledge** type of Request-Reply, from Enterprise Integration Patterns (Hohpe and
 * Woolf). The book gives three types of Request-Reply: Messaging RPC (`RPCMessage`), Messaging Query
 * (`RemoteQueryMessage`) and Notify/Acknowledge. In Notify/Acknowledge, the requestor sends an Event Message to tell
 * the replier that something happened, and the replier sends back an acknowledgement.
 *
 * Like all Request-Reply messages, a Notify message goes to one replier, usually over a point-to-point channel. The
 * replier sends an `AcknowledgementMessage`, or an `ExceptionMessage`, to the Return Address, with the Correlation
 * Identifier of the notification.
 *
 * To inform many receivers without a reply (fan-out), send an `EventMessage` on a publish-subscribe channel instead.
 *
 * The message may have an expiry time, after which the notification is no longer relevant.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/RequestReply.html
 */
export interface NotifyMessage<Body = Notification, Principal = SecurityPrincipal>
  extends BasicMessage<Body, Principal, NotifyMessageAttributes> {}

/**
 * The body of an Acknowledgement message.
 */
export interface Acknowledgement {
  readonly received: true
}

/**
 * The attributes of an Acknowledgement message: the attributes of a Document Message and a Correlation Identifier.
 */
export type AcknowledgementMessageAttributes = DocumentMessageAttributes & CorrelationIdentifierAttributes

/**
 * The reply of the **Notify/Acknowledge** type of Request-Reply, from Enterprise Integration Patterns: a Document
 * Message that confirms that the replier received and processed a `NotifyMessage`. It usually has no other data.
 *
 * The replier sends it to the Return Address of the notification, usually over a point-to-point channel, with the
 * Correlation Identifier of the notification, so that the requestor can match the acknowledgement to the
 * notification.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/RequestReply.html
 */
export interface AcknowledgementMessage<Body = Acknowledgement, Principal = SecurityPrincipal>
  extends BasicMessage<Body, Principal, AcknowledgementMessageAttributes> {}
