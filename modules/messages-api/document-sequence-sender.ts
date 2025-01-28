import { DocumentSequence, DocumentSequenceMessage } from './document-sequence.ts'
import { MessageAttributes } from './message-attributes'
import { MessageChannelSender, MessageSenderBatchOutput, MessageSenderOptions } from './message-channel-sender.ts'

/**
 * Mapping function from document to attributes.
 */
export type AddAttributesFunction<Document> = (document: Document) => MessageAttributes

/**
 * Options to send a sequence of documents.
 */
export interface SendDocumentSequenceOptions<
  Document = unknown,
  Options = MessageSenderOptions,
> {
  sequence: DocumentSequence<Document>
  addAttributes?: AddAttributesFunction<Document>
  senderOptions?: Options
}

/**
 * A sender which wraps a message channel sender to send the document sequence to a channel.
 */
export class DocumentSequenceSender<
  Document = unknown,
  Options = MessageSenderOptions,
> {
  /**
   * Create a new sequence sender by wrapping a channel sender.
   *
   * @param sender
   */
  private constructor(private readonly sender: MessageChannelSender<DocumentSequenceMessage<Document>, Options>) {}

  /**
   * Wrap the sender and map to the sequence to messages.
   *
   * @param receiver
   * @returns
   */
  static fromMessageChannelSender<
    Document = unknown,
    Options = MessageSenderOptions,
  >(
    sender: MessageChannelSender<DocumentSequenceMessage<Document>, Options>,
  ): DocumentSequenceSender<Document, Options> {
    return new DocumentSequenceSender(sender)
  }

  /**
   * Send a document sequence or a section of a document sequence.
   *
   * @param options
   * @returns
   */
  sendDocumentSequence(
    options: SendDocumentSequenceOptions<Document, Options>,
  ): Promise<MessageSenderBatchOutput<DocumentSequenceMessage<Document>>> {
    return this.sender.sendMessageBatch(options.sequence.toMessageBatch(options.addAttributes), options.senderOptions)
  }
}
