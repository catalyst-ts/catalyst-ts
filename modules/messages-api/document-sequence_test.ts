import { assertEquals } from "https://deno.land/std@0.217.0/assert/mod.ts"
import { beforeEach, describe, it } from "https://deno.land/std@0.217.0/testing/bdd.ts"

import { DocumentSequence } from './document-sequence.ts'
import { MessageAttributes } from './message-attributes.ts'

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
        documents: documents,
        getDocumentId: (doc) => doc.id,
      })

      const messages = sequence.toChannelSenderBatch<TestAttributes>((doc) => ({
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
      const messages = sequence.toChannelSenderBatch<TestAttributes>((doc) => ({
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

      const messages = sequence.toChannelSenderBatch<TestAttributes>((doc) => ({
        documentType: 'test',
        priority: 1,
      }))

      assertEquals(messages.length, 0)
    })

    it('should handle adding documents in multiple batches', () => {
      const sequence = DocumentSequence.sequenceSegment<TestDocument>({
        sequenceId: 'test-sequence',
        getDocumentId: (doc) => doc.id,
      })

      // Add documents in two batches
      sequence.addDocuments([documents[0]])
      sequence.addDocuments(documents.slice(1))

      const messages = sequence.toChannelSenderBatch<TestAttributes>((doc) => ({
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

      const messages = sequence.toChannelSenderBatch<TestAttributes & { extra: string }>((doc) => ({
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
        sequenceLength: 100,
        getDocumentId: (doc) => doc.id,
      })

      sequence.addDocuments([documents[0]])
      const messages = sequence.toChannelSenderBatch<TestAttributes>((doc) => ({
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

      const messages = sequence.toChannelSenderBatch<TestAttributes>((doc) => ({
        documentType: 'test',
        priority: 1,
      }))

      assertEquals(messages[0].attributes?.sequenceLength, 3)
      assertEquals(messages[2].attributes?.sequenceLength, 3)
    })
  })
}) 