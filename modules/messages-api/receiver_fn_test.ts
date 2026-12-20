import { describe, expect, it } from 'vitest'

import type { BasicMessage } from './basic_message.ts'
import { processBatch } from './batch.ts'
import { createMessageDispatcher } from './dispatcher.ts'
import type { EventMessage } from './event_message.ts'
import { createInMemoryChannel, createInMemoryChannelSender } from './in_memory_channel.ts'
import { asMessageReceiver, type MessageReceiver } from './message_receiver.ts'
import { MessageResult } from './message_result.ts'
import { createInMemoryTopic } from './publisher.ts'

type Message = BasicMessage<string, string>

function message(id: string, channel = 'orders'): Message {
  return { messageId: id, channel, principal: 'p', sentAt: '', body: id }
}

describe('receiver functions', () => {
  it('asMessageReceiver keeps a receiver object and wraps a function', async () => {
    const object: MessageReceiver<Message> = { onMessage: async () => MessageResult.success() }
    expect(asMessageReceiver(object)).toBe(object)
    expect(await asMessageReceiver<Message>(async () => MessageResult.skipped()).onMessage(message('1'))).toEqual(
      MessageResult.skipped(),
    )
    expect(() => asMessageReceiver({} as MessageReceiver<Message>)).toThrow('A receiver needs an onMessage method')
  })

  it('accepts functions in the dispatcher, its resolver and processBatch', async () => {
    const seen: string[] = []
    const dispatcher = createMessageDispatcher<Message>({
      resolve: async (route) =>
        route === 'late'
          ? async (m) => {
              seen.push(`late:${m.body}`)
              return MessageResult.success()
            }
          : undefined,
    }).route('orders', async (m) => {
      seen.push(`orders:${m.body}`)
      return MessageResult.success()
    })

    const result = await processBatch([message('a'), message('b', 'late')], (m) => dispatcher.onMessage(m))
    expect(seen).toEqual(['orders:a', 'late:b'])
    expect(result.retryMessageIds).toEqual([])
  })

  it('accepts functions in the in-memory channel and topic', async () => {
    const seen: string[] = []
    const channel = createInMemoryChannel<Message>('orders', 'p')
    channel.addReceiver(async (m) => {
      seen.push(`channel:${m.body}`)
      return MessageResult.success()
    })
    await createInMemoryChannelSender(channel).sendMessage({ body: 'x' })

    const topic = createInMemoryTopic<EventMessage<string, string>>('events', 'p')
    topic.subscribe(async (m) => {
      seen.push(`topic:${m.body}`)
      return MessageResult.success()
    })
    await topic.publish({ body: 'y' })

    expect(seen).toEqual(['channel:x', 'topic:y'])
  })
})
