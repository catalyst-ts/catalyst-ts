import { assertEquals } from '@std/assert'
import { beforeEach, describe, it } from '@std/testing/bdd'
import { type Spy, spy } from '@std/testing/mock'

import { DocumentSequence } from './document_sequence.ts'
import { DocumentSequenceSender } from './document_sequence_sender.ts'
import type { MessageAttributes } from './message_attributes.ts'
import type { MessageChannelSender, MessageSenderSuccessOutput } from './message_channel_sender.ts'
import type { DocumentSequenceMessage } from './document_sequence.ts'
import type { DocumentEnvelope } from './document_intent.ts'

interface TestDocument {
  id: string
  name: string
  value: number
}

interface TestAttributes extends MessageAttributes {
  documentType: string
  priority: number
}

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

      assertEquals(messages.length, 3)

      // Verify first message
      assertEquals(messages[0].attributes?.sequenceId, 'test-sequence')
      assertEquals(messages[0].attributes?.sequenceIndex, 0)
      assertEquals(messages[0].attributes?.sequenceLength, 3)
      assertEquals(messages[0].attributes?.documentType, 'test')
      assertEquals(messages[0].attributes?.priority, 2)
      assertEquals(messages[0].body.documentId, 'doc1')
      assertEquals(messages[0].body.data, documents[0])

      // Verify last message
      assertEquals(messages[2].attributes?.sequenceIndex, 2)
      assertEquals(messages[2].attributes?.priority, 1)
      assertEquals(messages[2].body.documentId, 'doc3')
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

      assertEquals(messages.length, 3)

      // Verify sequence metadata
      assertEquals(messages[0].attributes?.sequenceIndex, 5)
      assertEquals(messages[0].attributes?.sequenceLength, 10)
      assertEquals(messages[1].attributes?.sequenceIndex, 6)
      assertEquals(messages[2].attributes?.sequenceIndex, 7)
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

      assertEquals(messages.length, 0)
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

      assertEquals(messages.length, 3)
      assertEquals(messages[0].body.documentId, 'doc1')
      assertEquals(messages[2].body.documentId, 'doc3')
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

      assertEquals(messages[0].attributes?.sequenceId, 'test-sequence')
      assertEquals(messages[0].attributes?.documentType, 'test')
      assertEquals(messages[0].attributes?.priority, 1)
      assertEquals(messages[0].attributes?.extra, 'extra-doc1')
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

      assertEquals(messages[0].attributes?.sequenceLength, 100)
      assertEquals(messages[0].attributes?.sequenceIndex, 0)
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

      assertEquals(messages[0].attributes?.sequenceLength, 3)
      assertEquals(messages[2].attributes?.sequenceLength, 3)
    })
  })
})

describe('DocumentSequenceSender', () => {
  let documents: TestDocument[]
  let sequence: DocumentSequence<TestDocument>
  let channelSender: MessageChannelSender<DocumentSequenceMessage<DocumentEnvelope<TestDocument>>>
  let sequenceSender: DocumentSequenceSender<TestDocument>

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
      sendMessage: spy(async (message) => ({
        messageId: 'test',
        channel: 'test-channel',
        principal: 'test-principal',
        sentAt: new Date().toISOString(),
        ...message,
      })),
      sendMessageBatch: spy(async (messages) => ({
        results: messages.map((m) => ({
          messageId: 'test',
          channel: 'test-channel',
          principal: 'test-principal',
          sentAt: new Date().toISOString(),
          ...m,
        })),
      })),
    }

    sequenceSender = DocumentSequenceSender.fromMessageChannelSender(channelSender)
  })

  describe('fromMessageChannelSender', () => {
    it('should create a sequence sender from channel sender', () => {
      const sender = DocumentSequenceSender.fromMessageChannelSender(channelSender)
      assertEquals(typeof sender.sendDocumentSequence, 'function')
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
      assertEquals(result.results.length, 3)

      // Verify the message was sent with correct data
      const sendBatchSpy = channelSender.sendMessageBatch as Spy
      const sentMessages = sendBatchSpy.calls[0].args[0]
      assertEquals(sentMessages[0].body.documentId, 'doc1')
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
      const sendBatchSpy = channelSender.sendMessageBatch as Spy
      assertEquals(sendBatchSpy.calls[0].args[1], senderOptions)
    })

    it('should handle sequence without custom attributes', async () => {
      const result = await sequenceSender.sendDocumentSequence({
        sequence,
      })

      // Verify messages were sent with only sequence attributes
      assertEquals(result.results.length, 3)
      assertEquals(result.results[0].attributes?.sequenceId, 'test-sequence')
      assertEquals(result.results[0].attributes?.sequenceIndex, 0)
      assertEquals(result.results[0].attributes?.sequenceLength, 3)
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
      assertEquals(result.results.length, 2)
      assertEquals(result.results[0].attributes?.sequenceIndex, 5)
      assertEquals(result.results[0].attributes?.sequenceLength, 10)
      assertEquals(result.results[1].attributes?.sequenceIndex, 6)
    })
  })

  describe('error handling', () => {
    it('should propagate channel sender errors', async () => {
      const errorSender: MessageChannelSender<DocumentSequenceMessage<DocumentEnvelope<TestDocument>>> = {
        sendMessage: spy(async () => {
          throw new Error('Channel error')
        }),
        sendMessageBatch: spy(async () => {
          throw new Error('Channel error')
        }),
      }
      const errorSequenceSender = DocumentSequenceSender.fromMessageChannelSender(errorSender)

      try {
        await errorSequenceSender.sendDocumentSequence({
          sequence,
        })
        throw new Error('Should have thrown')
      } catch (error: unknown) {
        if (error instanceof Error) {
          assertEquals(error.message, 'Channel error')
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
      assertEquals(result.results.length, 3)
      const sendBatchSpy = channelSender.sendMessageBatch as Spy
      const sentMessages = sendBatchSpy.calls[0].args[0]

      assertEquals(sentMessages[0].body.documentId, 'doc1')
      assertEquals(sentMessages[0].attributes?.priority, 2)
      assertEquals(sentMessages[2].body.documentId, 'doc3')
      assertEquals(sentMessages[2].attributes?.priority, 1)
    })
  })
})
