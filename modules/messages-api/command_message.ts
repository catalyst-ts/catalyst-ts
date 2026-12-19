import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type { BasicMessage, BasicMessageAttributes } from './basic_message.ts'
import type { MessageExpiryAttributes } from './message_attributes.ts'

/**
 * An opinionated command message body, containing the command name and its parameters.
 */
export interface Command<Parameters = Record<string, unknown>> {
  /**
   * The name of the command to invoke.
   */
  readonly command: string

  /**
   * The parameters to pass to the procedure.
   */
  readonly parameters: Parameters
}

/**
 * Attributes that may be included in a Command Message Header.
 */
export type CommandMessageAttributes = BasicMessageAttributes & Partial<MessageExpiryAttributes>

/**
 * A command message instructs the receiver to perform a command. This can be a remote procedure
 * call or a query. If the sender expects a response, the RequestMessage (command) and ReplyMessage
 * (document) pattern is used.
 *
 * Command messages are usually sent over point-to-point channels, less commonly they will also
 * be sent via publish-subscribe channels. Command messages are about the sender instructing the
 * receiver to do something.
 *
 * Guaranteed delivery is important for command messages, because the sender expects the receiver
 * to do something with the message. However, it may have expiry times, because the sender may
 * not want the receiver to act on a message after a certain time.
 *
 * This is the Command Message pattern from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/CommandMessage.html
 */
export interface CommandMessage<Body = Command, Principal = SecurityPrincipal>
  extends BasicMessage<Body, Principal, CommandMessageAttributes> {}
