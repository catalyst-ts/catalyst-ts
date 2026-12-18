import { assertEquals } from '@std/assert'
import { describe, it } from '@std/testing/bdd'

import { DocumentSequenceReceiver } from './document_sequence_receiver.ts'
import type { DocumentSequenceMessage } from './document_sequence.ts'
import { ProcessingStatus } from './message_result.ts'

function message(sequenceIndex: number, sequenceLength: number): DocumentSequenceMessage {
  return {
    body: { document: { id: String(sequenceIndex) } },
    attributes: { sequenceId: 'seq-1', sequenceIndex, sequenceLength },
  } as unknown as DocumentSequenceMessage
}

describe('DocumentSequenceReceiver.toMessageReceiver', () => {
  it('should call onSequenceStart on the first message and onSequenceEnd on the last message', async () => {
    const calls: string[] = []
    const receiver = DocumentSequenceReceiver.toMessageReceiver({
      onSequenceStart: async () => {
        calls.push('start')
      },
      onDocument: async (m) => {
        calls.push(`doc:${m.attributes?.sequenceIndex}`)
        return { status: ProcessingStatus.Success }
      },
      onSequenceEnd: async () => {
        calls.push('end')
      },
    })

    for (let i = 0; i < 3; i++) {
      await receiver.onMessage(message(i, 3))
    }

    assertEquals(calls, ['start', 'doc:0', 'doc:1', 'doc:2', 'end'])
  })

  it('should call both start and end for a sequence of one message', async () => {
    const calls: string[] = []
    const receiver = DocumentSequenceReceiver.toMessageReceiver({
      onSequenceStart: async () => {
        calls.push('start')
      },
      onDocument: async () => {
        calls.push('doc')
        return { status: ProcessingStatus.Success }
      },
      onSequenceEnd: async () => {
        calls.push('end')
      },
    })

    await receiver.onMessage(message(0, 1))
    assertEquals(calls, ['start', 'doc', 'end'])
  })
})
