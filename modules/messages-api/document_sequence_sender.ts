import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type { DocumentEnvelope } from './document_message.ts'
import type { DocumentSequence, DocumentSequenceMessage } from './document_sequence.ts'
import type { MessageAttributes } from './message_attributes.ts'
import type { MessageSender, MessageSenderBatchOutput, MessageSenderOptions } from './message_sender.ts'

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
export class DocumentSequenceSender<
  Document = unknown,
  SenderOptions = MessageSenderOptions,
  Principal = SecurityPrincipal,
> {
  /**
   * Create a new sequence sender by wrapping a channel sender.
   *
   * @param sender
   */
  private readonly sender: MessageSender<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>, SenderOptions>

  private constructor(
    sender: MessageSender<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>, SenderOptions>,
  ) {
    this.sender = sender
  }

  /**
   * Wrap the sender and map to the sequence to messages.
   *
   * @param receiver
   * @returns
   */
  static fromMessageSender<Document = unknown, SenderOptions = MessageSenderOptions, Principal = SecurityPrincipal>(
    sender: MessageSender<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>, SenderOptions>,
  ): DocumentSequenceSender<Document, SenderOptions, Principal> {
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
  ): Promise<MessageSenderBatchOutput<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>>> {
    return this.sender.sendMessageBatch(options.sequence.toMessageBatch(options.addAttributes), options.senderOptions)
  }
}
