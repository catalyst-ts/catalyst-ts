import { activeEventScope } from '@catalyst-ts/async-context'
import { TraceContextAPI } from '@catalyst-ts/trace-context'
import { describe, expect, it } from 'vitest'

import type { BasicMessage } from './basic_message.ts'
import { processBatch } from './batch.ts'
import { InvalidMessageError, MessageResult } from './message_result.ts'

function message(id: string, extra: Partial<BasicMessage<string, string>> = {}): BasicMessage<string, string> {
  return { messageId: id, channel: 'orders', principal: 'system', sentAt: '2026-12-20T00:00:00Z', body: id, ...extra }
}

describe('processBatch and the event scope', () => {
  it('runs each message in its own scope, with the trace context of its sender', async () => {
    const seen: unknown[] = []
    const batch = [
      message('m-1', { attributes: { correlationId: 'c-1' } }),
      message('m-2', { propagation: { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' } }),
    ]
    await processBatch(
      batch,
      async (received) => {
        await new Promise((resolve) => setTimeout(resolve, received.messageId === 'm-1' ? 5 : 1))
        seen.push([activeEventScope(), TraceContextAPI.active()?.traceId])
        return MessageResult.success()
      },
      { concurrency: 2 },
    )
    expect(seen).toEqual([
      [{ eventId: 'm-2', trigger: 'message' }, '0af7651916cd43dd8448eb211c80319c'],
      [{ eventId: 'm-1', trigger: 'message', correlationId: 'c-1' }, undefined],
    ])
    expect(activeEventScope()).toBeUndefined()
  })

  it('runs the dead letter handler in the scope of the message', async () => {
    const scopes: unknown[] = []
    await processBatch(
      [message('m-3')],
      async () => {
        throw new InvalidMessageError('bad')
      },
      {
        onDeadLetter: async () => {
          scopes.push(activeEventScope()?.eventId)
        },
      },
    )
    expect(scopes).toEqual(['m-3'])
  })
})
