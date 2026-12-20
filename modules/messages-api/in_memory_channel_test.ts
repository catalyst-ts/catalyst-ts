import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BasicMessage } from './basic_message.ts'
import { createInMemoryChannel, createInMemoryChannelSender, type InMemoryChannel } from './in_memory_channel.ts'
import type { MessageReceiver } from './message_receiver.ts'
import { ProcessingStatus } from './message_result.ts'
import type { MessageSender, MessageSenderSuccessOutput } from './message_sender.ts'

interface TestMessageBody {
  text: string
}
type TestMessage = BasicMessage<TestMessageBody, string>

describe('createInMemoryChannel', () => {
  let channel: InMemoryChannel<TestMessage>
  let receiver: MessageReceiver<TestMessage>

  beforeEach(() => {
    channel = createInMemoryChannel<TestMessage>('test-channel', 'test-principal', 2)
    receiver = {
      onMessage: vi.fn(async (message: TestMessage) => {
        return {
          status: ProcessingStatus.Skipped,
        }
      }),
    }
  })

  describe('constructor', () => {
    it('should initialize with correct parameters', async () => {
      const testChannel = createInMemoryChannel<TestMessage>('my-channel', 'test-user', 5)
      const message = { body: { text: 'test' } }
      await testChannel._queueMessage(message)
      const result = await testChannel._queueMessage(message)

      expect((result as any).channel).toEqual('my-channel')
      expect((result as any).principal).toEqual('test-user')
    })

    it('should use a buffer size of 1 if not specified, so a message is delivered at once', async () => {
      const testChannel = createInMemoryChannel<TestMessage>('my-channel', 'test-user')
      const delivered: TestMessage[] = []
      testChannel.addReceiver(async (message) => {
        delivered.push(message)
        return { status: ProcessingStatus.Success }
      })
      await testChannel._queueMessage({ body: { text: 'now' } })
      expect(delivered.map((message) => message.body)).toEqual([{ text: 'now' }])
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

      expect(receiver.onMessage).toHaveBeenCalledTimes(1)
      expect(receiver.onMessage).toHaveBeenNthCalledWith(1, message)
    })
  })

  describe('message queuing', () => {
    it('should add metadata to queued messages', async () => {
      const message = { body: { text: 'test message' } }
      const result: Omit<TestMessage, 'body'> = await channel._queueMessage(message)

      expect(result.channel).toEqual('test-channel')
      expect(result.principal).toEqual('test-principal')
      expect(result.messageId).toBeDefined()
      expect(result.sentAt).toBeDefined()
    })

    it('should maintain message order during delivery', async () => {
      channel.addReceiver(receiver)

      const messages = [{ body: { text: 'first' } }, { body: { text: 'second' } }, { body: { text: 'third' } }]

      const results: MessageSenderSuccessOutput<TestMessage>[] = []
      for (const msg of messages) {
        results.push(await channel._queueMessage(msg))
      }
      await channel.flush()

      // Verify order of delivery
      expect(receiver.onMessage).toHaveBeenCalledTimes(3)
      for (let i = 0; i < results.length; i++) {
        expect(receiver.onMessage).toHaveBeenNthCalledWith(i + 1, results[i])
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
      expect(receiver.onMessage).toHaveBeenCalledTimes(0) // Should not deliver yet

      const result2 = await channel._queueMessage(message2)
      expect(receiver.onMessage).toHaveBeenCalledTimes(2) // Should deliver both messages

      // Use the actual returned messages for assertions
      expect(receiver.onMessage).toHaveBeenNthCalledWith(1, result1)
      expect(receiver.onMessage).toHaveBeenNthCalledWith(2, result2)
    })

    it('should handle manual flush', async () => {
      const message = { body: { text: 'test message' } }

      const result = await channel._queueMessage(message)
      expect(receiver.onMessage).toHaveBeenCalledTimes(0) // Not delivered yet

      await channel.flush()
      expect(receiver.onMessage).toHaveBeenCalledTimes(1) // Delivered after flush
      expect(receiver.onMessage).toHaveBeenNthCalledWith(1, result)
    })

    it('should deliver messages to multiple receivers', async () => {
      const secondReceiver = {
        onMessage: vi.fn(async (message: TestMessage) => {
          return {
            status: ProcessingStatus.Skipped,
          }
        }),
      }
      channel.addReceiver(secondReceiver)

      const message = { body: { text: 'test message' } }
      const result = await channel._queueMessage(message)
      await channel.flush()

      expect(receiver.onMessage).toHaveBeenCalledTimes(1)
      expect(secondReceiver.onMessage).toHaveBeenCalledTimes(1)
      expect(receiver.onMessage).toHaveBeenNthCalledWith(1, result)
      expect(secondReceiver.onMessage).toHaveBeenNthCalledWith(1, result)
    })

    it('should handle receiver errors gracefully', async () => {
      const errorReceiver = {
        onMessage: vi.fn(async (_message: TestMessage) => {
          throw new Error('Receiver error')
        }),
      }
      channel.addReceiver(errorReceiver)

      const message = { body: { text: 'test message' } }
      await channel._queueMessage(message)
      await channel.flush()

      // A thrown error is a Fault: it is retried, and after the last attempt the message is a dead letter
      expect(errorReceiver.onMessage).toHaveBeenCalledTimes(3)
      expect(channel.deadLetters).toHaveLength(1)
      expect(channel.deadLetters[0]).toMatchObject({
        receiver: 1,
        attempts: 3,
        result: { status: 'Fault', details: { message: 'Receiver error' } },
      })
    })
  })
})

describe('createInMemoryChannelSender', () => {
  let channel: InMemoryChannel<TestMessage>
  let sender: MessageSender<TestMessage>
  let receiver: MessageReceiver<TestMessage>

  beforeEach(() => {
    channel = createInMemoryChannel<TestMessage>('test-channel', 'test-principal')
    sender = createInMemoryChannelSender<TestMessage>(channel)
    receiver = {
      onMessage: vi.fn(async (message: TestMessage) => {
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

      expect(result.messageId).toBeDefined()
      expect(result.channel).toEqual('test-channel')
      expect(result.principal).toEqual('test-principal')
    })

    it('should deliver message when buffer is full', async () => {
      const message = { body: { text: 'test message' } }
      await sender.sendMessage(message)

      expect(receiver.onMessage).toHaveBeenCalledTimes(1)
    })
  })

  describe('sendMessageBatch', () => {
    it('should send multiple messages', async () => {
      const messages = [
        { body: { text: 'message 1' }, attributes: { attr1: 'first' } },
        { body: { text: 'message 2' }, attributes: { attr1: 'second' } },
      ]

      const result = await sender.sendMessageBatch(messages)
      expect(result.results.length).toEqual(2)

      // Verify all messages were delivered
      expect(receiver.onMessage).toHaveBeenCalledTimes(2)
    })

    it('should maintain message order', async () => {
      const messages = [
        { body: { text: 'first' }, attributes: { attr1: 'first' } },
        { body: { text: 'second' }, attributes: { attr1: 'second' } },
      ]

      const result = await sender.sendMessageBatch(messages)
      const deliveredMessages = result.results

      // Test the body text instead of attributes since that's what we're setting
      expect(deliveredMessages[0].attributes?.attr1).toEqual('first')
      expect(deliveredMessages[1].attributes?.attr1).toEqual('second')
    })
  })
})

describe('createInMemoryChannel integration', () => {
  afterEach(() => {
    vi.restoreAllMocks() // Add this to clean up spies after each test
  })

  it('should handle end-to-end message flow', async () => {
    const receivedMessages: TestMessage[] = []

    const channel = createInMemoryChannel<TestMessage>('test-channel', 'test-user', 2)
    const sender = createInMemoryChannelSender(channel)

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

    const messages = [{ body: { text: 'message 1' } }, { body: { text: 'message 2' } }, { body: { text: 'message 3' } }]

    // Send messages and ensure they're delivered
    await sender.sendMessage(messages[0])
    await channel.flush() // Add explicit flush
    await sender.sendMessageBatch([messages[1], messages[2]])
    await channel.flush() // Add explicit flush

    // Verify all messages were received by both receivers
    expect(receivedMessages.length).toEqual(6) // 3 messages * 2 receivers
    expect(receivedMessages[0].body.text).toEqual('message 1')
    expect(receivedMessages[5].body.text).toEqual('message 3')
  })

  it('should handle error scenarios gracefully', async () => {
    const channel = createInMemoryChannel<TestMessage>('test-channel', 'test-user')
    const sender = createInMemoryChannelSender(channel)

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

    // Send mix of successful and failing messages
    await sender.sendMessage({ body: { text: 'success' } })
    await channel.flush()
    await sender.sendMessage({ body: { text: 'fail' } })
    await channel.flush()
    await sender.sendMessage({ body: { text: 'success' } })
    await channel.flush()

    expect(errorCount).toEqual(3)
    expect(channel.deadLetters.map((letter) => letter.message.body.text)).toEqual(['fail'])
  })
})

describe('createInMemoryChannel flush', () => {
  it('should keep messages queued during a flush for the next flush', async () => {
    const channel = createInMemoryChannel<TestMessage>('test-channel', 'test-principal', 10)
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
    expect(delivered).toEqual(['a', 'b'])

    await channel.flush()
    expect(delivered).toEqual(['a', 'b', 'reply-a', 'reply-b'])

    await channel.flush()
    expect(delivered.length).toEqual(4)
  })
})
