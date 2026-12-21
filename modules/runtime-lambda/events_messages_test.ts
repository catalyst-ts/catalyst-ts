import { type BasicMessage, MessageResult, traceContextOf } from '@catalyst-ts/messages-api'
import { processBatch } from '@catalyst-ts/messages-controller'
import { describe, expect, it } from 'vitest'
import { awsEventSource } from './event_source.ts'
import { fromAlbEvent, fromApiGatewayV1Event, fromApiGatewayV2Event } from './events_http.ts'
import {
  fromEventBridgeEvent,
  fromSnsEvent,
  fromSqsEvent,
  fromSqsRecord,
  toScheduledEvent,
  toSqsBatchResponse,
} from './events_messages.ts'
import {
  albEvent,
  apiGatewayV1Event,
  apiGatewayV2Event,
  eventBridgeEvent,
  scheduledRuleEvent,
  snsEvent,
  sqsEvent,
} from './testing.ts'

const TRACEPARENT = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'

describe('SQS', () => {
  it('maps records to messages, with attributes and the trace context', () => {
    const event = sqsEvent('order-commands', [
      {
        messageId: 'm-1',
        body: { command: 'PlaceOrder' },
        attributes: { correlationId: 'flow-1', traceparent: TRACEPARENT },
      },
    ])
    event.Records[0].attributes.AWSTraceHeader = 'Root=1-5759e988-bd862e3fe1be46a994272793'
    const { messages, invalid } = fromSqsEvent(event)
    expect(invalid).toEqual([])
    const [message] = messages
    expect(message).toMatchObject({
      messageId: 'm-1',
      channel: 'order-commands',
      body: { command: 'PlaceOrder' },
      attributes: { correlationId: 'flow-1' },
      propagation: { traceparent: TRACEPARENT, 'X-Amzn-Trace-Id': 'Root=1-5759e988-bd862e3fe1be46a994272793' },
      principal: {
        subject: { id: 'arn:aws:sqs:us-east-1:123456789012:order-commands', type: 'System' },
        authentication: { method: 'IAM' },
      },
    })
    expect(traceContextOf(message)?.traceId).toBe('4bf92f3577b34da6a3ce929d0e0e4736')
    expect(Number.isNaN(Date.parse(message.sentAt))).toBe(false)
  })

  it('keeps the records that cannot be mapped apart, and takes a body parser and a principal', () => {
    const event = sqsEvent('q', [
      { messageId: 'ok', body: '{"a":1}' },
      { messageId: 'bad', body: 'not json' },
    ])
    const strict = fromSqsEvent(event)
    expect(strict.messages.map((m) => m.messageId)).toEqual(['ok'])
    expect(strict.invalid.map((r) => r.messageId)).toEqual(['bad'])
    expect(strict.invalid[0].error).toBeInstanceOf(SyntaxError)

    const text = fromSqsEvent(event, { parseBody: (body) => body, principal: ({ arn }) => `from ${arn}` })
    expect(text.messages.map((m) => [m.body, m.principal])).toEqual([
      ['{"a":1}', 'from arn:aws:sqs:us-east-1:123456789012:q'],
      ['not json', 'from arn:aws:sqs:us-east-1:123456789012:q'],
    ])
  })

  it('unwraps an SNS notification that came through an SQS subscription', () => {
    const notification = snsEvent('order-events', [
      { messageId: 'sns-1', body: { orderId: 'o-1' }, attributes: { kind: 'x' } },
    ])
    const envelope = { ...notification.Records[0].Sns }
    const message = fromSqsRecord(sqsEvent('order-events-queue', [{ messageId: 'sqs-1', body: envelope }]).Records[0])
    expect(message).toMatchObject({
      messageId: 'sqs-1',
      channel: 'order-events',
      body: { orderId: 'o-1' },
      attributes: { kind: 'x' },
    })
  })

  it('maps the batch result to batchItemFailures, with dead letters and invalid records as failures by default', async () => {
    const event = sqsEvent('q', [
      { messageId: 'ok', body: { n: 1 } },
      { messageId: 'fault', body: { n: 2 } },
      { messageId: 'error', body: { n: 3 } },
      { messageId: 'bad', body: 'not json' },
    ])
    const { messages, invalid } = fromSqsEvent<{ n: number }>(event)
    const result = await processBatch(messages, async (message: BasicMessage<{ n: number }>) => {
      if (message.body.n === 2) return MessageResult.fault({ code: 'Unavailable', message: 'try later' })
      if (message.body.n === 3) return MessageResult.error({ code: 'Invalid', message: 'never works' })
      return MessageResult.success()
    })
    const ids = (response: ReturnType<typeof toSqsBatchResponse>) =>
      response.batchItemFailures.map((f) => f.itemIdentifier)
    expect(ids(toSqsBatchResponse(result, { invalid }))).toEqual(['fault', 'error', 'bad'])
    expect(ids(toSqsBatchResponse(result, { invalid, deadLetters: 'delete' }))).toEqual(['fault'])
  })
})

describe('SNS and EventBridge', () => {
  it('maps SNS records to messages on the topic channel', () => {
    const { messages } = fromSnsEvent(snsEvent('order-events', [{ messageId: 'n-1', body: { orderId: 'o-1' } }]))
    expect(messages[0]).toMatchObject({ messageId: 'n-1', channel: 'order-events', body: { orderId: 'o-1' } })
  })

  it('maps an EventBridge event to an event message body', () => {
    const event = eventBridgeEvent('orders', 'OrderPlaced', { orderId: 'o-1' })
    expect(fromEventBridgeEvent(event, { channel: 'order-events' })).toMatchObject({
      messageId: event.id,
      channel: 'order-events',
      body: { source: 'orders', eventType: 'OrderPlaced', details: { orderId: 'o-1' } },
      principal: { subject: { id: 'orders', type: 'System' } },
    })
  })
})

describe('schedules', () => {
  it('maps a scheduled rule event and a Scheduler input', () => {
    const time = new Date('2026-12-19T10:00:00Z')
    expect(toScheduledEvent(scheduledRuleEvent('nightly', time))).toEqual({ scheduledTime: time, name: 'nightly' })
    expect(
      toScheduledEvent({
        scheduledTime: '2026-12-19T10:00:00Z',
        name: 'arn:aws:scheduler:us-east-1:123456789012:schedule/default/cleanup',
      }),
    ).toEqual({ scheduledTime: time, name: 'cleanup' })
    expect(() => toScheduledEvent({ scheduledTime: 'soon' })).toThrow(TypeError)
  })
})

describe('the test builders', () => {
  it('give events that the mappers and the source detection accept', () => {
    const body = new Uint8Array([1, 2])
    const v1 = apiGatewayV1Event({
      method: 'POST',
      path: '/a%20b?x=1&x=2',
      headers: { 'Content-Type': 'text/plain' },
      body,
    })
    expect(fromApiGatewayV1Event(v1)).toMatchObject({
      method: 'POST',
      url: 'https://api.example.com/a%20b?x=1&x=2',
      body,
    })
    const v2 = apiGatewayV2Event({ path: '/a?x=1', headers: { Cookie: 'a=1; b=2' } })
    expect(fromApiGatewayV2Event(v2)).toMatchObject({ url: 'https://abc123.lambda-url.us-east-1.on.aws/a?x=1' })
    expect(v2.cookies).toEqual(['a=1', 'b=2'])
    expect(fromAlbEvent(albEvent({ path: '/a?x=1', multiValueHeaders: true })).url).toBe(
      'https://orders.example.com/a?x=1',
    )
    expect(
      [v1, v2, albEvent(), sqsEvent('q', []), snsEvent('t', [{ body: 1 }]), scheduledRuleEvent('r')].map(
        awsEventSource,
      ),
    ).toEqual([
      'apigateway-v1',
      'apigateway-v2',
      'alb',
      undefined, // an SQS event without records has no source
      'sns',
      'schedule',
    ])
    expect(awsEventSource(sqsEvent('q', [{ body: 1 }]))).toBe('sqs')
    expect(awsEventSource(eventBridgeEvent('orders', 'OrderPlaced', {}))).toBe('eventbridge')
  })
})
