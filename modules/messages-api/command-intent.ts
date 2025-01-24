import { Message, MessageHeader } from './basic-message'
import { MessageAttributes, MessageExpiryAttributes } from './message-attributes'

/**
 * An opinionated command message body, containing the command name and its parameters.
 */
export interface CommandBody<Parameters = Record<string, unknown>> {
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
export type CommandMessageHeaderAttributes = MessageAttributes & Partial<MessageExpiryAttributes>

/**
 * Represents the header for a Command Message, which instructs the receiver to perform an action.
 */
export interface CommandMessageHeader<Attributes = CommandMessageHeaderAttributes> extends MessageHeader<Attributes> {}

/**
 * A command message instructs the receiver to perform a command. This can be a remote procedure
 * call or a query. If the sender expects a response, the RequestMessage (command) and ReplyMessage
 * (document) pattern is used.
 *
 * Command messages are usually sent over point-to-point channels, but can also be sent over
 * publish-subscribe channels. Command messages are about the sender instructing the receiver
 * to do something.
 *
 * Guaranteed delivery is important for command messages, because the sender expects the receiver
 * to do something with the message. However, it may have expiry times, because the sender may
 * not want the receiver to act on a message after a certain time.
 */
export interface CommandMessage<Body = CommandBody, Header = CommandMessageHeader> extends Message<Body, Header> {}
