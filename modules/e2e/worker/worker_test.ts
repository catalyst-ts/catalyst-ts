/**
 * Phase 1 exit criteria, the Workers half: the application of `phase1_app.ts` runs unchanged as a Worker in workerd,
 * with a KV namespace and real queues of Miniflare. The Lambda half is `phase1_lambda_test.ts`.
 */
import { createExecutionContext, createMessageBatch, env, getQueueResult } from 'cloudflare:test'
import { describe, expect, it, vi } from 'vitest'
import type { Order } from '../phase1_app.ts'
import worker, { type Env } from './worker.ts'

const TRACEPARENT = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'
const bindings = env as unknown as Env

async function fetch(path: string, init: RequestInit = {}): Promise<Response> {
  return await worker.fetch(new Request(`https://orders.example.com${path}`, init), bindings, createExecutionContext())
}

async function placeOrder(body: unknown, headers: Record<string, string> = {}): Promise<Order> {
  const response = await fetch('/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
  expect(response.status).toBe(202)
  return await response.json<Order>()
}

const stored = async (id: string) => await bindings.ORDERS.get<Order>(id, 'json')

describe('Phase 1 on Workers', () => {
  it('serves the controller through fetch', async () => {
    const order = await placeOrder({ item: 'book', quantity: 2 })

    const found = await fetch(`/v1/orders/${order.id}`)
    expect(found.status).toBe(200)
    expect(await found.json()).toMatchObject({ id: order.id, item: 'book' })

    const missing = await fetch('/v1/orders/o-none')
    expect(missing.status).toBe(404)
    expect(missing.headers.get('Content-Type')).toContain('application/problem+json')
    expect(await missing.json()).toMatchObject({ status: 404, detail: "No order 'o-none'" })

    const invalid = await fetch('/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"item":"book"}',
    })
    expect(invalid.status).toBe(422)
  })

  it('places the order through the real queue, with the trace of the request', async () => {
    const order = await placeOrder({ item: 'book', quantity: 2 }, { traceparent: TRACEPARENT })

    await vi.waitFor(async () => expect((await stored(order.id))?.status).toBe('placed'), { timeout: 5000 })
    expect(await stored(order.id)).toMatchObject({ traceId: '4bf92f3577b34da6a3ce929d0e0e4736' })
  })

  it('cancels the order from an event that another system sends without an envelope', async () => {
    const order = await placeOrder({ item: 'book', quantity: 2 })
    await vi.waitFor(async () => expect((await stored(order.id))?.status).toBe('placed'), { timeout: 5000 })

    await bindings.EVENTS.send({ source: 'payments', eventType: 'OrderCancelled', details: { orderId: order.id } })

    await vi.waitFor(async () => expect((await stored(order.id))?.status).toBe('cancelled'), { timeout: 5000 })
  })

  it('sends a command with a business error to the dead letter queue, and acknowledges it', async () => {
    const sent: unknown[] = []
    const queued: unknown[] = []
    const recording = (into: unknown[]) => ({ send: async (body: unknown) => void into.push(body) }) as unknown as Queue
    // The HTTP request, with queues that keep what is sent
    const recordingEnv: Env = { ...bindings, COMMANDS: recording(queued), DEAD_LETTERS: recording(sent) }
    const response = await worker.fetch(
      new Request('https://orders.example.com/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"item":"book","quantity":101}',
      }),
      recordingEnv,
      createExecutionContext(),
    )
    expect(response.status).toBe(202)

    const batch = createMessageBatch('order-commands', [
      { id: 'q-1', timestamp: new Date(), attempts: 1, body: queued[0] },
    ])
    const ctx = createExecutionContext()
    await worker.queue(batch, recordingEnv, ctx)

    expect(await getQueueResult(batch, ctx)).toMatchObject({ explicitAcks: ['q-1'], retryMessages: [] })
    expect(sent).toEqual([queued[0]])
  })
})
