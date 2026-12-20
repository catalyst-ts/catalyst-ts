import type { RawHttpHandler } from '@catalyst-ts/http-api'
import { MessageResult } from '@catalyst-ts/messages-api'
import { describe, expect, it } from 'vitest'
import { fromEnv } from './env.ts'
import { createWorkerFetchHandler, type WorkerInvocation } from './fetch.ts'
import { createWorkerQueueHandler } from './queue.ts'
import { createWorkerScheduledHandler } from './scheduled.ts'
import type { WorkerQueueMessage } from './types.ts'

interface Env {
  readonly GREETING: string
}

const ctx = { waitUntil: () => undefined }

function queueMessage(body: unknown): WorkerQueueMessage & { outcome?: string } {
  const fake: WorkerQueueMessage & { outcome?: string } = {
    id: 'q1',
    timestamp: new Date('2026-12-19T10:00:00Z'),
    body,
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

describe('fromEnv', () => {
  it('makes the handler once for each env object', async () => {
    const made: Env[] = []
    const fetch = createWorkerFetchHandler(
      fromEnv((env: Env): RawHttpHandler<WorkerInvocation<Env>> => {
        made.push(env)
        return async () => ({ statusCode: 200, headers: {}, rawBody: env.GREETING })
      }),
    )
    const first: Env = { GREETING: 'hello' }
    const second: Env = { GREETING: 'hi' }

    const texts = []
    for (const env of [first, first, second]) {
      texts.push(await (await fetch(new Request('https://example.com/'), env, ctx)).text())
    }

    expect(texts).toEqual(['hello', 'hello', 'hi'])
    expect(made).toEqual([first, second])
  })

  it('answers 500 when the factory fails', async () => {
    const fetch = createWorkerFetchHandler(
      fromEnv((_: Env): RawHttpHandler<WorkerInvocation<Env>> => {
        throw new Error('no binding')
      }),
    )
    expect((await fetch(new Request('https://example.com/'), { GREETING: 'x' }, ctx)).status).toBe(500)
  })

  it('makes scheduled handlers and queue receivers from env', async () => {
    const env: Env = { GREETING: 'hello' }
    const seen: string[] = []
    const scheduled = createWorkerScheduledHandler(
      fromEnv((e: Env) => async () => {
        seen.push(`scheduled ${e.GREETING}`)
      }),
    )
    const queue = createWorkerQueueHandler(
      fromEnv((e: Env) => async () => {
        seen.push(`queue ${e.GREETING}`)
        return MessageResult.success()
      }),
    )

    await scheduled({ scheduledTime: Date.now(), cron: '* * * * *' }, env, ctx)
    const message = queueMessage({ n: 1 })
    await queue({ queue: 'orders', messages: [message] }, env, ctx)

    expect(seen).toEqual(['scheduled hello', 'queue hello'])
    expect(message.outcome).toBe('ack')
  })
})
