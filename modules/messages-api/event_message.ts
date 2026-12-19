import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type { BasicMessage, BasicMessageAttributes } from './basic_message.ts'
import type { MessageExpiryAttributes } from './message_attributes.ts'

/**
 * An opinionated event message body. Events are sent via publish-subscribe channels
 * or event buses. They are about notifying the receiver(s) of something that happened
 * in the sender's context.
 */
export interface Event<Details = Record<string, unknown>> {
  /**
   * The source system or service that generated the event.
   */
  readonly source: string

  /**
   * The event type.
   */
  readonly eventType: string

  /**
   * The event details.
   */
  readonly details: Details
}

/**
 * Represents the header for an Event Message, which notifies the receiver of an event that has occurred.
 * Includes expiration attributes and may include optional format indicator attributes.
 * Event messages are time-sensitive; the delivery timing is more critical than the information they carry.
 */
export type EventMessageAttributes = BasicMessageAttributes & Partial<MessageExpiryAttributes>

/**
 * An event message notifies the receiver(s) of something that has occurred in the sender's context.
 * It represents a significant change or occurrence but does not instruct the receiver to perform
 * any action. The sender is simply informing interested parties about the event.
 *
 * Event messages are typically sent over publish-subscribe channels or event buses, allowing multiple
 * receivers to be notified simultaneously. The sender does not need to know who the receivers are,
 * and each receiver decides independently how to handle the event.
 *
 * Event messages are time-sensitive; the timing of delivery is often more critical than providing
 * guaranteed delivery. The information they carry may become less relevant or obsolete if not received
 * promptly. Therefore, event messages may have expiration times after which they are no longer useful.
 *
 * Unlike command or document messages, guaranteed delivery is less critical, and best-effort delivery
 * may be acceptable.
 *
 * This is the Event Message pattern from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/EventMessage.html
 */
export interface EventMessage<Body = Event, Principal = SecurityPrincipal>
  extends BasicMessage<Body, Principal, EventMessageAttributes> {}
