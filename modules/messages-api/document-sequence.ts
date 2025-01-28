import { BasicMessageAttributes } from './basic-message.ts'
import { DocumentEnvelope, DocumentMessage } from './document-intent.ts'
import { MessageAttributes, MessageSequenceAttributes } from './message-attributes.ts'
import { MessageSenderInput } from './message-channel-sender.ts'

export type GetDocumentIdFunction<Document> = (document: Document) => string
export type AddAttributesFunction<Document, Attributes extends MessageAttributes> = (document: Document) => Attributes

export interface DocumentSequenceOptions<Document = unknown> {
  readonly sequenceId: string
  readonly documents: Document[]
  readonly startIndex?: number
  readonly sequenceLength?: number
  getDocumentId: GetDocumentIdFunction<Document>
}

export type CompleteSequenceOptions<Document = unknown> = Omit<
  DocumentSequenceOptions<Document>,
  'startIndex' | 'sequenceLength'
>

type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>

export type SequenceSectionOptions<Document = unknown> = Optional<
  DocumentSequenceOptions<Document>,
  'documents'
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
    this.documents = opts.documents
    this.startIndex = opts.startIndex
    this.sequenceLength = opts.sequenceLength
    this.getDocumentId = opts.getDocumentId
  }

  static completeSequence<Document = unknown>(opts: CompleteSequenceOptions<Document>): DocumentSequence<Document> {
    return new DocumentSequence<Document>(opts)
  }

  static sequenceSegment<Document = unknown>(opts: SequenceSectionOptions<Document>): DocumentSequence<Document> {
    return new DocumentSequence<Document>({ ...opts, documents: [] })
  }

  addDocuments(documents: Document[]) {
    this.documents.push(...documents)
  }

  toChannelSenderBatch<Attributes extends MessageAttributes>(
    addAttributes: AddAttributesFunction<Document, Attributes>,
  ): SequenceSenderInput<Document>[] {
    return this.documents.map((document, idx) => {
      const sequenceIndex = (this.startIndex ?? 0) + idx
      const sequenceLength = this.sequenceLength ?? this.documents.length
      const otherAttributes = addAttributes(document)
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
