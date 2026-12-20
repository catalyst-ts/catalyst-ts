import { activeSignal } from '@catalyst-ts/async-context'
import type { RawHttpHandler } from '@catalyst-ts/http-api'
import { MessageResult } from '@catalyst-ts/messages-api'
import type { Context } from 'aws-lambda'
import { describe, expect, it } from 'vitest'

import { DEFAULT_DEADLINE_MARGIN_MS, deadlineSignal } from './deadline.ts'
import { createLambdaHttpHandler, type LambdaInvocation } from './http.ts'
import { createLambdaScheduleHandler, createLambdaSqsHandler } from './messages.ts'
import { apiGatewayV2Event, scheduledRuleEvent, sqsEvent } from './testing.ts'

function context(remainingMs: number): Context {
  const end = Date.now() + remainingMs
  return { awsRequestId: 'aws-1', functionName: 'orders', getRemainingTimeInMillis: () => end - Date.now() } as Context
}

function abortedWithin(signal: AbortSignal | undefined, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal === undefined) {
      resolve(false)
      return
    }
    if (signal.aborted) {
      resolve(true)
      return
    }
    const timer = setTimeout(() => resolve(false), ms)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      resolve(true)
    })
  })
}

describe('deadlineSignal', () => {
  it('aborts the margin before the timeout', async () => {
    const signal = deadlineSignal(context(DEFAULT_DEADLINE_MARGIN_MS + 50))
    expect(signal?.aborted).toBe(false)
    expect(await abortedWithin(signal, 1000)).toBe(true)
  })

  it('aborts at once when less time than the margin is left', async () => {
    expect(await abortedWithin(deadlineSignal(context(100), 500), 100)).toBe(true)
  })

  it('does not abort before the deadline', async () => {
    expect(await abortedWithin(deadlineSignal(context(10_000), 500), 50)).toBe(false)
  })

  it('gives no signal for a context without the remaining time', () => {
    expect(deadlineSignal({} as Context)).toBeUndefined()
  })
})

describe('the Lambda handlers give the deadline to the event', () => {
  it('HTTP: on the raw request', async () => {
    let seen: AbortSignal | undefined
    const handler: RawHttpHandler<LambdaInvocation> = async (request) => {
      seen = request.signal
      return { statusCode: 204, headers: {} }
    }
    await createLambdaHttpHandler(handler, { deadlineMarginMs: 1000 })(apiGatewayV2Event(), context(1050))
    expect(await abortedWithin(seen, 1000)).toBe(true)
  })

  it('SQS: in the scope of each message', async () => {
    const seen: (AbortSignal | undefined)[] = []
    const handler = createLambdaSqsHandler(async () => {
      seen.push(activeSignal())
      return MessageResult.success()
    })
    await handler(sqsEvent('commands', [{ messageId: 'm-1', body: {} }]), context(10_000))
    expect(seen[0]).toBeInstanceOf(AbortSignal)
    expect(seen[0]?.aborted).toBe(false)
  })

  it('SQS: retries the messages that have not started after the deadline', async () => {
    const handler = createLambdaSqsHandler(
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 80))
        return MessageResult.success()
      },
      { deadlineMarginMs: 950 },
    )
    const event = sqsEvent('commands', [
      { messageId: 'm-1', body: {} },
      { messageId: 'm-2', body: {} },
    ])
    const response = await handler(event, context(1000))
    expect(response.batchItemFailures).toEqual([{ itemIdentifier: 'm-2' }])
  })

  it('schedule: in the scope of the run', async () => {
    let seen: AbortSignal | undefined
    await createLambdaScheduleHandler(async () => {
      seen = activeSignal()
    })(scheduledRuleEvent('nightly'), context(10_000))
    expect(seen).toBeInstanceOf(AbortSignal)
  })
})
