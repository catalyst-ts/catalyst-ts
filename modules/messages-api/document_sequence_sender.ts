import type { SecurityPrincipal } from '@catalyst-ts/principal-api'
import type { DocumentEnvelope } from './document_message.ts'
import type { DocumentSequence, DocumentSequenceMessage } from './document_sequence.ts'
import type { MessageAttributes } from './message_attributes.ts'
import type { MessageSenderBatchOutput, MessageSenderOptions } from './message_sender.ts'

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
 * Sends a document sequence to a channel, from `createDocumentSequenceSender` of `@catalyst-ts/messages-controller`.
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
