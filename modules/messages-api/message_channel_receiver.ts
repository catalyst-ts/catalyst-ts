import { BasicMessage } from './basic_message.ts'
import { MessageResult } from './message_result.ts'
import { DocumentSequenceReceiver } from './document_sequence_receiver.ts'
import { DocumentSequenceMessage } from './document_sequence.ts'

/**
 * A technology agnostic controller to receive messages on a channel. The channel may be a
 * point-to-point channel, publish-subscribe channel or an event-bus.
 */
export interface MessageChannelReceiver<Message extends BasicMessage = BasicMessage> {
  /**
   * This method will be called by the framework or the underlying messaging system to deliver
   * a message to the application.
   *
   * If the application throws, it will be considerred to be a technical issue or system failure.
   * To indicate a business rule violation, or invallid data, return a status of `ProcessingStatus.Error`
   *
   * @param message
   * @returns
   */
  onMessage: (message: Message) => Promise<MessageResult>
}

/**
 * Wrap the receiver and map to the sequence handling methods.
 *
 * @param receiver
 * @returns
 */
function fromDocumentSequenceReceiver<
  Message extends DocumentSequenceMessage = DocumentSequenceMessage,
>(receiver: DocumentSequenceReceiver): MessageChannelReceiver<Message> {
  // Create an anonymous class instance
  return new (class implements MessageChannelReceiver<Message> {
    async onMessage(message: Message): Promise<MessageResult> {
      if (message.attributes?.sequenceIndex === 0 && typeof receiver.onSequenceStart === 'function') {
        try {
          await receiver.onSequenceStart({
            sequenceId: message.attributes?.sequenceId,
            sequenceLength: message.attributes?.sequenceLength,
          })
        } catch (error: unknown) {
          return MessageResult.fromError(error)
        }
      }

      let success: MessageResult
      try {
        success = await receiver.onDocument(message)
      } catch (error: unknown) {
        return MessageResult.fromError(error)
      }

      if (message.attributes?.sequenceIndex === 0 && typeof receiver.onSequenceEnd === 'function') {
        try {
          await receiver.onSequenceEnd({
            sequenceId: message.attributes?.sequenceId,
            sequenceLength: message.attributes?.sequenceLength,
          })
        } catch (error: unknown) {
          return MessageResult.fromError(error)
        }
      }

      return success
    }
  })()
}

export const MessageChannelReceiver = { fromDocumentSequenceReceiver }
