import type { ExceptionMessage } from './exception.ts'
import type { MessageReceiver } from './message_receiver.ts'
import { MessageResult, ProcessingStatus } from './message_result.ts'
import type { MessageSender, MessageSenderInput } from './message_sender.ts'
import type { AcknowledgementMessage, NotificationMessage } from './notification_pattern.ts'

/**
 * A technology agnostic controller to receive a notification on a channel and reply
 * with an acknowledgement or exception message.
 */
export interface NotificationReceiver<
  Notification extends NotificationMessage = NotificationMessage,
  Acknowledgement extends AcknowledgementMessage = AcknowledgementMessage,
> {
  /**
   * Receive a notification and return an acknowledgement.
   *
   * @param message
   * @returns
   */
  onNotification: (message: Notification) => Promise<MessageSenderInput<Acknowledgement>>
}

/**
 * Wrap the receiver and map to the notification handling methods.
 *
 * @param receiver
 * @returns
 */
function toMessageReceiver<
  Notification extends NotificationMessage = NotificationMessage,
  Acknowledgement extends AcknowledgementMessage = AcknowledgementMessage,
>(
  receiver: NotificationReceiver<Notification, Acknowledgement>,
  sender: MessageSender<Acknowledgement | ExceptionMessage>,
): MessageReceiver<Notification> {
  return new (class implements MessageReceiver<Notification> {
    async onMessage(message: Notification): Promise<MessageResult> {
      let success: boolean = false
      let acknowledgement: MessageSenderInput<Acknowledgement> | undefined
      let exception: MessageSenderInput<ExceptionMessage> | undefined
      let result: MessageResult

      // Receive the acknowledgement
      try {
        acknowledgement = await receiver.onNotification(message)
        result = { status: ProcessingStatus.Success }
        success = true
      } catch (error: unknown) {
        exception = {
          body: {
            code: 'NotificationReceiverError',
            message: 'An error occurred while processing the notification',
          },
        }
        result = MessageResult.fromError(error)
        success = false
      }

      if (result.status === ProcessingStatus.Skipped) {
        return result
      }

      // Send the acknowledgement or exception
      try {
        if (success) {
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

export const NotificationReceiver = { toMessageReceiver }
