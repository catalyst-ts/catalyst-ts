import type { SNSEvent, SQSEvent } from 'aws-lambda'
import { isAlbEvent, isApiGatewayV1Event, isApiGatewayV2Event } from './events_http.ts'
import { isScheduledRuleEvent } from './events_messages.ts'

/**
 * The kinds of Lambda events that this package maps.
 */
export type AwsEventSource = 'apigateway-v1' | 'apigateway-v2' | 'alb' | 'sqs' | 'sns' | 'schedule' | 'eventbridge'

/**
 * Returns true for an SQS event.
 */
export function isSqsEvent(event: unknown): event is SQSEvent {
  const records = (event as Partial<SQSEvent> | null)?.Records
  return Array.isArray(records) && records.length > 0 && records[0]?.eventSource === 'aws:sqs'
}

/**
 * Returns true for an SNS event.
 */
export function isSnsEvent(event: unknown): event is SNSEvent {
  const records = (event as Partial<SNSEvent> | null)?.Records
  return Array.isArray(records) && records.length > 0 && records[0]?.EventSource === 'aws:sns'
}

/**
 * Returns true for an EventBridge event (a scheduled rule event too).
 */
export function isEventBridgeEvent(event: unknown): boolean {
  const e = event as Record<string, unknown> | null
  return typeof e?.['detail-type'] === 'string' && typeof e.source === 'string' && 'detail' in e
}

/**
 * Finds the kind of a Lambda event from its shape, or undefined for another event (for example a direct invocation
 * with an EventBridge Scheduler input).
 */
export function awsEventSource(event: unknown): AwsEventSource | undefined {
  if (isApiGatewayV2Event(event)) return 'apigateway-v2'
  if (isAlbEvent(event)) return 'alb'
  if (isApiGatewayV1Event(event)) return 'apigateway-v1'
  if (isSqsEvent(event)) return 'sqs'
  if (isSnsEvent(event)) return 'sns'
  if (isScheduledRuleEvent(event)) return 'schedule'
  if (isEventBridgeEvent(event)) return 'eventbridge'
  return undefined
}
