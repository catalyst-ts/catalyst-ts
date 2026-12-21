import { getLibraryLogger } from '@catalyst-ts/logger-api'
import { type BasicMessage, MessageDisposition, type MessageReceiver, type ReceiverFn } from '@catalyst-ts/messages-api'
import { type BatchResult, type ProcessBatchOptions, processBatch } from '@catalyst-ts/messages-controller'
import type { SecurityPrincipal } from '@catalyst-ts/principal-api'
import { runScheduledHandler, type ScheduledHandler } from '@catalyst-ts/runtime'
import type { Context, EventBridgeEvent, SNSEvent, SQSBatchResponse, SQSEvent } from 'aws-lambda'
import { type DeadlineOptions, deadlineSignal } from './deadline.ts'
import { awsEventSource } from './event_source.ts'
import {
  type DeadLetterHandling,
  type EventBridgeMessageBody,
  type FromRecordOptions,
  fromEventBridgeEvent,
  fromSnsEvent,
  fromSqsEvent,
  resourceName,
  type SchedulerInput,
  toScheduledEvent,
  toSqsBatchResponse,
} from './events_messages.ts'
import type { LambdaInvocation } from './http.ts'

const logger = getLibraryLogger('@catalyst-ts/runtime-lambda')

/**
 * Options of the message handlers.
 */
export interface LambdaMessageOptions<Body = unknown, Principal = SecurityPrincipal>
  extends FromRecordOptions<Body, Principal>,
    Omit<ProcessBatchOptions<BasicMessage<Body, Principal>>, 'ordered' | 'signal'>,
    DeadlineOptions {
  /**
   * Process the messages one at a time, in order, and stop at the first failure. The default is true for a FIFO queue
   * (a name that ends with `.fifo`), and false otherwise.
   */
  readonly ordered?: boolean

  /**
   * What to do with a message that must go to the dead letters, when there is no `onDeadLetter` (a message that
   * `onDeadLetter` took is removed), and with a record that cannot be mapped. See {@link DeadLetterHandling}. The
   * default is `retry`.
   */
  readonly deadLetters?: DeadLetterHandling
}

type Receiver<Message extends BasicMessage<unknown, unknown>> = MessageReceiver<Message> | ReceiverFn<Message>

function logResult(source: string, result: BatchResult<BasicMessage<unknown, unknown>>, invalid: readonly object[]) {
  const failed = result.items.filter((item) => item.disposition !== MessageDisposition.Acknowledge)
  if (failed.length > 0 || invalid.length > 0) {
    logger.warn('Some messages were not processed', {
      source,
      failed: failed.map((item) => ({ messageId: item.message.messageId, status: item.result.status })),
      invalid: invalid.length,
    })
  }
}

/**
 * Makes a Lambda handler for an SQS event source mapping. It maps the records to messages, runs them through the
 * receiver with `processBatch()`, and returns the partial batch response: only the failed messages are delivered
 * again. Turn on `ReportBatchItemFailures` on the event source mapping.
 */
export function createLambdaSqsHandler<Body = unknown, Principal = SecurityPrincipal>(
  receiver: Receiver<BasicMessage<Body, Principal>>,
  options: LambdaMessageOptions<Body, Principal> = {},
): (event: SQSEvent, context: Context) => Promise<SQSBatchResponse> {
  return async (event, context) => {
    const { messages, invalid } = fromSqsEvent<Body, Principal>(event, options)
    const queue = resourceName(event.Records[0]?.eventSourceARN ?? '')
    const result = await processBatch(messages, receiver, {
      ...options,
      ordered: options.ordered ?? queue.endsWith('.fifo'),
      signal: deadlineSignal(context, options.deadlineMarginMs),
    })
    logResult(queue, result, invalid)
    // A dead letter that onDeadLetter took is done; the other dead letters and the invalid records follow deadLetters
    const response = toSqsBatchResponse(result, {
      deadLetters: options.onDeadLetter === undefined ? options.deadLetters : 'delete',
    })
    const retryInvalid = options.deadLetters === 'delete' ? [] : invalid
    return {
      batchItemFailures: [
        ...response.batchItemFailures,
        ...retryInvalid.map((record) => ({ itemIdentifier: record.messageId })),
      ],
    }
  }
}

/**
 * Throws when a message must be delivered again: for an SNS or EventBridge invocation, the error makes Lambda retry
 * the event, then send it to the on-failure destination or the dead-letter queue of the function.
 */
function throwOnFailure(
  source: string,
  result: BatchResult<BasicMessage<unknown, unknown>>,
  invalid: readonly object[],
  deadLetters: DeadLetterHandling | undefined,
  deadLettersTaken: boolean,
): void {
  logResult(source, result, invalid)
  const retry = result.items.some((item) => item.disposition === MessageDisposition.Retry)
  const dead =
    deadLetters !== 'delete' &&
    (invalid.length > 0 ||
      (!deadLettersTaken && result.items.some((item) => item.disposition === MessageDisposition.DeadLetter)))
  if (retry || dead) {
    throw new Error(`Some messages from '${source}' were not processed`)
  }
}

/**
 * Makes a Lambda handler for an SNS subscription. A failed message throws, so Lambda retries the invocation.
 */
export function createLambdaSnsHandler<Body = unknown, Principal = SecurityPrincipal>(
  receiver: Receiver<BasicMessage<Body, Principal>>,
  options: LambdaMessageOptions<Body, Principal> = {},
): (event: SNSEvent, context: Context) => Promise<void> {
  return async (event, context) => {
    const { messages, invalid } = fromSnsEvent<Body, Principal>(event, options)
    const result = await processBatch(messages, receiver, {
      ...options,
      ordered: options.ordered ?? false,
      signal: deadlineSignal(context, options.deadlineMarginMs),
    })
    throwOnFailure(
      resourceName(event.Records[0]?.Sns.TopicArn ?? ''),
      result,
      invalid,
      options.deadLetters,
      options.onDeadLetter !== undefined,
    )
  }
}

/**
 * Makes a Lambda handler for an EventBridge rule. The event becomes one message with an `EventBridgeMessageBody`. A
 * failure throws, so Lambda retries the invocation.
 */
export function createLambdaEventBridgeHandler<Detail = unknown, Principal = SecurityPrincipal>(
  receiver: Receiver<BasicMessage<EventBridgeMessageBody<Detail>, Principal>>,
  options: DeadlineOptions &
    Pick<ProcessBatchOptions<BasicMessage<EventBridgeMessageBody<Detail>, Principal>>, 'resolvePrincipal'> & {
      readonly channel?: string
      readonly principal?: (source: string) => Principal
      readonly deadLetters?: DeadLetterHandling
    } = {},
): (event: EventBridgeEvent<string, Detail>, context: Context) => Promise<void> {
  return async (event, context) => {
    const message = fromEventBridgeEvent<Detail, Principal>(event, options)
    const result = await processBatch([message], receiver, {
      signal: deadlineSignal(context, options.deadlineMarginMs),
      ...(options.resolvePrincipal === undefined ? {} : { resolvePrincipal: options.resolvePrincipal }),
    })
    throwOnFailure(message.channel, result, [], options.deadLetters, false)
  }
}

/**
 * Makes a Lambda handler for an EventBridge scheduled rule, or an EventBridge Scheduler schedule with a
 * {@link SchedulerInput}. An error of the task goes to Lambda, which retries it.
 */
export function createLambdaScheduleHandler(
  handler: ScheduledHandler<LambdaInvocation>,
  options: DeadlineOptions = {},
): (event: EventBridgeEvent<'Scheduled Event', unknown> | SchedulerInput, context: Context) => Promise<void> {
  return async (event, context) => {
    await runScheduledHandler(
      handler,
      toScheduledEvent(event),
      { event, context },
      { eventId: context.awsRequestId, signal: deadlineSignal(context, options.deadlineMarginMs) },
    )
  }
}

/**
 * The handlers of {@link createLambdaHandler}, one for each kind of event that the function gets.
 */
export interface LambdaHandlers {
  readonly http?: (event: never, context: Context) => Promise<unknown>
  readonly sqs?: (event: SQSEvent, context: Context) => Promise<SQSBatchResponse>
  readonly sns?: (event: SNSEvent, context: Context) => Promise<void>
  readonly eventBridge?: (event: EventBridgeEvent<string, never>, context: Context) => Promise<void>
  /** Also gets each event that no other handler takes, such as an EventBridge Scheduler input. */
  readonly schedule?: (event: never, context: Context) => Promise<void>
}

/**
 * Makes one Lambda handler for a function with several triggers: it finds the kind of each event from its shape,
 * and calls the matching handler.
 *
 * @example
 * ```ts
 * export const handler = createLambdaHandler({
 *   http: createLambdaHttpHandler(createHttpHandler(app)),
 *   sqs: createLambdaSqsHandler(dispatcher),
 *   schedule: createLambdaScheduleHandler(cleanup),
 * })
 * ```
 */
export function createLambdaHandler(handlers: LambdaHandlers): (event: unknown, context: Context) => Promise<unknown> {
  return async (event, context) => {
    const source = awsEventSource(event)
    const call = <E>(target: ((event: E, context: Context) => Promise<unknown>) | undefined, name: string) => {
      if (target === undefined) {
        throw new Error(`The function has no ${name} handler for this event`)
      }
      return target(event as E, context)
    }
    switch (source) {
      case 'apigateway-v1':
      case 'apigateway-v2':
      case 'alb':
        return await call(handlers.http as (event: unknown, context: Context) => Promise<unknown>, 'http')
      case 'sqs':
        return await call(handlers.sqs, 'sqs')
      case 'sns':
        return await call(handlers.sns, 'sns')
      case 'eventbridge':
        return await call(handlers.eventBridge, 'eventBridge')
      default:
        return await call(handlers.schedule as (event: unknown, context: Context) => Promise<unknown>, 'schedule')
    }
  }
}
