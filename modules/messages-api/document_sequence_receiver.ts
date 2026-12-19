import type { DocumentSequenceMessage } from './document_sequence.ts'
import type { MessageSequenceAttributes } from './message_attributes.ts'
import type { MessageReceiver } from './message_receiver.ts'
import { MessageResult } from './message_result.ts'

/**
 * A technology agnostic controller to receive a sequence of documents on a channel.
 */
export interface DocumentSequenceReceiver<Message extends DocumentSequenceMessage = DocumentSequenceMessage> {
  /**
   * Optional method to do something before the sequence processing starts.
   *
   * @param args
   * @returns
   */
  onSequenceStart?: (args: Omit<MessageSequenceAttributes, 'sequenceIndex'>) => Promise<void>

  /**
   * Receive a document, the framework will call this method for each document in the sequence.
   *
   * @param message
   * @returns
   */
  onDocument: (message: Message) => Promise<MessageResult>

  /**
   * Optional method to do something after the sequence processing ends.
   *
   * @param args
   * @returns
   */
  onSequenceEnd?: (args: Omit<MessageSequenceAttributes, 'sequenceIndex'>) => Promise<void>
}

/**
 * Wrap the receiver and map to the sequence handling methods.
 *
 * @param receiver
 * @returns
 */
function toMessageReceiver<Message extends DocumentSequenceMessage = DocumentSequenceMessage>(
  receiver: DocumentSequenceReceiver<Message>,
): MessageReceiver<Message> {
  // Create an anonymous class instance
  return new (class implements MessageReceiver<Message> {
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

      const isLast =
        message.attributes !== undefined && message.attributes.sequenceIndex === message.attributes.sequenceLength - 1
      if (isLast && typeof receiver.onSequenceEnd === 'function') {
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

export const DocumentSequenceReceiver = { toMessageReceiver }
