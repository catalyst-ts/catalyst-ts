import { assertEquals, assertExists } from '@std/assert'
import { afterEach, beforeEach, describe, it } from '@std/testing/bdd'
import { assertSpyCall, assertSpyCalls, restore, type Spy, spy } from '@std/testing/mock'

import { InMemoryChannel, InMemoryChannelSender } from './in_memory_channel.ts'
import type { BasicMessage } from './basic_message.ts'
import type { MessageReceiver } from './message_receiver.ts'
import type { MessageSenderSuccessOutput } from './message_sender.ts'
import { ProcessingStatus } from './message_result.ts'
import { _diag } from '../logger-api/internal.ts'

interface TestMessageBody {
  text: string
}
type TestMessage = BasicMessage<TestMessageBody>

describe('InMemoryChannel', () => {
  let channel: InMemoryChannel<TestMessage>
  let receiver: MessageReceiver<TestMessage>

  beforeEach(() => {
    channel = new InMemoryChannel<TestMessage>('test-channel', 'test-principal', 2)
    receiver = {
      onMessage: spy(async (message: TestMessage) => {
        return {
          status: ProcessingStatus.Skipped,
        }
      }),
    }
  })

  describe('constructor', () => {
    it('should initialize with correct parameters', async () => {
      const testChannel = new InMemoryChannel<TestMessage>(
        'my-channel',
        'test-user',
        5,
      )
      const message = { body: { text: 'test' } }
      await testChannel._queueMessage(message)
      const result = await testChannel._queueMessage(message)

      assertEquals((result as any).channel, 'my-channel')
      assertEquals((result as any).principal, 'test-user')
    })

    it('should use default buffer size if not specified', () => {
      const testChannel = new InMemoryChannel<TestMessage>(
        'my-channel',
        'test-user',
      )
      assertEquals(testChannel['maxBufferSize'], 1)
    })
  })

  describe('addReceiver', () => {
    it('should add a receiver to the channel', async () => {
      channel.addReceiver(receiver)
      const message = {
        messageId: '123',
        channel: 'test-channel',
        principal: 'test-principal',
        sentAt: new Date().toISOString(),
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

  describe('message queuing', () => {
    it('should add metadata to queued messages', async () => {
      const message = { body: { text: 'test message' } }
      const result: Omit<TestMessage, 'body'> = await channel._queueMessage(message)

      assertEquals(result.channel, 'test-channel')
      assertEquals(result.principal, 'test-principal')
      assertExists(result.messageId)
      assertExists(result.sentAt)
    })

    it('should maintain message order during delivery', async () => {
      channel.addReceiver(receiver)

      const messages = [
        { body: { text: 'first' } },
        { body: { text: 'second' } },
        { body: { text: 'third' } },
      ]

      const results: MessageSenderSuccessOutput<TestMessage>[] = []
      for (const msg of messages) {
        results.push(await channel._queueMessage(msg))
      }
      await channel.flush()

      // Verify order of delivery
      assertSpyCalls(receiver.onMessage as unknown as Spy, 3)
      for (let i = 0; i < results.length; i++) {
        assertSpyCall(receiver.onMessage as unknown as Spy, i, {
          args: [results[i]],
        })
      }
    })
  })

  describe('message queuing and delivery', () => {
    beforeEach(() => {
      channel.addReceiver(receiver)
    })

    it('should queue messages and flush when buffer is full', async () => {
      const message1 = { body: { text: 'message 1' } }
      const message2 = { body: { text: 'message 2' } }

      const result1 = await channel._queueMessage(message1)
      assertSpyCalls(receiver.onMessage as unknown as Spy, 0) // Should not deliver yet

      const result2 = await channel._queueMessage(message2)
      assertSpyCalls(receiver.onMessage as unknown as Spy, 2) // Should deliver both messages

      // Use the actual returned messages for assertions
      assertSpyCall(receiver.onMessage as unknown as Spy, 0, {
        args: [result1],
      })
      assertSpyCall(receiver.onMessage as unknown as Spy, 1, {
        args: [result2],
      })
    })

    it('should handle manual flush', async () => {
      const message = { body: { text: 'test message' } }

      const result = await channel._queueMessage(message)
      assertSpyCalls(receiver.onMessage as unknown as Spy, 0) // Not delivered yet

      await channel.flush()
      assertSpyCalls(receiver.onMessage as unknown as Spy, 1) // Delivered after flush
      assertSpyCall(receiver.onMessage as unknown as Spy, 0, {
        args: [result],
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

      const message = { body: { text: 'test message' } }
      const result = await channel._queueMessage(message)
      await channel.flush()

      assertSpyCalls(receiver.onMessage as unknown as Spy, 1)
      assertSpyCalls(secondReceiver.onMessage as unknown as Spy, 1)
      assertSpyCall(receiver.onMessage as unknown as Spy, 0, {
        args: [result],
      })
      assertSpyCall(secondReceiver.onMessage as unknown as Spy, 0, {
        args: [result],
      })
    })

    it('should handle receiver errors gracefully', async () => {
      const errorReceiver = {
        onMessage: spy(async (_message: TestMessage) => {
          throw new Error('Receiver error')
        }),
      }
      channel.addReceiver(errorReceiver)

      const diagSpy = spy(_diag, 'error')
      const message = { body: { text: 'test message' } }
      const result = await channel._queueMessage(message)
      await channel.flush()

      assertSpyCalls(diagSpy, 1)
      const errorCall = diagSpy.calls[0]
      assertEquals(errorCall.args[0], 'Failed to deliver message to receiver')
      assertEquals(errorCall.args[1]?.error, 'Receiver error')
      diagSpy.restore()
    })
  })
})

describe('InMemoryChannelSender', () => {
  let channel: InMemoryChannel<TestMessage>
  let sender: InMemoryChannelSender<TestMessage>
  let receiver: MessageReceiver<TestMessage>

  beforeEach(() => {
    channel = new InMemoryChannel<TestMessage>('test-channel', 'test-principal')
    sender = new InMemoryChannelSender<TestMessage>(channel)
    receiver = {
      onMessage: spy(async (message: TestMessage) => {
        return {
          status: ProcessingStatus.Skipped,
        }
      }),
    }
    channel.addReceiver(receiver)
  })

  describe('sendMessage', () => {
    it('should successfully send a single message', async () => {
      const message = { body: { text: 'test message' } }
      const result = await sender.sendMessage(message)

      assertExists(result.messageId)
      assertEquals(result.channel, 'test-channel')
      assertEquals(result.principal, 'test-principal')
    })

    it('should deliver message when buffer is full', async () => {
      const message = { body: { text: 'test message' } }
      await sender.sendMessage(message)

      assertSpyCalls(receiver.onMessage as unknown as Spy, 1)
    })
  })

  describe('sendMessageBatch', () => {
    it('should send multiple messages', async () => {
      const messages = [
        { body: { text: 'message 1' }, attributes: { attr1: 'first' } },
        { body: { text: 'message 2' }, attributes: { attr1: 'second' } },
      ]

      const result = await sender.sendMessageBatch(messages)
      assertEquals(result.results.length, 2)

      // Verify all messages were delivered
      assertSpyCalls(receiver.onMessage as unknown as Spy, 2)
    })

    it('should maintain message order', async () => {
      const messages = [
        { body: { text: 'first' }, attributes: { attr1: 'first' } },
        { body: { text: 'second' }, attributes: { attr1: 'second' } },
      ]

      const result = await sender.sendMessageBatch(messages)
      const deliveredMessages = result.results

      // Test the body text instead of attributes since that's what we're setting
      assertEquals(deliveredMessages[0].attributes?.attr1, 'first')
      assertEquals(deliveredMessages[1].attributes?.attr1, 'second')
    })
  })
})

describe('InMemoryChannel Integration', () => {
  afterEach(() => {
    restore() // Add this to clean up spies after each test
  })

  it('should handle end-to-end message flow', async () => {
    const receivedMessages: TestMessage[] = []

    const channel = new InMemoryChannel<TestMessage>('test-channel', 'test-user', 2)
    const sender = new InMemoryChannelSender(channel)

    const receiver1 = {
      onMessage: async (message: TestMessage) => {
        receivedMessages.push(message)
        return { status: ProcessingStatus.Skipped }
      },
    }
    const receiver2 = {
      onMessage: async (message: TestMessage) => {
        receivedMessages.push(message)
        return { status: ProcessingStatus.Skipped }
      },
    }

    channel.addReceiver(receiver1)
    channel.addReceiver(receiver2)

    const messages = [
      { body: { text: 'message 1' } },
      { body: { text: 'message 2' } },
      { body: { text: 'message 3' } },
    ]

    // Send messages and ensure they're delivered
    await sender.sendMessage(messages[0])
    await channel.flush() // Add explicit flush
    await sender.sendMessageBatch([messages[1], messages[2]])
    await channel.flush() // Add explicit flush

    // Verify all messages were received by both receivers
    assertEquals(receivedMessages.length, 6) // 3 messages * 2 receivers
    assertEquals(receivedMessages[0].body.text, 'message 1')
    assertEquals(receivedMessages[5].body.text, 'message 3')
  })

  it('should handle error scenarios gracefully', async () => {
    const channel = new InMemoryChannel<TestMessage>('test-channel', 'test-user')
    const sender = new InMemoryChannelSender(channel)

    let errorCount = 0
    const receiver = {
      onMessage: async (message: TestMessage) => {
        if (message.body.text === 'fail') {
          errorCount++
          throw new Error('Intentional failure')
        }
        return { status: ProcessingStatus.Skipped }
      },
    }

    channel.addReceiver(receiver)
    const diagSpy = spy(_diag, 'error')

    // Send mix of successful and failing messages
    await sender.sendMessage({ body: { text: 'success' } })
    await channel.flush()
    await sender.sendMessage({ body: { text: 'fail' } })
    await channel.flush()
    await sender.sendMessage({ body: { text: 'success' } })
    await channel.flush()

    assertEquals(errorCount, 1)
    assertSpyCalls(diagSpy, 1)
    diagSpy.restore()
  })
})

describe('InMemoryChannel flush', () => {
  it('should keep messages queued during a flush for the next flush', async () => {
    const channel = new InMemoryChannel<TestMessage>('test-channel', 'test-principal', 10)
    const delivered: string[] = []
    channel.addReceiver({
      onMessage: async (message: TestMessage) => {
        delivered.push(message.body.text)
        if (!message.body.text.startsWith('reply')) {
          await channel._queueMessage({ body: { text: `reply-${message.body.text}` } })
        }
        return { status: ProcessingStatus.Skipped }
      },
    })

    await channel._queueMessage({ body: { text: 'a' } })
    await channel._queueMessage({ body: { text: 'b' } })

    await channel.flush()
    assertEquals(delivered, ['a', 'b'])

    await channel.flush()
    assertEquals(delivered, ['a', 'b', 'reply-a', 'reply-b'])

    await channel.flush()
    assertEquals(delivered.length, 4)
  })
})
