import {
  asMessageReceiver,
  type BasicMessage,
  type MessageReceiver,
  MessageResult,
  ProcessingStatus,
  type ReceiverFn,
  traceContextOf,
} from '@catalyst-ts/messages-api'
import {
  type Attributes,
  type Context,
  context,
  createTraceState,
  type MeterProvider,
  metrics,
  propagation,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  type TracerProvider,
  trace,
} from '@opentelemetry/api'
import { INSTRUMENTATION_SCOPE } from './scope.ts'

/**
 * Options of {@link createOtelReceiver}.
 */
export interface OtelReceiverOptions {
  /** The tracer provider. The default is the global provider. */
  readonly tracerProvider?: TracerProvider
  /** The meter provider. The default is the global provider. */
  readonly meterProvider?: MeterProvider
  /** The `messaging.system` attribute, for example `aws_sqs`, when the channel has one. */
  readonly system?: string
}

/**
 * The parent of the span of a message: the context of its `propagation` carrier (the global propagator), or else its
 * `traceContext`. Without either, the active context.
 */
function parentOf(message: BasicMessage<unknown, unknown>): Context {
  if (message.propagation !== undefined) {
    const extracted = propagation.extract(ROOT_CONTEXT, message.propagation)
    if (trace.getSpanContext(extracted) !== undefined) {
      return extracted
    }
  }
  const remote = traceContextOf(message)
  if (remote === undefined) {
    return context.active()
  }
  return trace.setSpanContext(ROOT_CONTEXT, {
    traceId: remote.traceId,
    spanId: remote.spanId,
    traceFlags: remote.traceFlags,
    isRemote: true,
    ...(remote.traceState === undefined ? {} : { traceState: createTraceState(remote.traceState) }),
  })
}

/**
 * Wraps a message receiver so that each message gets a consumer span (`process <channel>`), with the semantic
 * conventions of messaging. The parent is the context of the sender, from the message's `propagation` carrier or
 * `traceContext`, so the trace goes on across the channel. A Fault or an Error result marks the span as failed.
 *
 * It also records the `messaging.process.duration` metric, with the result status as `catalyst.message.status`.
 *
 * @example
 * ```ts
 * export const handler = createLambdaSqsHandler(createOtelReceiver(dispatcher, { system: 'aws_sqs' }))
 * ```
 */
export function createOtelReceiver<Message extends BasicMessage<unknown, unknown>>(
  receiver: MessageReceiver<Message> | ReceiverFn<Message>,
  options: OtelReceiverOptions = {},
): MessageReceiver<Message> {
  const target = asMessageReceiver(receiver)
  const tracer = (options.tracerProvider ?? trace.getTracerProvider()).getTracer(INSTRUMENTATION_SCOPE)
  const duration = (options.meterProvider ?? metrics.getMeterProvider())
    .getMeter(INSTRUMENTATION_SCOPE)
    .createHistogram('messaging.process.duration', {
      unit: 's',
      description: 'Duration of processing operation.',
    })

  return {
    async onMessage(message: Message): Promise<MessageResult> {
      const common: Attributes = {
        'messaging.operation.name': 'process',
        'messaging.destination.name': message.channel,
        ...(options.system === undefined ? {} : { 'messaging.system': options.system }),
      }
      const parent = parentOf(message)
      const span = tracer.startSpan(
        `process ${message.channel}`,
        {
          kind: SpanKind.CONSUMER,
          attributes: { ...common, 'messaging.operation.type': 'process', 'messaging.message.id': message.messageId },
        },
        parent,
      )
      const started = performance.now()
      const finish = (result: MessageResult): void => {
        const failed = result.status === ProcessingStatus.Fault || result.status === ProcessingStatus.Error
        const outcome: Attributes = {
          'catalyst.message.status': result.status,
          ...(failed ? { 'error.type': result.details?.code ?? result.status } : {}),
        }
        span.setAttributes(outcome)
        if (failed) {
          span.setStatus({ code: SpanStatusCode.ERROR, message: result.details?.message })
        }
        span.end()
        duration.record((performance.now() - started) / 1000, { ...common, ...outcome })
      }
      let result: MessageResult
      try {
        result = await context.with(trace.setSpan(parent, span), () => target.onMessage(message))
      } catch (error) {
        span.recordException(error instanceof Error ? error : String(error))
        finish(MessageResult.fromError(error))
        throw error
      }
      finish(result)
      return result
    },
  }
}
