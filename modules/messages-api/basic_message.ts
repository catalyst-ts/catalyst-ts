import type { SecurityPrincipal } from '@catalyst/security-principal'

import type {
  FormatIndicatorAttributes,
  LogicalIdAttributes,
  MessageAttributes,
  MessageIntegrityAttributes,
} from './message_attributes.ts'

/**
 * These are the attributes that are common to all messages.
 */
export type BasicMessageAttributes =
  & MessageAttributes
  & Partial<FormatIndicatorAttributes>
  & Partial<MessageIntegrityAttributes>
  & Partial<LogicalIdAttributes>

/**
 * A generic `BasicMessage` represents the fundamental structure of all messages exchanged within the messaging system.
 * It encapsulates both the metadata about the message and the actual payload being transmitted between services.
 *
 * The `BasicMessage` interface is designed to be flexible and extensible, allowing for different types of messages
 * (e.g., commands, documents, events) to build upon it. By utilizing generics, it supports various payload types,
 * enhancing type safety and adaptability to different use cases.
 *
 * **Structure**:
 *
 * - **Header** (`header`): An object conforming to the `MessageHeader` interface, containing essential metadata
 *   about the message. This includes identifiers, timestamps, and additional attributes. The header also provides
 *   information about the sender (principal) and the source channel.
 *
 * - **Body** (`body`): The payload of the message, which carries the actual data or content intended for the
 *   receiver. The body can be of any type, specified by the `Body` generic parameter, allowing messages to
 *   transport diverse kinds of data as required by different operations.
 *
 * **Generics**:
 *
 * - `Body` (default: `unknown`): Specifies the type of the message body. By defining this type, developers can
 *   ensure that the payload conforms to expected structures, enhancing type safety and reducing runtime errors.
 *
 * - `Attributes` (default: `MessageAttributes`): Specifies the type of additional attributes associated with the
 *   message. This can be used to extend the header or provide additional context for the message.
 *
 * **Usage**:
 *
 * The `BasicMessage` interface serves as the base for specialized message types such as `CommandMessage`, `DocumentMessage`,
 * and `EventMessage`. These specialized interfaces extend `BasicMessage` and may introduce additional attributes or
 * constraints relevant to their specific contexts.
 *
 * **Example**:
 *
 * ```typescript
 * // Define a specific type for the message body
 * interface OrderCreatedEvent {
 *   orderId: string;
 *   customerId: string;
 *   orderDate: string;
 *   items: Array<{ productId: string; quantity: number }>;
 * }
 *
 * // Create a message instance using the specific body type
 * const orderCreatedMessage: SendMessageInput<BasicMessage<OrderCreatedEvent>> = {
 *   attributes: {
 *     contentType: 'application/json'
 *   },
 *   body: {
 *     orderId: 'order-123',
 *     customerId: 'cust-456',
 *     orderDate: new Date().toISOString(),
 *     items: [
 *       { productId: 'prod-789', quantity: 2 },
 *       { productId: 'prod-012', quantity: 1 },
 *     ],
 *   },
 * };
 * ```
 */
export interface BasicMessage<Body = unknown, Attributes = BasicMessageAttributes, Principal = SecurityPrincipal> {
  /**
   * A unique identifier for the message.
   */
  readonly messageId: string

  /**
   * The last channel from which the message was retrieved.
   */
  readonly channel: string

  /**
   * The identifier of the sender of the message.
   */
  readonly principal: Principal

  /**
   * The ISO 8601 date and time string when the message was sent.
   */
  readonly sentAt: string

  /**
   * Additional attributes that can be used for application-specific purposes.
   */
  readonly attributes?: Attributes

  /**
   * The trace context of the message.
   */
  readonly traceContext?: TraceContext

  /**
   * The body of the message containing the payload.
   */
  readonly body: Body
}

/**
 * The W3C Trace Context specification defines a standard format for trace context.
 */
export interface TraceContext {
  /**
   * A unique identifier for a trace. All spans from the same trace share the same traceId.
   * It is a 16-byte array represented as a 32-character hexadecimal string.
   */
  readonly traceId: string

  /**
   * A unique identifier for a span within a trace. It is an 8-byte array represented
   * as a 16-character hexadecimal string.
   */
  readonly spanId: string

  /**
   * An 8-bit field that controls tracing flags such as sampling.
   * Represented as an integer between 0 and 255.
   */
  readonly traceFlags: number

  /**
   * An optional string representing vendor-specific trace identification information.
   */
  readonly traceState?: string
}
