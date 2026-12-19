import type { MessageReceiver } from './message_receiver.ts'
import type { MessageSenderInput } from './message_sender.ts'
import { _requestReplyReceiver, type ReplySender } from './request_reply.ts'
import type { AcknowledgementMessage, NotifyMessage } from './notify_pattern.ts'

/**
 * A technology agnostic controller to receive a Notify message on a channel and reply
 * with an acknowledgement or exception message.
 *
 * This is the replier of the Notify/Acknowledge type of Request-Reply, from Enterprise Integration Patterns.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/RequestReply.html
 */
export interface NotifyReceiver<
  Notify extends NotifyMessage = NotifyMessage,
  Acknowledgement extends AcknowledgementMessage = AcknowledgementMessage,
> {
  /**
   * Receive a notification and return an acknowledgement.
   *
   * @param message
   * @returns
   */
  onNotify: (message: Notify) => Promise<MessageSenderInput<Acknowledgement>>
}

/**
 * Wrap the receiver as a message receiver that sends the reply, or an exception message, to the Return Address
 * with the Correlation Identifier of the request. See {@link ReplySender}.
 *
 * @param receiver - The notify receiver
 * @param sender - The reply sender, or a function that gives the sender for the return address
 * @returns The message receiver
 */
function toMessageReceiver<
  Notify extends NotifyMessage = NotifyMessage,
  Acknowledgement extends AcknowledgementMessage = AcknowledgementMessage,
>(receiver: NotifyReceiver<Notify, Acknowledgement>, sender: ReplySender<Acknowledgement>): MessageReceiver<Notify> {
  return _requestReplyReceiver<Notify, Acknowledgement>(async (message) => await receiver.onNotify(message), sender, {
    code: 'NotifyReceiverError',
    message: 'An error occurred while processing the notification',
  })
}

export const NotifyReceiver = { toMessageReceiver }
