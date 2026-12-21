import { type BasicMessage, type MessageAttributes, MessageDisposition } from '@catalyst-ts/messages-api'
import type { BatchResult } from '@catalyst-ts/messages-controller'
import type { SecurityPrincipal } from '@catalyst-ts/principal-api'
import type { ScheduledEvent } from '@catalyst-ts/runtime'
import type { EventBridgeEvent, SNSEvent, SNSEventRecord, SQSBatchResponse, SQSEvent, SQSRecord } from 'aws-lambda'

/** The message attributes that carry the trace context and baggage, see `BasicMessage.propagation`. */
const PROPAGATION_ATTRIBUTES = new Set(['traceparent', 'tracestate', 'baggage'])

/**
 * Options of the functions that map AWS records to messages.
 */
export interface FromRecordOptions<Body = unknown, Principal = SecurityPrincipal> {
  /**
   * Parses the message body. The default is `JSON.parse`. A record whose body cannot be parsed becomes an
   * invalid record, see {@link MappedRecords}.
   */
  readonly parseBody?: (body: string) => Body

  /**
   * The principal of a message. The default is the sending AWS resource as a system identity, authenticated by IAM:
   * only callers with permission to send to the queue or topic can send a message. Message attributes are not
   * checked, so the default does not read a principal from them.
   */
  readonly principal?: (source: { readonly arn: string; readonly attributes: MessageAttributes }) => Principal
}

/**
 * The messages of a batch, and the records that could not be mapped (for example a body that is not JSON).
 */
export interface MappedRecords<Message> {
  readonly messages: Message[]
  readonly invalid: { readonly messageId: string; readonly error: unknown }[]
}

/** The last part of an ARN, for example the queue or topic name. */
export function resourceName(arn: string): string {
  return arn.slice(arn.lastIndexOf(':') + 1)
}

function systemPrincipal(arn: string): SecurityPrincipal {
  return { subject: { id: arn, type: 'System' }, authentication: { id: arn, login: arn, method: 'IAM' } }
}

function split(values: Record<string, string>): {
  attributes: Record<string, string>
  propagation: Record<string, string> | undefined
} {
  const attributes: Record<string, string> = {}
  let propagation: Record<string, string> | undefined
  for (const [name, value] of Object.entries(values)) {
    if (PROPAGATION_ATTRIBUTES.has(name)) {
      propagation = { ...propagation, [name]: value }
    } else {
      attributes[name] = value
    }
  }
  return { attributes, propagation }
}

function message<Body, Principal>(
  fields: {
    messageId: string
    arn: string
    sentAt: string
    body: string
    values: Record<string, string>
    awsTraceHeader?: string
  },
  options: FromRecordOptions<Body, Principal>,
): BasicMessage<Body, Principal> {
  const { attributes, propagation } = split(fields.values)
  const carrier =
    fields.awsTraceHeader === undefined ? propagation : { ...propagation, 'X-Amzn-Trace-Id': fields.awsTraceHeader }
  const parse = options.parseBody ?? ((text: string) => JSON.parse(text) as Body)
  return {
    messageId: fields.messageId,
    channel: resourceName(fields.arn),
    principal:
      options.principal?.({ arn: fields.arn, attributes }) ?? (systemPrincipal(fields.arn) as unknown as Principal),
    sentAt: fields.sentAt,
    ...(Object.keys(attributes).length === 0 ? {} : { attributes }),
    ...(carrier === undefined ? {} : { propagation: carrier }),
    body: parse(fields.body),
  }
}

function sqsValues(record: SQSRecord): Record<string, string> {
  const values: Record<string, string> = {}
  for (const [name, attribute] of Object.entries(record.messageAttributes ?? {})) {
    if (attribute.stringValue !== undefined && !attribute.dataType.startsWith('Binary')) {
      values[name] = attribute.stringValue
    }
  }
  if (record.attributes.MessageGroupId !== undefined) {
    values.messageGroupId = record.attributes.MessageGroupId
  }
  return values
}

interface SnsEnvelope {
  readonly Type: string
  readonly MessageId: string
  readonly TopicArn: string
  readonly Message: string
  readonly Timestamp: string
  readonly MessageAttributes?: Record<string, { Type: string; Value: string }>
}

function snsEnvelope(body: string): SnsEnvelope | undefined {
  if (!body.startsWith('{') || !body.includes('"TopicArn"')) {
    return undefined
  }
  try {
    const value = JSON.parse(body) as Partial<SnsEnvelope>
    return value.Type === 'Notification' && typeof value.TopicArn === 'string' && typeof value.Message === 'string'
      ? (value as SnsEnvelope)
      : undefined
  } catch {
    return undefined
  }
}

function snsValues(attributes: Record<string, { Type: string; Value: string }> | undefined): Record<string, string> {
  const values: Record<string, string> = {}
  for (const [name, attribute] of Object.entries(attributes ?? {})) {
    if (attribute.Type !== 'Binary') {
      values[name] = attribute.Value
    }
  }
  return values
}

/**
 * Maps one SQS record to a message. The message id is the SQS message id, and the channel is the queue name.
 * String message attributes become attributes, except `traceparent`, `tracestate` and `baggage`, which go to
 * `propagation`, with the `AWSTraceHeader` as `X-Amzn-Trace-Id`. A FIFO message group id is the `messageGroupId`
 * attribute.
 *
 * An SNS notification that came through an SQS subscription without raw message delivery is unwrapped: the message is
 * the SNS message, on a channel with the topic name.
 */
export function fromSqsRecord<Body = unknown, Principal = SecurityPrincipal>(
  record: SQSRecord,
  options: FromRecordOptions<Body, Principal> = {},
): BasicMessage<Body, Principal> {
  const sentAt = new Date(Number(record.attributes.SentTimestamp)).toISOString()
  const awsTraceHeader = record.attributes.AWSTraceHeader
  const envelope = snsEnvelope(record.body)
  if (envelope !== undefined) {
    return message(
      {
        messageId: record.messageId,
        arn: envelope.TopicArn,
        sentAt: envelope.Timestamp,
        body: envelope.Message,
        values: snsValues(envelope.MessageAttributes),
        awsTraceHeader,
      },
      options,
    )
  }
  return message(
    {
      messageId: record.messageId,
      arn: record.eventSourceARN,
      sentAt,
      body: record.body,
      values: sqsValues(record),
      awsTraceHeader,
    },
    options,
  )
}

function mapAll<Record, Message>(
  records: readonly Record[],
  id: (record: Record) => string,
  map: (record: Record) => Message,
): MappedRecords<Message> {
  const result: MappedRecords<Message> = { messages: [], invalid: [] }
  for (const record of records) {
    try {
      result.messages.push(map(record))
    } catch (error) {
      result.invalid.push({ messageId: id(record), error })
    }
  }
  return result
}

/**
 * Maps the records of an SQS event to messages, see {@link fromSqsRecord}. A record that cannot be mapped is in
 * `invalid`, so the other records of the batch are still processed.
 */
export function fromSqsEvent<Body = unknown, Principal = SecurityPrincipal>(
  event: SQSEvent,
  options: FromRecordOptions<Body, Principal> = {},
): MappedRecords<BasicMessage<Body, Principal>> {
  return mapAll(
    event.Records,
    (record) => record.messageId,
    (record) => fromSqsRecord(record, options),
  )
}

/**
 * What to do with a message that must go to the dead letters, when no `onDeadLetter` of `processBatch` took it.
 *
 * - `retry` (the default): report it as a failure. SQS delivers it again, and the redrive policy of the queue moves
 *   it to the dead-letter queue after `maxReceiveCount` deliveries. No message is lost.
 * - `delete`: report it as processed, so SQS deletes it. Use this only when `onDeadLetter` keeps the messages.
 */
export type DeadLetterHandling = 'retry' | 'delete'

/**
 * Maps the result of `processBatch()` to the partial batch response of an SQS event source mapping. The mapping must
 * have `ReportBatchItemFailures` on; without it, Lambda ignores the response.
 *
 * @param invalid - the records that could not be mapped: they are failures, like dead letters
 */
export function toSqsBatchResponse(
  result: BatchResult<BasicMessage<unknown, unknown>>,
  options: {
    readonly invalid?: readonly { readonly messageId: string }[]
    readonly deadLetters?: DeadLetterHandling
  } = {},
): SQSBatchResponse {
  const failed = new Set(result.retryMessageIds)
  for (const item of result.items) {
    if (item.disposition === MessageDisposition.DeadLetter && options.deadLetters !== 'delete') {
      failed.add(item.message.messageId)
    }
  }
  for (const record of options.invalid ?? []) {
    if (options.deadLetters !== 'delete') {
      failed.add(record.messageId)
    }
  }
  return { batchItemFailures: [...failed].map((itemIdentifier) => ({ itemIdentifier })) }
}

/**
 * Maps one SNS record to a message. The message id is the SNS message id, and the channel is the topic name.
 */
export function fromSnsRecord<Body = unknown, Principal = SecurityPrincipal>(
  record: SNSEventRecord,
  options: FromRecordOptions<Body, Principal> = {},
): BasicMessage<Body, Principal> {
  const sns = record.Sns
  return message(
    {
      messageId: sns.MessageId,
      arn: sns.TopicArn,
      sentAt: sns.Timestamp,
      body: sns.Message,
      values: snsValues(sns.MessageAttributes),
    },
    options,
  )
}

/**
 * Maps the records of an SNS event to messages, see {@link fromSnsRecord}.
 */
export function fromSnsEvent<Body = unknown, Principal = SecurityPrincipal>(
  event: SNSEvent,
  options: FromRecordOptions<Body, Principal> = {},
): MappedRecords<BasicMessage<Body, Principal>> {
  return mapAll(
    event.Records,
    (record) => record.Sns.MessageId,
    (record) => fromSnsRecord(record, options),
  )
}

/**
 * The body of a message from EventBridge, in the form of an event message of `messages-api`.
 */
export interface EventBridgeMessageBody<Detail = unknown> {
  readonly source: string
  readonly eventType: string
  readonly details: Detail
}

/**
 * Maps an EventBridge event to a message: the body has the `source`, the detail type as `eventType`, and the detail
 * as `details`. The channel is the given name, because the event does not name its bus.
 */
export function fromEventBridgeEvent<Detail = unknown, Principal = SecurityPrincipal>(
  event: EventBridgeEvent<string, Detail>,
  options: { readonly channel?: string; readonly principal?: (source: string) => Principal } = {},
): BasicMessage<EventBridgeMessageBody<Detail>, Principal> {
  return {
    messageId: event.id,
    channel: options.channel ?? 'eventbridge',
    // The default principal is the event source (for example `aws.s3` or `orders`) as a system identity
    principal: options.principal?.(event.source) ?? (systemPrincipal(event.source) as unknown as Principal),
    sentAt: new Date(event.time).toISOString(),
    body: { source: event.source, eventType: event['detail-type'], details: event.detail },
  }
}

/**
 * Returns true for an event of an EventBridge scheduled rule.
 */
export function isScheduledRuleEvent(event: unknown): event is EventBridgeEvent<'Scheduled Event', unknown> {
  const e = event as Partial<EventBridgeEvent<string, unknown>> | null
  return e?.source === 'aws.events' && e['detail-type'] === 'Scheduled Event'
}

/**
 * The input to configure on an EventBridge Scheduler schedule that invokes a Lambda function, so the function gets
 * the scheduled time:
 *
 * ```json
 * { "scheduledTime": "<aws.scheduler.scheduled-time>", "name": "<aws.scheduler.schedule-arn>" }
 * ```
 */
export interface SchedulerInput {
  readonly scheduledTime: string
  readonly name?: string
}

/**
 * Maps the event of an EventBridge scheduled rule, or a {@link SchedulerInput} of EventBridge Scheduler, to a
 * scheduled event. The name is the rule or schedule name.
 *
 * @throws {TypeError} for another event
 */
export function toScheduledEvent(event: EventBridgeEvent<'Scheduled Event', unknown> | SchedulerInput): ScheduledEvent {
  if (isScheduledRuleEvent(event)) {
    const rule = event.resources[0]
    // arn:aws:events:region:account:rule/[bus/]name
    return {
      scheduledTime: new Date(event.time),
      ...(rule === undefined ? {} : { name: resourceName(rule.replace(/\//g, ':')) }),
    }
  }
  const input = event as Partial<SchedulerInput>
  const time = typeof input.scheduledTime === 'string' ? new Date(input.scheduledTime) : undefined
  if (time === undefined || Number.isNaN(time.getTime())) {
    throw new TypeError('The event is not a scheduled event: it has no valid scheduledTime')
  }
  const name = typeof input.name === 'string' ? resourceName(input.name.replace(/\//g, ':')) : undefined
  return { scheduledTime: time, ...(name === undefined ? {} : { name }) }
}
