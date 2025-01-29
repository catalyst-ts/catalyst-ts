import type { DocumentEnvelope } from './document_intent.ts'
import type { DocumentSequence, DocumentSequenceMessage } from './document_sequence.ts'
import type { MessageAttributes } from './message_attributes.ts'
import type { MessageChannelSender, MessageSenderBatchOutput, MessageSenderOptions } from './message_channel_sender.ts'

/**
 * Mapping function from document to attributes.
 */
export type AddAttributesFunction<Document> = (document: Document) => MessageAttributes

/**
 * Options to send a sequence of documents.
 */
export interface SendDocumentSequenceOptions<Document = unknown, SenderOptions = MessageSenderOptions> {
  sequence: DocumentSequence<Document>
  addAttributes?: AddAttributesFunction<Document>
  senderOptions?: SenderOptions
}

/**
 * A sender which wraps a message channel sender to send the document sequence to a channel.
 */
export class DocumentSequenceSender<Document = unknown, SenderOptions = MessageSenderOptions> {
  /**
   * Create a new sequence sender by wrapping a channel sender.
   *
   * @param sender
   */
  private constructor(
    private readonly sender: MessageChannelSender<DocumentSequenceMessage<DocumentEnvelope<Document>>, SenderOptions>,
  ) {}

  /**
   * Wrap the sender and map to the sequence to messages.
   *
   * @param receiver
   * @returns
   */
  static fromMessageChannelSender<Document = unknown, SenderOptions = MessageSenderOptions>(
    sender: MessageChannelSender<DocumentSequenceMessage<DocumentEnvelope<Document>>, SenderOptions>,
  ): DocumentSequenceSender<Document, SenderOptions> {
    return new DocumentSequenceSender(sender)
  }

  /**
   * Send a document sequence or a section of a document sequence.
   *
   * @param options
   * @returns
   */
  sendDocumentSequence(
    options: SendDocumentSequenceOptions<Document, SenderOptions>,
  ): Promise<MessageSenderBatchOutput<DocumentSequenceMessage<DocumentEnvelope<Document>>>> {
    return this.sender.sendMessageBatch(options.sequence.toMessageBatch(options.addAttributes), options.senderOptions)
  }
}
