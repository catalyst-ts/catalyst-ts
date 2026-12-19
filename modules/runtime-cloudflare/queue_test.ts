import { type BasicMessage, InvalidMessageError, MessageResult } from '@catalyst-ts/messages-api'
import { describe, expect, it } from 'vitest'
import { fromQueueMessage, workerQueueHandler } from './queue.ts'
import type { WorkerMessageBatch, WorkerQueueMessage, WorkerQueueRetryOptions } from './types.ts'

interface FakeMessage extends WorkerQueueMessage {
  outcome?: 'ack' | 'retry'
  retryOptions?: WorkerQueueRetryOptions
}

function message(id: string, body: unknown): FakeMessage {
  const fake: FakeMessage = {
    id,
    timestamp: new Date('2026-12-19T10:00:00Z'),
    body,
    attempts: 1,
    ack() {
      fake.outcome = 'ack'
    },
    retry(options) {
      fake.outcome = 'retry'
      fake.retryOptions = options
    },
  }
  return fake
}

function batch(...messages: FakeMessage[]): WorkerMessageBatch {
  return { queue: 'orders', messages }
}

type Order = { readonly n: number }

// 1: success, 2: fault, 3: error, 4: fault with retryAfter
const receiver = async ({ body }: BasicMessage<Order>): Promise<MessageResult> => {
  switch (body.n) {
    case 1:
      return MessageResult.success()
    case 2:
      return MessageResult.fault({ message: 'busy' })
    case 3:
      throw new InvalidMessageError('bad order')
    default:
      return MessageResult.fault({ message: 'rate limited' }, { retryAfter: 29.5 })
  }
}

const parseBody = (body: unknown): Order => {
  if (typeof body !== 'object' || body === null || typeof (body as Order).n !== 'number') {
    throw new TypeError('Not an order')
  }
  return body as Order
}

const ctx = { waitUntil: () => undefined }

describe('fromQueueMessage', () => {
  it('maps the id, the queue, the time and the body, with the queue as the principal', () => {
    expect(fromQueueMessage(message('m1', { n: 1 }), 'orders')).toEqual({
      messageId: 'm1',
      channel: 'orders',
      principal: { subject: { id: 'orders', type: 'System' }, authentication: { id: 'orders', method: 'IAM' } },
      sentAt: '2026-12-19T10:00:00.000Z',
      body: { n: 1 },
    })
  })
})

describe('workerQueueHandler', () => {
  it('acknowledges successes and retries faults, with the delay of retryAfter', async () => {
    const messages = [message('ok', { n: 1 }), message('fault', { n: 2 }), message('later', { n: 4 })]
    await workerQueueHandler<unknown, Order>(receiver, { parseBody })(batch(...messages), {}, ctx)
    expect(messages.map((m) => m.outcome)).toEqual(['ack', 'retry', 'retry'])
    expect(messages[1].retryOptions).toBeUndefined()
    expect(messages[2].retryOptions).toEqual({ delaySeconds: 30 })
  })

  it('retries dead letters and invalid messages by default, so the dead letter queue of the consumer gets them', async () => {
    const messages = [message('error', { n: 3 }), message('bad', 'not an order')]
    await workerQueueHandler<unknown, Order>(receiver, { parseBody })(batch(...messages), {}, ctx)
    expect(messages.map((m) => m.outcome)).toEqual(['retry', 'retry'])
  })

  it('acknowledges dead letters and invalid messages with ack', async () => {
    const messages = [message('error', { n: 3 }), message('bad', 'not an order'), message('fault', { n: 2 })]
    await workerQueueHandler<unknown, Order>(receiver, { parseBody, deadLetters: 'ack' })(batch(...messages), {}, ctx)
    expect(messages.map((m) => m.outcome)).toEqual(['ack', 'ack', 'retry'])
  })

  it('sends dead letters and invalid messages to a dead letter queue, then acknowledges them', async () => {
    const sent: unknown[] = []
    const env = { DLQ: { send: async (body: unknown) => void sent.push(body) } }
    const messages = [message('error', { n: 3 }), message('bad', 'not an order'), message('ok', { n: 1 })]
    await workerQueueHandler<typeof env, Order>(receiver, { parseBody, deadLetters: (e) => e.DLQ })(
      batch(...messages),
      env,
      ctx,
    )
    expect(sent).toEqual([{ n: 3 }, 'not an order'])
    expect(messages.map((m) => m.outcome)).toEqual(['ack', 'ack', 'ack'])
  })

  it('retries a dead letter when the dead letter queue fails', async () => {
    const env = {
      DLQ: {
        send: async () => {
          throw new Error('queue down')
        },
      },
    }
    const messages = [message('error', { n: 3 }), message('bad', 'not an order')]
    await workerQueueHandler<typeof env, Order>(receiver, { parseBody, deadLetters: (e) => e.DLQ })(
      batch(...messages),
      env,
      ctx,
    )
    expect(messages.map((m) => m.outcome)).toEqual(['retry', 'retry'])
  })

  it('acknowledges a dead letter that onDeadLetter took', async () => {
    const taken: string[] = []
    const messages = [message('error', { n: 3 })]
    await workerQueueHandler<unknown, Order>(receiver, {
      onDeadLetter: async (item) => void taken.push(item.message.messageId),
    })(batch(...messages), {}, ctx)
    expect(taken).toEqual(['error'])
    expect(messages[0].outcome).toBe('ack')
  })

  it('does not take a dead letter queue and onDeadLetter together', () => {
    expect(() =>
      workerQueueHandler(receiver, {
        deadLetters: () => ({ send: async () => undefined }),
        onDeadLetter: async () => undefined,
      }),
    ).toThrow(TypeError)
  })
})
