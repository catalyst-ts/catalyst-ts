import { type BasicMessage, MessageResult } from '@catalyst-ts/messages-api'
import { type TraceContext, TraceContextAPI } from '@catalyst-ts/trace-context'
import { afterEach, describe, expect, it } from 'vitest'
import { createWorkerQueueHandler } from './queue.ts'
import { createWorkerQueueSender } from './queue_sender.ts'
import type {
  WorkerQueueMessage,
  WorkerQueueProducer,
  WorkerQueueSendOptions,
  WorkerQueueSendRequest,
} from './types.ts'

interface Sent {
  readonly body: unknown
  readonly options?: WorkerQueueSendOptions
}

/** A queue binding that keeps what is sent. With `batches`, it also has `sendBatch`. */
function fakeQueue(options: { batches?: boolean; fail?: boolean } = {}) {
  const sent: Sent[] = []
  const batches: WorkerQueueSendRequest[][] = []
  const producer: WorkerQueueProducer = {
    send: async (body, sendOptions) => {
      if (options.fail === true) {
        throw new Error('queue is down')
      }
      sent.push(sendOptions === undefined ? { body } : { body, options: sendOptions })
    },
    ...(options.batches === true
      ? {
          sendBatch: async (messages: Iterable<WorkerQueueSendRequest>) => {
            if (options.fail === true) {
              throw new Error('queue is down')
            }
            batches.push([...messages])
          },
        }
      : {}),
  }
  return { producer, sent, batches }
}

/** What the Workers runtime delivers for a body that was sent. */
function delivered(id: string, body: unknown): WorkerQueueMessage & { outcome?: string } {
  const fake: WorkerQueueMessage & { outcome?: string } = {
    id,
    timestamp: new Date('2026-12-19T10:00:05Z'),
    // A structured clone, as the queue keeps it
    body: structuredClone(body),
    attempts: 1,
    ack: () => {
      fake.outcome = 'ack'
    },
    retry: () => {
      fake.outcome = 'retry'
    },
  }
  return fake
}

const active: TraceContext = {
  traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
  spanId: '00f067aa0ba902b7',
  traceFlags: 1,
}

afterEach(() => {
  TraceContextAPI.disable()
})

type Order = BasicMessage<{ readonly orderId: string }>

describe('createWorkerQueueSender', () => {
  it('sends an envelope with the id, time, attributes and trace context of the active context', async () => {
    TraceContextAPI.setGlobalProvider({ active: () => active })
    const queue = fakeQueue()
    const sender = createWorkerQueueSender<Order>(queue.producer, { queue: 'orders' })

    const output = await sender.sendMessage({ body: { orderId: 'o-1' }, attributes: { correlationId: 'c-1' } })

    expect(output).toMatchObject({
      channel: 'orders',
      principal: { subject: { id: 'orders', type: 'System' } },
      attributes: { correlationId: 'c-1' },
      traceContext: active,
      propagation: { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' },
    })
    expect(queue.sent).toEqual([
      {
        body: {
          $catalyst: 1,
          messageId: output.messageId,
          sentAt: output.sentAt,
          attributes: { correlationId: 'c-1' },
          propagation: { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' },
          body: { orderId: 'o-1' },
        },
        options: {},
      },
    ])
  })

  it('gets the message to the receiver with its id, attributes and trace context', async () => {
    TraceContextAPI.setGlobalProvider({ active: () => active })
    const queue = fakeQueue()
    const sender = createWorkerQueueSender<Order>(queue.producer, { queue: 'orders' })
    const output = await sender.sendMessage({ body: { orderId: 'o-1' }, attributes: { correlationId: 'c-1' } })
    TraceContextAPI.disable()

    const received: Order[] = []
    const handler = createWorkerQueueHandler<unknown, Order['body']>(async (message) => {
      received.push(message)
      return MessageResult.success()
    })
    const message = delivered('q-1', queue.sent[0]?.body)
    await handler({ queue: 'orders', messages: [message] }, {}, { waitUntil: () => undefined })

    expect(received).toEqual([
      {
        messageId: output.messageId,
        channel: 'orders',
        principal: output.principal,
        sentAt: output.sentAt,
        attributes: { correlationId: 'c-1' },
        propagation: output.propagation,
        body: { orderId: 'o-1' },
      },
    ])
    expect(message.outcome).toBe('ack')
  })

  it('sends only the body without the envelope, with the content type and the delay', async () => {
    const queue = fakeQueue()
    const sender = createWorkerQueueSender<Order>(queue.producer, {
      queue: 'orders',
      envelope: false,
      contentType: 'json',
    })

    await sender.sendMessage({ body: { orderId: 'o-1' } }, { delaySeconds: 30 })

    expect(queue.sent).toEqual([{ body: { orderId: 'o-1' }, options: { contentType: 'json', delaySeconds: 30 } }])
  })

  it('throws for a group id, a deduplication id or a delay over 12 hours', async () => {
    const sender = createWorkerQueueSender<Order>(fakeQueue().producer, { queue: 'orders' })
    const body = { orderId: 'o-1' }

    await expect(sender.sendMessage({ body }, { groupId: 'g' })).rejects.toThrow(/no message groups/)
    await expect(sender.sendMessage({ body }, { deduplicationId: 'd' })).rejects.toThrow(/no message groups/)
    await expect(sender.sendMessage({ body }, { delaySeconds: 43_201 })).rejects.toThrow(/Invalid delay/)
  })

  it('sends a batch with sendBatch, at most 100 messages in each call', async () => {
    const queue = fakeQueue({ batches: true })
    const sender = createWorkerQueueSender<Order>(queue.producer, { queue: 'orders' })
    const inputs = Array.from({ length: 150 }, (_, i) => ({ body: { orderId: `o-${i}` } }))

    const { results } = await sender.sendMessageBatch(inputs)

    expect(queue.batches.map((batch) => batch.length)).toEqual([100, 50])
    expect(results).toHaveLength(150)
    expect(results.every((result) => 'channel' in result)).toBe(true)
  })

  it('sends a batch one by one without sendBatch, and gives faults when the queue fails', async () => {
    const working = fakeQueue()
    const sender = createWorkerQueueSender<Order>(working.producer, { queue: 'orders' })
    await sender.sendMessageBatch([{ body: { orderId: 'o-1' } }, { body: { orderId: 'o-2' } }], { delaySeconds: 5 })
    expect(working.sent.map((sent) => sent.options)).toEqual([{ delaySeconds: 5 }, { delaySeconds: 5 }])

    const failing = createWorkerQueueSender<Order>(fakeQueue({ batches: true, fail: true }).producer, {
      queue: 'orders',
    })
    const { results } = await failing.sendMessageBatch([{ body: { orderId: 'o-1' }, attributes: { a: 1 } }])
    expect(results).toEqual([
      { messageId: expect.any(String), attributes: { a: 1 }, code: 'SendFailed', message: 'queue is down' },
    ])
  })
})
