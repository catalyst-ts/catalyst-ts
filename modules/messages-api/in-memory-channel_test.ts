import { assertExists } from '@std/assert'
import { beforeEach, describe, it } from '@std/testing/bdd'
import { assertSpyCall, assertSpyCalls, Spy, spy } from '@std/testing/mock'

import { InMemoryChannel, InMemoryChannelSender } from './in-memory-channel.ts'
import { BasicMessage } from './basic-message.ts'
import { MessageChannelReceiver, ProcessingStatus } from './message-channel-receiver.ts'
import { SendMessageInput } from './message-channel-sender.ts'

interface TestMessageBody {
  text: string
}
type TestMessage = BasicMessage<TestMessageBody>

describe('InMemoryChannel', () => {
  let channel: InMemoryChannel<TestMessage>
  let receiver: MessageChannelReceiver<TestMessage>

  beforeEach(() => {
    channel = new InMemoryChannel<TestMessage>('test-channel', 'test-principal', 2) // maxBufferSize = 2
    receiver = {
      onMessage: spy(async (input: SendMessageInput<TestMessage>) => {
        return {
          status: ProcessingStatus.Skipped,
        }
      }),
    }
  })

  describe('addReceiver', () => {
    it('should add a receiver to the channel', async () => {
      channel.addReceiver(receiver)
      const message = {
        messageId: '',
        channel: '',
        principal: '',
        sentAt: '',
        body: { text: 'test message' },
      }

      // Test internal method to verify receiver gets message
      await channel._deliverMessage(message)

      assertSpyCalls(receiver.onMessage as unknown as Spy, 1)
      assertSpyCall(receiver.onMessage as unknown as Spy, 0, {
        args: [message],
      })
    })
  })

  describe('message queuing and delivery', () => {
    beforeEach(() => {
      channel.addReceiver(receiver)
    })

    it('should queue messages and flush when buffer is full', async () => {
      const message1 = { body: { text: 'message 1' } }
      const message2 = { body: { text: 'message 2' } }

      await channel._queueMessage(message1)
      assertSpyCalls(receiver.onMessage as unknown as Spy, 0) // Should not deliver yet

      await channel._queueMessage(message2)
      assertSpyCalls(receiver.onMessage as unknown as Spy, 2) // Should deliver both messages

      assertSpyCall(receiver.onMessage as unknown as Spy, 0, {
        args: [message1],
      })
      assertSpyCall(receiver.onMessage as unknown as Spy, 1, {
        args: [message2],
      })
    })

    it('should handle manual flush', async () => {
      const message = { body: { text: 'test message' } }

      await channel._queueMessage(message)
      assertSpyCalls(receiver.onMessage as unknown as Spy, 0) // Not delivered yet

      await channel.flush()
      assertSpyCalls(receiver.onMessage as unknown as Spy, 1) // Delivered after flush
      assertSpyCall(receiver.onMessage as unknown as Spy, 0, {
        args: [message],
      })
    })

    it('should deliver messages to multiple receivers', async () => {
      const secondReceiver = {
        onMessage: spy(async (message: TestMessage) => {
          return {
            status: ProcessingStatus.Skipped,
          }
        }),
      }
      channel.addReceiver(secondReceiver)

      const message = {
        messageId: '',
        channel: '',
        principal: '',
        sentAt: '',
        body: { text: 'test message' },
      }
      await channel._deliverMessage(message)

      assertSpyCalls(receiver.onMessage as unknown as Spy, 1)
      assertSpyCalls(secondReceiver.onMessage as unknown as Spy, 1)
    })

    it('should handle receiver errors gracefully', async () => {
      const errorReceiver = {
        onMessage: spy(async (_message: TestMessage) => {
          throw new Error('Receiver error')
        }),
      }
      channel.addReceiver(errorReceiver)

      const consoleSpy = spy(console, 'error')
      const message = {
        messageId: '',
        channel: '',
        principal: '',
        sentAt: '',
        body: { text: 'test message' },
      }

      await channel._deliverMessage(message)

      assertSpyCalls(consoleSpy, 1)
      assertSpyCall(consoleSpy, 0, {
        args: [new Error('Receiver error')],
      })
    })
  })
})

describe('InMemoryChannelSender', () => {
  let channel: InMemoryChannel<TestMessage>
  let sender: InMemoryChannelSender<TestMessage>

  beforeEach(() => {
    channel = new InMemoryChannel<TestMessage>('test-channel', 'test-principal')
    sender = new InMemoryChannelSender<TestMessage>(channel)
  })

  // TODO: Add tests for sendMessage and sendMessageBatch once implemented
  it('should be instantiated with a channel', () => {
    assertExists(sender)
  })
})
