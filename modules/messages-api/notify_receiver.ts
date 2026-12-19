import type { ExceptionMessage } from './exception.ts'
import type { MessageReceiver } from './message_receiver.ts'
import { MessageResult, ProcessingStatus } from './message_result.ts'
import type { MessageSender, MessageSenderInput } from './message_sender.ts'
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
 * Wrap the receiver and map to the notification handling methods.
 *
 * @param receiver
 * @returns
 */
function toMessageReceiver<
  Notify extends NotifyMessage = NotifyMessage,
  Acknowledgement extends AcknowledgementMessage = AcknowledgementMessage,
>(
  receiver: NotifyReceiver<Notify, Acknowledgement>,
  sender: MessageSender<Acknowledgement | ExceptionMessage>,
): MessageReceiver<Notify> {
  return new (class implements MessageReceiver<Notify> {
    async onMessage(message: Notify): Promise<MessageResult> {
      let acknowledgement: MessageSenderInput<Acknowledgement> | undefined
      let exception: MessageSenderInput<ExceptionMessage> | undefined
      let result: MessageResult

      // Receive the acknowledgement
      try {
        acknowledgement = await receiver.onNotify(message)
        result = { status: ProcessingStatus.Success }
      } catch (error: unknown) {
        exception = {
          body: {
            code: 'NotifyReceiverError',
            message: 'An error occurred while processing the notification',
          },
        }
        result = MessageResult.fromError(error)
      }

      // Send the acknowledgement or exception
      try {
        if (result.status === ProcessingStatus.Success) {
          await sender.sendMessage(acknowledgement!)
        } else {
          await sender.sendMessage(exception!)
        }
      } catch (error: unknown) {
        result = MessageResult.fromError(error)
      }

      // Return the result
      return result
    }
  })()
}

export const NotifyReceiver = { toMessageReceiver }
