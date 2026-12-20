import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import type { DocumentEnvelope } from './document_message.ts'
import type { DocumentSequenceMessage } from './document_sequence.ts'
import { DocumentSequence } from './document_sequence.ts'
import { createDocumentSequenceSender, type DocumentSequenceSender } from './document_sequence_sender.ts'
import type { MessageAttributes } from './message_attributes.ts'
import type { MessageSender, MessageSenderOptions } from './message_sender.ts'

interface TestDocument {
  id: string
  name: string
  value: number
}

interface TestAttributes extends MessageAttributes {
  documentType: string
  priority: number
}

type TestSender = MessageSender<DocumentSequenceMessage<DocumentEnvelope<TestDocument>, string>>

describe('DocumentSequence', () => {
  let documents: TestDocument[]

  beforeEach(() => {
    documents = [
      { id: 'doc1', name: 'First Doc', value: 100 },
      { id: 'doc2', name: 'Second Doc', value: 200 },
      { id: 'doc3', name: 'Third Doc', value: 300 },
    ]
  })

  describe('completeSequence', () => {
    it('should create a complete sequence with correct metadata', () => {
      const sequence = DocumentSequence.completeSequence<TestDocument>({
        sequenceId: 'test-sequence',
        documents,
        getDocumentId: (doc) => doc.id,
      })

      const messages = sequence.toMessageBatch((doc) => ({
        documentType: 'test',
        priority: doc.value > 200 ? 1 : 2,
      }))

      expect(messages.length).toEqual(3)

      // Verify first message
      expect(messages[0].attributes?.sequenceId).toEqual('test-sequence')
      expect(messages[0].attributes?.sequenceIndex).toEqual(0)
      expect(messages[0].attributes?.sequenceLength).toEqual(3)
      expect(messages[0].attributes?.documentType).toEqual('test')
      expect(messages[0].attributes?.priority).toEqual(2)
      expect(messages[0].body.documentId).toEqual('doc1')
      expect(messages[0].body.data).toEqual(documents[0])

      // Verify last message
      expect(messages[2].attributes?.sequenceIndex).toEqual(2)
      expect(messages[2].attributes?.priority).toEqual(1)
      expect(messages[2].body.documentId).toEqual('doc3')
    })
  })

  describe('sequenceSegment', () => {
    it('should create a sequence segment with custom start index and length', () => {
      const sequence = DocumentSequence.sequenceSegment<TestDocument>({
        sequenceId: 'test-sequence',
        startIndex: 5,
        sequenceLength: 10,
        getDocumentId: (doc) => doc.id,
      })

      sequence.addDocuments(documents)
      const messages = sequence.toMessageBatch((doc) => ({
        documentType: 'test',
        priority: 1,
      }))

      expect(messages.length).toEqual(3)

      // Verify sequence metadata
      expect(messages[0].attributes?.sequenceIndex).toEqual(5)
      expect(messages[0].attributes?.sequenceLength).toEqual(10)
      expect(messages[1].attributes?.sequenceIndex).toEqual(6)
      expect(messages[2].attributes?.sequenceIndex).toEqual(7)
    })
  })

  describe('document handling', () => {
    it('should handle empty document list', () => {
      const sequence = DocumentSequence.completeSequence<TestDocument>({
        sequenceId: 'test-sequence',
        documents: [],
        getDocumentId: (doc) => doc.id,
      })

      const messages = sequence.toMessageBatch((doc) => ({
        documentType: 'test',
        priority: 1,
      }))

      expect(messages.length).toEqual(0)
    })

    it('should handle adding documents in multiple batches', () => {
      const sequence = DocumentSequence.sequenceSegment<TestDocument>({
        sequenceId: 'test-sequence',
        startIndex: 0,
        sequenceLength: 100,
        getDocumentId: (doc) => doc.id,
      })

      // Add documents in two batches
      sequence.addDocuments([documents[0]])
      sequence.addDocuments(documents.slice(1))

      const messages = sequence.toMessageBatch((doc) => ({
        documentType: 'test',
        priority: 1,
      }))

      expect(messages.length).toEqual(3)
      expect(messages[0].body.documentId).toEqual('doc1')
      expect(messages[2].body.documentId).toEqual('doc3')
    })
  })

  describe('attribute handling', () => {
    it('should correctly merge sequence and custom attributes', () => {
      const sequence = DocumentSequence.completeSequence<TestDocument>({
        sequenceId: 'test-sequence',
        documents: [documents[0]],
        getDocumentId: (doc) => doc.id,
      })

      const messages = sequence.toMessageBatch((doc) => ({
        documentType: 'test',
        priority: 1,
        extra: `extra-${doc.id}`,
      }))

      expect(messages[0].attributes?.sequenceId).toEqual('test-sequence')
      expect(messages[0].attributes?.documentType).toEqual('test')
      expect(messages[0].attributes?.priority).toEqual(1)
      expect(messages[0].attributes?.extra).toEqual('extra-doc1')
    })
  })

  describe('sequence indexing', () => {
    it('should handle custom sequence length', () => {
      const sequence = DocumentSequence.sequenceSegment<TestDocument>({
        sequenceId: 'test-sequence',
        startIndex: 0,
        sequenceLength: 100,
        getDocumentId: (doc) => doc.id,
      })

      sequence.addDocuments([documents[0]])
      const messages = sequence.toMessageBatch((doc) => ({
        documentType: 'test',
        priority: 1,
      }))

      expect(messages[0].attributes?.sequenceLength).toEqual(100)
      expect(messages[0].attributes?.sequenceIndex).toEqual(0)
    })

    it('should calculate sequence length from documents if not specified', () => {
      const sequence = DocumentSequence.completeSequence<TestDocument>({
        sequenceId: 'test-sequence',
        documents: documents,
        getDocumentId: (doc) => doc.id,
      })

      const messages = sequence.toMessageBatch((doc) => ({
        documentType: 'test',
        priority: 1,
      }))

      expect(messages[0].attributes?.sequenceLength).toEqual(3)
      expect(messages[2].attributes?.sequenceLength).toEqual(3)
    })
  })
})

describe('createDocumentSequenceSender', () => {
  let documents: TestDocument[]
  let sequence: DocumentSequence<TestDocument>
  let channelSender: TestSender
  let sequenceSender: DocumentSequenceSender<TestDocument, MessageSenderOptions, string>

  beforeEach(() => {
    documents = [
      { id: 'doc1', name: 'First Doc', value: 100 },
      { id: 'doc2', name: 'Second Doc', value: 200 },
      { id: 'doc3', name: 'Third Doc', value: 300 },
    ]

    sequence = DocumentSequence.completeSequence<TestDocument>({
      sequenceId: 'test-sequence',
      documents,
      getDocumentId: (doc) => doc.id,
    })

    // Create a mock channel sender with correct types
    channelSender = {
      sendMessage: vi.fn<TestSender['sendMessage']>(async (message) => ({
        messageId: 'test',
        channel: 'test-channel',
        principal: 'test-principal',
        sentAt: new Date().toISOString(),
        ...message,
      })),
      sendMessageBatch: vi.fn<TestSender['sendMessageBatch']>(async (messages) => ({
        results: messages.map((m) => ({
          messageId: 'test',
          channel: 'test-channel',
          principal: 'test-principal',
          sentAt: new Date().toISOString(),
          ...m,
        })),
      })),
    }

    sequenceSender = createDocumentSequenceSender(channelSender)
  })

  describe('fromMessageSender', () => {
    it('should create a sequence sender from channel sender', () => {
      const sender = createDocumentSequenceSender(channelSender)
      expect(typeof sender.sendDocumentSequence).toEqual('function')
    })
  })

  describe('sendDocumentSequence', () => {
    it('should send complete sequence with attributes', async () => {
      const result = await sequenceSender.sendDocumentSequence({
        sequence,
        addAttributes: (doc) => ({
          documentType: 'test',
          priority: doc.value > 200 ? 1 : 2,
        }),
      })

      // Verify batch was sent correctly
      expect(result.results.length).toEqual(3)

      // Verify the message was sent with correct data
      const sendBatchSpy = channelSender.sendMessageBatch as Mock
      const sentMessages = sendBatchSpy.mock.calls[0][0]
      expect(sentMessages[0].body.documentId).toEqual('doc1')
    })

    it('should send sequence with sender options', async () => {
      const senderOptions = { timeout: 1000 }

      await sequenceSender.sendDocumentSequence({
        sequence,
        addAttributes: (doc) => ({
          documentType: 'test',
          priority: 1,
        }),
        senderOptions,
      })

      // Verify sender options were passed through
      const sendBatchSpy = channelSender.sendMessageBatch as Mock
      expect(sendBatchSpy.mock.calls[0][1]).toEqual(senderOptions)
    })

    it('should handle sequence without custom attributes', async () => {
      const result = await sequenceSender.sendDocumentSequence({
        sequence,
      })

      // Verify messages were sent with only sequence attributes
      expect(result.results.length).toEqual(3)
      expect(result.results[0].attributes?.sequenceId).toEqual('test-sequence')
      expect(result.results[0].attributes?.sequenceIndex).toEqual(0)
      expect(result.results[0].attributes?.sequenceLength).toEqual(3)
    })

    it('should send sequence segment correctly', async () => {
      const segmentSequence = DocumentSequence.sequenceSegment<TestDocument>({
        sequenceId: 'test-segment',
        startIndex: 5,
        sequenceLength: 10,
        getDocumentId: (doc) => doc.id,
      })
      segmentSequence.addDocuments([documents[0], documents[1]])

      const result = await sequenceSender.sendDocumentSequence({
        sequence: segmentSequence,
        addAttributes: (doc) => ({
          documentType: 'test',
          priority: 1,
        }),
      })

      // Verify segment metadata
      expect(result.results.length).toEqual(2)
      expect(result.results[0].attributes?.sequenceIndex).toEqual(5)
      expect(result.results[0].attributes?.sequenceLength).toEqual(10)
      expect(result.results[1].attributes?.sequenceIndex).toEqual(6)
    })
  })

  describe('error handling', () => {
    it('should propagate channel sender errors', async () => {
      const errorSender: MessageSender<DocumentSequenceMessage<DocumentEnvelope<TestDocument>, string>> = {
        sendMessage: vi.fn<TestSender['sendMessage']>(async () => {
          throw new Error('Channel error')
        }),
        sendMessageBatch: vi.fn<TestSender['sendMessageBatch']>(async () => {
          throw new Error('Channel error')
        }),
      }
      const errorSequenceSender = createDocumentSequenceSender(errorSender)

      try {
        await errorSequenceSender.sendDocumentSequence({
          sequence,
        })
        throw new Error('Should have thrown')
      } catch (error: unknown) {
        if (error instanceof Error) {
          expect(error.message).toEqual('Channel error')
        } else {
          throw new Error('Unexpected error type')
        }
      }
    })
  })

  describe('integration', () => {
    it('should handle complete sequence flow', async () => {
      const testSequence = DocumentSequence.completeSequence<TestDocument>({
        sequenceId: 'test-flow',
        documents,
        getDocumentId: (doc) => doc.id,
      })

      const result = await sequenceSender.sendDocumentSequence({
        sequence: testSequence,
        addAttributes: (doc) => ({
          documentType: 'test',
          priority: doc.value > 200 ? 1 : 2,
        }),
        senderOptions: { timeout: 1000 },
      })

      // Verify complete flow using spy to check sent messages
      expect(result.results.length).toEqual(3)
      const sendBatchSpy = channelSender.sendMessageBatch as Mock
      const sentMessages = sendBatchSpy.mock.calls[0][0]

      expect(sentMessages[0].body.documentId).toEqual('doc1')
      expect(sentMessages[0].attributes?.priority).toEqual(2)
      expect(sentMessages[2].body.documentId).toEqual('doc3')
      expect(sentMessages[2].attributes?.priority).toEqual(1)
    })
  })
})
