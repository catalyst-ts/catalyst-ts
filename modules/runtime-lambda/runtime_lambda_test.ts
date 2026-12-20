import { Writable } from 'node:stream'
import type { RawHttpHandler } from '@catalyst-ts/http-api'
import { addActiveAttributes } from '@catalyst-ts/logger-api'
import { type BasicMessage, MessageResult } from '@catalyst-ts/messages-api'
import type { ScheduledEvent } from '@catalyst-ts/runtime'
import type {
  ALBResult,
  APIGatewayProxyEventV2,
  APIGatewayProxyResult,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda'
import { describe, expect, it } from 'vitest'
import {
  type AwsLambdaStreaming,
  createLambdaHttpHandler,
  createLambdaStreamingHttpHandler,
  type LambdaInvocation,
} from './http.ts'
import {
  createLambdaEventBridgeHandler,
  createLambdaHandler,
  createLambdaScheduleHandler,
  createLambdaSnsHandler,
  createLambdaSqsHandler,
} from './messages.ts'
import {
  albEvent,
  apiGatewayV1Event,
  apiGatewayV2Event,
  eventBridgeEvent,
  scheduledRuleEvent,
  snsEvent,
  sqsEvent,
} from './testing.ts'

const context = { awsRequestId: 'aws-1', functionName: 'orders' } as Context

const echo: RawHttpHandler<LambdaInvocation> = async (request, invocation) => ({
  statusCode: 200,
  headers: { 'Content-Type': ['application/json'], 'Set-Cookie': ['a=1', 'b=2'] },
  rawBody: JSON.stringify({
    method: request.method,
    url: request.url,
    requestId: request.requestId,
    function: invocation.context.functionName,
  }),
})

describe('createLambdaHttpHandler', () => {
  const handler = createLambdaHttpHandler(echo)

  it('answers each HTTP source in its own form', async () => {
    const v1 = (await handler(apiGatewayV1Event({ path: '/orders?x=1' }), context)) as APIGatewayProxyResult
    expect(v1.multiValueHeaders?.['Set-Cookie']).toEqual(['a=1', 'b=2'])
    expect(JSON.parse(v1.body)).toMatchObject({
      method: 'GET',
      url: 'https://api.example.com/orders?x=1',
      function: 'orders',
    })

    const event = apiGatewayV2Event({ method: 'POST', path: '/orders' })
    const v2 = (await handler(event, context)) as APIGatewayProxyStructuredResultV2
    expect(v2.cookies).toEqual(['a=1', 'b=2'])
    expect(JSON.parse(v2.body as string).requestId).toBe(event.requestContext.requestId)

    const alb = (await handler(albEvent({ multiValueHeaders: true }), context)) as ALBResult
    expect(alb.statusDescription).toBe('200 OK')
    expect(alb.multiValueHeaders?.['Set-Cookie']).toEqual(['a=1', 'b=2'])
  })

  it('answers 500 when the handler fails, and 400 for an event it cannot map', async () => {
    const failing = createLambdaHttpHandler(async () => {
      throw new Error('boom')
    })
    const result = (await failing(apiGatewayV2Event(), context)) as APIGatewayProxyStructuredResultV2
    expect(result.statusCode).toBe(500)
    expect(JSON.parse(result.body as string)).toEqual({ title: 'Internal Server Error', status: 500 })

    const badHost = apiGatewayV2Event({ headers: { host: 'a b' } })
    expect(((await handler(badHost, context)) as APIGatewayProxyStructuredResultV2).statusCode).toBe(400)
  })

  it('answers 500 when a stream body is larger than the limit', async () => {
    const large = createLambdaHttpHandler(
      async () => ({ statusCode: 200, headers: {}, rawBody: new Blob(['x'.repeat(20)]).stream() }),
      { maxBodyBytes: 10 },
    )
    expect(((await large(apiGatewayV1Event(), context)) as APIGatewayProxyResult).statusCode).toBe(500)
  })
})

describe('createLambdaStreamingHttpHandler', () => {
  it('sends the status and the headers first, then the stream body', async () => {
    const written: string[] = []
    let metadata: unknown
    let streamed: ((event: APIGatewayProxyEventV2, stream: Writable, context: Context) => Promise<void>) | undefined
    const awslambda: AwsLambdaStreaming = {
      streamifyResponse: (handler) => {
        streamed = handler
        return handler
      },
      HttpResponseStream: {
        from: (stream, meta) => {
          metadata = meta
          return stream
        },
      },
    }
    createLambdaStreamingHttpHandler(
      async () => ({
        statusCode: 200,
        headers: { 'Content-Type': ['text/event-stream'], 'Set-Cookie': ['s=1'] },
        rawBody: new Blob(['data: 1\n\n', 'data: 2\n\n']).stream(),
      }),
      { awslambda },
    )
    const sink = new Writable({
      write(chunk: Buffer, _encoding, done) {
        written.push(chunk.toString())
        done()
      },
    })
    await streamed?.(apiGatewayV2Event(), sink, context)
    expect(metadata).toEqual({ statusCode: 200, headers: { 'Content-Type': 'text/event-stream' }, cookies: ['s=1'] })
    expect(written.join('')).toBe('data: 1\n\ndata: 2\n\n')
  })

  it('needs the awslambda global outside a test', () => {
    expect(() => createLambdaStreamingHttpHandler(echo)).toThrow('Response streaming needs the awslambda global')
  })
})

type Command = BasicMessage<{ n: number }>

const receiver = async (message: Command) => {
  if (message.body.n === 2) return MessageResult.fault({ code: 'Unavailable', message: 'later' })
  if (message.body.n === 3) return MessageResult.error({ code: 'Invalid', message: 'never' })
  return MessageResult.success()
}

describe('createLambdaSqsHandler', () => {
  it('returns only the failed messages, and the invalid records', async () => {
    const handler = createLambdaSqsHandler<{ n: number }>(receiver)
    const event = sqsEvent('commands', [
      { messageId: 'ok', body: { n: 1 } },
      { messageId: 'fault', body: { n: 2 } },
      { messageId: 'error', body: { n: 3 } },
      { messageId: 'bad', body: 'not json' },
    ])
    const response = await handler(event, context)
    expect(response.batchItemFailures.map((f) => f.itemIdentifier)).toEqual(['fault', 'error', 'bad'])
  })

  it('removes a dead letter that onDeadLetter took, but still retries an invalid record', async () => {
    const taken: string[] = []
    const handler = createLambdaSqsHandler<{ n: number }>(receiver, {
      onDeadLetter: async ({ message }) => {
        taken.push(message.messageId)
      },
    })
    const event = sqsEvent('commands', [
      { messageId: 'fault', body: { n: 2 } },
      { messageId: 'error', body: { n: 3 } },
      { messageId: 'bad', body: 'not json' },
    ])
    const response = await handler(event, context)
    expect(taken).toEqual(['error'])
    expect(response.batchItemFailures.map((f) => f.itemIdentifier)).toEqual(['fault', 'bad'])
  })

  it('processes a FIFO queue in order, and stops at the first failure', async () => {
    const seen: number[] = []
    const handler = createLambdaSqsHandler<{ n: number }>(async (message) => {
      seen.push(message.body.n)
      return await receiver(message)
    })
    const event = sqsEvent('commands.fifo', [
      { messageId: 'a', body: { n: 1 } },
      { messageId: 'b', body: { n: 2 } },
      { messageId: 'c', body: { n: 1 } },
    ])
    const response = await handler(event, context)
    expect(seen).toEqual([1, 2])
    expect(response.batchItemFailures.map((f) => f.itemIdentifier)).toEqual(['b', 'c'])
  })
})

describe('createLambdaSnsHandler and createLambdaEventBridgeHandler', () => {
  it('throw when a message fails, so Lambda retries', async () => {
    const sns = createLambdaSnsHandler<{ n: number }>(receiver)
    await expect(sns(snsEvent('events', [{ body: { n: 1 } }]), context)).resolves.toBeUndefined()
    await expect(sns(snsEvent('events', [{ body: { n: 2 } }]), context)).rejects.toThrow(
      "from 'events' were not processed",
    )
    await expect(sns(snsEvent('events', [{ body: { n: 3 } }]), context)).rejects.toThrow()
    const deleting = createLambdaSnsHandler<{ n: number }>(receiver, { deadLetters: 'delete' })
    await expect(deleting(snsEvent('events', [{ body: { n: 3 } }]), context)).resolves.toBeUndefined()
  })

  it('maps an EventBridge event to an event message', async () => {
    const seen: unknown[] = []
    const handler = createLambdaEventBridgeHandler<{ orderId: string }>(
      async (message) => {
        seen.push([message.channel, message.body])
        return MessageResult.success()
      },
      { channel: 'order-events' },
    )
    await handler(eventBridgeEvent('orders', 'OrderPlaced', { orderId: 'o-1' }), context)
    expect(seen).toEqual([
      ['order-events', { source: 'orders', eventType: 'OrderPlaced', details: { orderId: 'o-1' } }],
    ])
  })
})

describe('createLambdaScheduleHandler and createLambdaHandler', () => {
  it('runs a scheduled task with the event and the invocation', async () => {
    const runs: [ScheduledEvent, LambdaInvocation][] = []
    const ids: unknown[] = []
    const handler = createLambdaScheduleHandler(async (event, invocation) => {
      runs.push([event, invocation])
      ids.push(addActiveAttributes()?.attributes?.['catalyst.event.id'])
    })
    const time = new Date('2026-12-19T10:00:00Z')
    await handler(scheduledRuleEvent('nightly', time), context)
    await handler({ scheduledTime: time.toISOString(), name: 'cleanup' }, context)
    expect(runs.map(([event]) => event)).toEqual([
      { scheduledTime: time, name: 'nightly' },
      { scheduledTime: time, name: 'cleanup' },
    ])
    expect(runs[0][1].context).toBe(context)
    // Each run has the request id of the invocation as its event id
    expect(ids).toEqual(['aws-1', 'aws-1'])
  })

  it('sends each event to the handler of its kind', async () => {
    const calls: string[] = []
    const handler = createLambdaHandler({
      http: createLambdaHttpHandler(async () => {
        calls.push('http')
        return { statusCode: 204, headers: {} }
      }),
      sqs: createLambdaSqsHandler(async () => {
        calls.push('sqs')
        return MessageResult.success()
      }),
      schedule: createLambdaScheduleHandler(async () => {
        calls.push('schedule')
      }),
    })
    await handler(apiGatewayV2Event(), context)
    await handler(albEvent(), context)
    await handler(sqsEvent('q', [{ body: 1 }]), context)
    await handler(scheduledRuleEvent('r'), context)
    await handler({ scheduledTime: new Date().toISOString() }, context)
    expect(calls).toEqual(['http', 'http', 'sqs', 'schedule', 'schedule'])
    await expect(handler(snsEvent('t', [{ body: 1 }]), context)).rejects.toThrow('The function has no sns handler')
  })
})
