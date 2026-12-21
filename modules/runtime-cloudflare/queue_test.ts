import { type BasicMessage, InvalidMessageError, MessageResult } from '@catalyst-ts/messages-api'
import { describe, expect, it } from 'vitest'
import { createWorkerQueueHandler, fromQueueMessage } from './queue.ts'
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
      principal: {
        subject: { id: 'orders', type: 'System' },
        authentication: { id: 'orders', login: 'orders', method: 'IAM' },
      },
      sentAt: '2026-12-19T10:00:00.000Z',
      body: { n: 1 },
    })
  })
})

describe('createWorkerQueueHandler', () => {
  it('acknowledges successes and retries faults, with the delay of retryAfter', async () => {
    const messages = [message('ok', { n: 1 }), message('fault', { n: 2 }), message('later', { n: 4 })]
    await createWorkerQueueHandler<unknown, Order>(receiver, { parseBody })(batch(...messages), {}, ctx)
    expect(messages.map((m) => m.outcome)).toEqual(['ack', 'retry', 'retry'])
    expect(messages[1].retryOptions).toBeUndefined()
    expect(messages[2].retryOptions).toEqual({ delaySeconds: 30 })
  })

  it('retries dead letters and invalid messages by default, so the dead letter queue of the consumer gets them', async () => {
    const messages = [message('error', { n: 3 }), message('bad', 'not an order')]
    await createWorkerQueueHandler<unknown, Order>(receiver, { parseBody })(batch(...messages), {}, ctx)
    expect(messages.map((m) => m.outcome)).toEqual(['retry', 'retry'])
  })

  it('acknowledges dead letters and invalid messages with ack', async () => {
    const messages = [message('error', { n: 3 }), message('bad', 'not an order'), message('fault', { n: 2 })]
    await createWorkerQueueHandler<unknown, Order>(receiver, { parseBody, deadLetters: 'ack' })(
      batch(...messages),
      {},
      ctx,
    )
    expect(messages.map((m) => m.outcome)).toEqual(['ack', 'ack', 'retry'])
  })

  it('sends dead letters and invalid messages to a dead letter queue, then acknowledges them', async () => {
    const sent: unknown[] = []
    const env = { DLQ: { send: async (body: unknown) => void sent.push(body) } }
    const messages = [message('error', { n: 3 }), message('bad', 'not an order'), message('ok', { n: 1 })]
    await createWorkerQueueHandler<typeof env, Order>(receiver, { parseBody, deadLetters: (e) => e.DLQ })(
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
    await createWorkerQueueHandler<typeof env, Order>(receiver, { parseBody, deadLetters: (e) => e.DLQ })(
      batch(...messages),
      env,
      ctx,
    )
    expect(messages.map((m) => m.outcome)).toEqual(['retry', 'retry'])
  })

  it('acknowledges a dead letter that onDeadLetter took', async () => {
    const taken: string[] = []
    const messages = [message('error', { n: 3 })]
    await createWorkerQueueHandler<unknown, Order>(receiver, {
      onDeadLetter: async (item) => void taken.push(item.message.messageId),
    })(batch(...messages), {}, ctx)
    expect(taken).toEqual(['error'])
    expect(messages[0].outcome).toBe('ack')
  })

  it('does not take a dead letter queue and onDeadLetter together', () => {
    expect(() =>
      createWorkerQueueHandler(receiver, {
        deadLetters: () => ({ send: async () => undefined }),
        onDeadLetter: async () => undefined,
      }),
    ).toThrow(TypeError)
  })
})

describe('envelopes', () => {
  const envelope = (messageId: string, body: unknown, extra: Record<string, unknown> = {}) => ({
    $catalyst: 1,
    messageId,
    sentAt: '2026-12-19T09:59:00.000Z',
    body,
    ...extra,
  })

  it('unwraps an envelope: the id, time, attributes and propagation come from it', () => {
    const propagation = { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' }
    const mapped = fromQueueMessage(
      message('q-1', envelope('m-1', { n: 1 }, { attributes: { correlationId: 'c-1' }, propagation })),
      'orders',
      { parseBody },
    )
    expect(mapped).toMatchObject({
      messageId: 'm-1',
      sentAt: '2026-12-19T09:59:00.000Z',
      attributes: { correlationId: 'c-1' },
      propagation,
      body: { n: 1 },
    })
  })

  it('keeps the body as it is with envelope false', () => {
    const body = envelope('m-1', { n: 1 })
    expect(fromQueueMessage(message('q-1', body), 'orders', { envelope: false })).toMatchObject({
      messageId: 'q-1',
      body,
    })
  })

  it('handles an envelope that is not valid as an invalid message', async () => {
    const versions = message('q-1', { ...envelope('m-1', { n: 1 }), $catalyst: 2 })
    const attributes = message('q-2', envelope('m-2', { n: 1 }, { attributes: { nested: { a: 1 } } }))
    const noBody = message('q-3', { $catalyst: 1, messageId: 'm-3', sentAt: '2026-12-19T09:59:00.000Z' })
    const sent: unknown[] = []
    await createWorkerQueueHandler(receiver, {
      deadLetters: () => ({ send: async (body) => void sent.push(body) }),
    })(batch(versions, attributes, noBody), {}, ctx)

    expect([versions.outcome, attributes.outcome, noBody.outcome]).toEqual(['ack', 'ack', 'ack'])
    expect(sent).toEqual([versions.body, attributes.body, noBody.body])
  })

  it('settles each queue message, also when two envelopes have the same id', async () => {
    const first = message('q-1', envelope('same', { n: 1 }))
    const second = message('q-2', envelope('same', { n: 2 }))
    await createWorkerQueueHandler(receiver, { parseBody })(batch(first, second), {}, ctx)
    expect([first.outcome, second.outcome]).toEqual(['ack', 'retry'])
  })

  it('sends the whole envelope to the dead letter queue', async () => {
    const failed = message('q-1', envelope('m-1', { n: 3 }, { attributes: { correlationId: 'c-1' } }))
    const sent: unknown[] = []
    await createWorkerQueueHandler(receiver, {
      parseBody,
      deadLetters: () => ({ send: async (body) => void sent.push(body) }),
    })(batch(failed), {}, ctx)
    expect(sent).toEqual([failed.body])
  })
})
