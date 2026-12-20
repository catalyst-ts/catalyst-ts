import { TraceContextAPI } from '@catalyst-ts/trace-context'
import { afterEach, describe, expect, it } from 'vitest'

import type { BasicMessage } from './basic_message.ts'
import type { EventMessage } from './event_message.ts'
import { InMemoryChannel, InMemoryChannelSender } from './in_memory_channel.ts'
import { ProcessingStatus } from './message_result.ts'
import { InMemoryTopic } from './publisher.ts'
import { traceContextOf, withMessageTraceContext } from './trace_propagation.ts'

const active = { traceId: '0af7651916cd43dd8448eb211c80319c', spanId: 'b7ad6b7169203331', traceFlags: 1 }
const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'

describe('message trace propagation', () => {
  afterEach(() => TraceContextAPI.disable())

  it('adds the active trace context and its carrier to a message without trace fields', () => {
    const plain: { body: number; traceContext?: undefined } = { body: 1 }
    expect(withMessageTraceContext(plain)).toBe(plain)

    TraceContextAPI.setGlobalProvider({ active: () => active })
    expect(withMessageTraceContext(plain)).toEqual({
      body: 1,
      traceContext: active,
      propagation: { traceparent },
    })
    const own = { body: 2, propagation: { b3: '1-2-1' } }
    expect(withMessageTraceContext(own)).toBe(own)
  })

  it('uses the carrier of the provider when it gives one, for example with baggage', () => {
    const carrier = { traceparent, baggage: 'tenant=t1' }
    TraceContextAPI.setGlobalProvider({ active: () => active, carrier: () => carrier })
    const message: { body: number; traceContext?: undefined } = { body: 1 }
    expect(withMessageTraceContext(message)).toEqual({ body: 1, traceContext: active, propagation: carrier })
  })

  it('reads the trace context from the message or from its carrier', () => {
    expect(traceContextOf({ traceContext: active })).toBe(active)
    expect(traceContextOf({ propagation: { traceparent, tracestate: 'a=b' } })).toEqual({
      ...active,
      traceState: 'a=b',
    })
    expect(traceContextOf({ propagation: { baggage: 'k=v' } })).toBeUndefined()
    expect(traceContextOf({})).toBeUndefined()
  })

  it('keeps the context of the sender on a buffered message that a later send delivers', async () => {
    const channel = new InMemoryChannel<BasicMessage<string, string>>('orders', 'test-user', 2)
    const sender = new InMemoryChannelSender(channel)
    const seen: (string | undefined)[] = []
    channel.addReceiver({
      onMessage: async (message) => {
        seen.push(traceContextOf(message)?.spanId)
        return { status: ProcessingStatus.Success }
      },
    })

    TraceContextAPI.setGlobalProvider({ active: () => active })
    await sender.sendMessage({ body: 'first' })
    TraceContextAPI.setGlobalProvider({ active: () => ({ ...active, spanId: '00f067aa0ba902b7' }) })
    await sender.sendMessage({ body: 'second' })

    expect(seen).toEqual(['b7ad6b7169203331', '00f067aa0ba902b7'])
  })

  it('adds the active trace context to a published event', async () => {
    const topic = new InMemoryTopic<EventMessage<string, string>>('events', 'test-user')
    TraceContextAPI.setGlobalProvider({ active: () => active })

    const output = await topic.publish({ body: 'created' })
    expect(output.traceContext).toEqual(active)
    expect(output.propagation).toEqual({ traceparent })
  })
})
