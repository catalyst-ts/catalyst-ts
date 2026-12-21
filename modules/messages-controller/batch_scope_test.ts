import { activeEventScope, activeSignal } from '@catalyst-ts/async-context'
import type { BasicMessage } from '@catalyst-ts/messages-api'
import { InvalidMessageError, MessageResult } from '@catalyst-ts/messages-api'
import { TraceContextAPI } from '@catalyst-ts/trace-context'
import { describe, expect, it } from 'vitest'
import { processBatch } from './batch.ts'

function message(id: string, extra: Partial<BasicMessage<string, string>> = {}): BasicMessage<string, string> {
  return { messageId: id, channel: 'orders', principal: 'system', sentAt: '2026-12-20T00:00:00Z', body: id, ...extra }
}

describe('processBatch and the event scope', () => {
  it('gives the signal to each message, and retries the messages that have not started after it aborts', async () => {
    const controller = new AbortController()
    const seen: unknown[] = []
    const result = await processBatch(
      [message('m-1'), message('m-2'), message('m-3')],
      async (received) => {
        seen.push([received.messageId, activeSignal()])
        if (received.messageId === 'm-1') {
          controller.abort()
        }
        return MessageResult.success()
      },
      { signal: controller.signal },
    )
    expect(seen).toEqual([['m-1', controller.signal]])
    expect(result.retryMessageIds).toEqual(['m-2', 'm-3'])
    expect(result.items[1]?.result).toMatchObject({ status: 'Fault', details: { code: 'NotProcessed' } })
  })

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

  it('resolves the principal of each message in its scope, before the receiver gets it', async () => {
    const batch = [message('m-1'), message('m-2')]
    const received: unknown[] = []
    const result = await processBatch(
      batch,
      async (m) => {
        received.push([m.messageId, m.principal])
        return MessageResult.success()
      },
      {
        resolvePrincipal: async (m) => {
          if (m.messageId === 'm-2') {
            throw new Error('directory unavailable')
          }
          return `${m.principal}@${activeEventScope()?.eventId}`
        },
      },
    )
    expect(received).toEqual([['m-1', 'system@m-1']])
    // The results keep the message as it came; a failed resolve is a failed message
    expect(result.items[0]?.message).toBe(batch[0])
    expect(result.items[1]?.result.status).toBe('Fault')
    expect(result.retryMessageIds).toEqual(['m-2'])
  })
})
