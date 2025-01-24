import { EventMessageHeaderAttributes } from './event-intent'
import { Message, MessageHeader } from './basic-message'
import { CorrelationIdentifierAttributes, ReturnAddressAttributes } from './message-attributes'

/**
 * An opinionated body of a Notification request, containing the notification.
 */
export interface NotificationBody {
  readonly message: string
}

/**
 * The attributes of a Notification Header.
 */
export type NotificationHeaderAttributes =
  & EventMessageHeaderAttributes
  & ReturnAddressAttributes
  & CorrelationIdentifierAttributes

/**
 * The header for a Notification message.
 * Extends MessageHeader and includes a return address and correlation identifier.
 */
export interface NotificationHeader<Attributes = NotificationHeaderAttributes> extends MessageHeader<Attributes> {}

/**
 * A Notification Message informs the receiver(s) of a significant event or change that has occurred
 * in the sender's context. Unlike general event messages, notifications requires the receiver to
 * acknowledge receipt or take specific actions based on the notification.
 *
 * Notifications are typically sent over publish-subscribe channels, allowing multiple receivers to
 * be notified simultaneously. The sender must include a return address for acknowledgements or responses.
 * A correlation identifier can be used to match any replies or acknowledgements with the original
 * notification.
 *
 * Timing and delivery are important for notifications, especially if the notification is time-sensitive.
 * The message may include an expiration time after which the notification is no longer relevant.
 * Guaranteed delivery may be important, depending on the criticality of the notification and the actions
 * expected from the receivers.
 */
export interface Notification<Body = NotificationBody, Header = NotificationHeader> extends Message<Body, Header> {}

/**
 * Represents the body of an Acknowledgement message.
 */
export interface AcknowledgementBody {
  readonly received: true
}

export type AcknowledgementHeaderAttributes = EventMessageHeaderAttributes & CorrelationIdentifierAttributes

/**
 * The header for an Acknowledgement message.
 * Extends EventMessageHeader and includes a correlation identifier.
 */
export interface AcknowledgementHeader<Attributes = AcknowledgementHeaderAttributes>
  extends MessageHeader<Attributes> {}

/**
 * An Acknowledgement Message is sent by a receiver to confirm that a message has been received and
 * processed, typically in response to a `Notification`. It may provide a simple confirmation without
 * including any additional data or results.
 *
 * Acknowledgements are typically sent over point-to-point channels directly to the sender of the original
 * message, using the return address provided. The message includes a correlation identifier matching the
 * original message, allowing the sender to associate the acknowledgement with the message sent.
 *
 * Guaranteed delivery of acknowledgements can be important in systems where confirmation of message
 * receipt is required to ensure reliability and proper coordination between services. The sender may
 * rely on acknowledgements to proceed with further processing or to ensure that critical notifications
 * have been received.
 */
export interface Acknowledgement<Body = AcknowledgementBody, Header = AcknowledgementHeader>
  extends Message<Body, Header> {}
