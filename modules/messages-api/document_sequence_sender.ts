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
 * Sends a document sequence to a channel, from {@link createDocumentSequenceSender}.
 *
 * @template Document - The document type
 * @template SenderOptions - The options of the channel sender
 * @template Principal - The principal type
 */
export interface DocumentSequenceSender<
  Document = unknown,
  SenderOptions = MessageSenderOptions,
  Principal = SecurityPrincipal,
> {
  /**
   * Send a document sequence or a section of a document sequence.
   *
   * @param options
   * @returns
   */
  sendDocumentSequence(
    options: SendDocumentSequenceOptions<Document, SenderOptions>,
  ): Promise<MessageSenderBatchOutput<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>>>
}

/**
 * Returns a sender that sends a document sequence to a channel, with a channel sender.
 *
 * @param sender - The channel sender
 */
export function createDocumentSequenceSender<
  Document = unknown,
  SenderOptions = MessageSenderOptions,
  Principal = SecurityPrincipal,
>(
  sender: MessageSender<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>, SenderOptions>,
): DocumentSequenceSender<Document, SenderOptions, Principal> {
  return new SequenceSender<Document, SenderOptions, Principal>(sender)
}

class SequenceSender<Document = unknown, SenderOptions = MessageSenderOptions, Principal = SecurityPrincipal>
  implements DocumentSequenceSender<Document, SenderOptions, Principal>
{
  /**
   * Create a new sequence sender by wrapping a channel sender.
   *
   * @param sender
   */
  private readonly sender: MessageSender<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>, SenderOptions>

  constructor(sender: MessageSender<DocumentSequenceMessage<DocumentEnvelope<Document>, Principal>, SenderOptions>) {
    this.sender = sender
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
