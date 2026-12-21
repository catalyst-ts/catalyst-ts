import type { BasicMessage } from './basic_message.ts'
import type { ExceptionMessage } from './exception.ts'
import type { MessageSender } from './message_sender.ts'

/**
 * Sends the replies of a request-reply receiver. It is a fixed sender, or a function that gives the sender for the
 * Return Address of the request, for example the reply queue that the requester named.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/ReturnAddress.html
 */
export type ReplySender<Reply extends BasicMessage<unknown, unknown>> =
  MessageSender<Reply | ExceptionMessage> | ((returnAddress: string) => MessageSender<Reply | ExceptionMessage>)
