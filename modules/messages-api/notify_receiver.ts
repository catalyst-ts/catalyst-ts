import type { MessageSenderInput } from './message_sender.ts'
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
