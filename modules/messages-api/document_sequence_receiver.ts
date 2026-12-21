import type { DocumentSequenceMessage } from './document_sequence.ts'
import type { MessageSequenceAttributes } from './message_attributes.ts'
import type { MessageResult } from './message_result.ts'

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
