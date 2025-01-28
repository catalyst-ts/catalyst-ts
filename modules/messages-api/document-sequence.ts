import { BasicMessageAttributes } from './basic-message'
import { DocumentEnvelope, DocumentMessage, DocumentMessageAttributes } from './document-intent'
import { MessageAttributes, MessageSequenceAttributes } from './message-attributes'
import { MessageSenderInput } from './message-channel-sender'

export type GetDocumentIdFunction<Document> = (document: Document) => string
export type AddAttributesFunction<Document, Attributes extends MessageAttributes> = (document: Document) => Attributes

export interface DocumentSequenceOptions<Document = unknown> {
  readonly sequenceId: string
  readonly startIndex?: number
  readonly sequenceLength?: number
  getDocumentId: GetDocumentIdFunction<Document>
}

export type CompleteSequenceOptions<Document = unknown> = Omit<
  DocumentSequenceOptions<Document>,
  'startIndex' | 'sequenceLength'
>

export type SequenceSenderInput<Document = unknown> = MessageSenderInput<
  DocumentMessage<
    DocumentEnvelope<Document>,
    BasicMessageAttributes & MessageSequenceAttributes
  >
>

export class DocumentSequence<Document = unknown> {
  private readonly sequenceId: string
  private readonly documents: Document[] = []
  private readonly getDocumentId: GetDocumentIdFunction<Document>

  private readonly startIndex?: number
  private readonly sequenceLength?: number

  private constructor(opts: DocumentSequenceOptions<Document>) {
    this.sequenceId = opts.sequenceId
    this.startIndex = opts.startIndex
    this.sequenceLength = opts.sequenceLength
    this.getDocumentId = opts.getDocumentId
  }

  static completeSequence<Document = unknown>(opts: CompleteSequenceOptions<Document>): DocumentSequence<Document> {
    return new DocumentSequence<Document>(opts)
  }

  static sequenceSegment<Document = unknown>(opts: DocumentSequenceOptions<Document>): DocumentSequence<Document> {
    return new DocumentSequence<Document>(opts)
  }

  addDocuments(documents: Document[]) {
    this.documents.push(...documents)
  }

  toSenderInput<Attributes extends MessageAttributes>(
    addAttributes: AddAttributesFunction<Document, Attributes>,
  ): SequenceSenderInput<Document>[] {
    return this.documents.map((document, idx) => {
      const sequenceIndex = (this.startIndex ?? 0) + idx
      const sequenceLength = this.sequenceLength ?? this.documents.length
      const moreAttributes = addAttributes(document)
      return {
        attributes: {
          ...moreAttributes,
          sequenceId: this.sequenceId,
          sequenceIndex,
          sequenceLength,
        },
        body: {
          documentId: this.getDocumentId(document),
          data: document,
        },
      }
    })
  }
}
