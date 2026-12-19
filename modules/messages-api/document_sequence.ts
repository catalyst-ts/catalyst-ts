import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import type { BasicMessage, BasicMessageAttributes } from './basic_message.ts'
import type { DocumentEnvelope } from './document_message.ts'
import type { AddAttributesFunction } from './document_sequence_sender.ts'
import type { MessageExpiryAttributes, MessageSequenceAttributes } from './message_attributes.ts'
import type { MessageSenderInput } from './message_sender.ts'

/**
 * The sequence message attributes requires the sequenceId, sequenceLength and index of every item.
 */
export type DocumentSequenceMessageAttributes = BasicMessageAttributes &
  MessageSequenceAttributes &
  Partial<MessageExpiryAttributes>

/**
 * When a large number of documents need to sent over a channel as a collection, it is common
 * to send them as a sequence.
 *
 * This is the Message Sequence pattern from Enterprise Integration Patterns, for Document Messages.
 *
 * @see https://www.enterpriseintegrationpatterns.com/patterns/messaging/MessageSequence.html
 */
export interface DocumentSequenceMessage<Body = DocumentEnvelope, Principal = SecurityPrincipal>
  extends BasicMessage<Body, Principal, DocumentSequenceMessageAttributes> {}

/**
 * Function to read the id from a document.
 */
export type GetDocumentIdFunction<Document> = (document: Document) => string

/**
 * Create a complete sequence.
 */
export interface CompleteSequenceOptions<Document = unknown> {
  readonly sequenceId: string
  readonly documents: Document[]
  getDocumentId: GetDocumentIdFunction<Document>
}

/**
 * Create a partial sequence.
 */
export interface SequenceSectionOptions<Document = unknown> {
  readonly sequenceId: string
  readonly startIndex: number
  readonly sequenceLength: number
  readonly documents?: Document[]
  getDocumentId: GetDocumentIdFunction<Document>
}

/**
 * A sequence of documents is a collection of documents which are sent via a channel as a collection.
 */
export class DocumentSequence<Document = unknown> {
  private readonly sequenceId: string
  private readonly startIndex?: number
  private readonly sequenceLength?: number
  private readonly documents: Document[]
  private readonly getDocumentId: GetDocumentIdFunction<Document>

  private constructor(opts: CompleteSequenceOptions<Document> | SequenceSectionOptions<Document>) {
    this.sequenceId = opts.sequenceId
    this.documents = opts.documents ?? []
    this.startIndex = 'startIndex' in opts ? opts.startIndex : undefined
    this.sequenceLength = 'sequenceLength' in opts ? opts.sequenceLength : undefined
    this.getDocumentId = opts.getDocumentId
  }

  /**
   * Create a complete sequence from an array of documents.
   *
   * @param opts
   * @returns
   */
  static completeSequence<Document = unknown>(opts: CompleteSequenceOptions<Document>): DocumentSequence<Document> {
    return new DocumentSequence<Document>(opts)
  }

  /**
   * Create a section of a sequence, you need to specify the sequence length and starting index.
   *
   * @param opts
   * @returns
   */
  static sequenceSegment<Document = unknown>(opts: SequenceSectionOptions<Document>): DocumentSequence<Document> {
    return new DocumentSequence<Document>({ ...opts, documents: [] })
  }

  /**
   * You can add documents to sequence segment as you receive results from underlying system.
   *
   * @param documents
   */
  addDocuments(documents: Document[]) {
    this.documents.push(...documents)
  }

  /**
   * Convert the document sequence to input which are sent to document channel sender.
   *
   * @param addAttributes
   * @returns
   */
  toMessageBatch(
    addAttributes?: AddAttributesFunction<Document>,
  ): MessageSenderInput<DocumentSequenceMessage<DocumentEnvelope<Document>>>[] {
    return this.documents.map((document, idx) => {
      const sequenceIndex = (this.startIndex ?? 0) + idx
      const sequenceLength = this.sequenceLength ?? this.documents.length
      const otherAttributes = typeof addAttributes === 'function' ? addAttributes(document) : {}
      return {
        attributes: {
          sequenceId: this.sequenceId,
          sequenceIndex,
          sequenceLength,
          ...otherAttributes,
        },
        body: {
          documentId: this.getDocumentId(document),
          data: document,
        },
      }
    })
  }
}
