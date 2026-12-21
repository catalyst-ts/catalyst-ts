import type { DocumentSequenceMessage } from '@catalyst-ts/messages-api'
import { ProcessingStatus } from '@catalyst-ts/messages-api'
import { describe, expect, it } from 'vitest'
import { createDocumentSequenceMessageReceiver } from './receivers.ts'

function message(sequenceIndex: number, sequenceLength: number): DocumentSequenceMessage {
  return {
    body: { document: { id: String(sequenceIndex) } },
    attributes: { sequenceId: 'seq-1', sequenceIndex, sequenceLength },
  } as unknown as DocumentSequenceMessage
}

describe('createDocumentSequenceMessageReceiver', () => {
  it('should call onSequenceStart on the first message and onSequenceEnd on the last message', async () => {
    const calls: string[] = []
    const receiver = createDocumentSequenceMessageReceiver({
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

    expect(calls).toEqual(['start', 'doc:0', 'doc:1', 'doc:2', 'end'])
  })

  it('should call both start and end for a sequence of one message', async () => {
    const calls: string[] = []
    const receiver = createDocumentSequenceMessageReceiver({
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
    expect(calls).toEqual(['start', 'doc', 'end'])
  })
})
