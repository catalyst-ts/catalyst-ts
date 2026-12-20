import { parseTraceparent, type TraceContext, TraceContextAPI, traceContextToHeaders } from '@catalyst-ts/trace-context'

/**
 * The trace fields of a message: the parsed trace context and the text-map carrier.
 */
export interface MessageTraceFields {
  readonly traceContext?: TraceContext
  readonly propagation?: Readonly<Record<string, string>>
}

/**
 * Adds the active trace context to an outgoing message, when the message has no `traceContext` and no
 * `propagation` carrier: `traceContext` gets the active context, and `propagation` gets the fields of the provider's
 * `carrier()` (for example with `baggage`), or else `traceparent` and `tracestate`. A sender calls it before it sends
 * the message, so the receiver can continue the trace.
 *
 * @param message - The message or sender input
 * @returns The message with the trace fields, or the same message when there is nothing to add
 */
export function addTraceContextToMessage<Message extends MessageTraceFields>(message: Message): Message {
  if (message.traceContext !== undefined || message.propagation !== undefined) {
    return message
  }
  const active = TraceContextAPI.active()
  if (active === undefined) {
    return message
  }
  return { ...message, traceContext: active, propagation: TraceContextAPI.carrier() ?? traceContextToHeaders(active) }
}

/**
 * Returns the trace context that a receiver continues: the `traceContext` of the message, otherwise the
 * `traceparent` and `tracestate` of its `propagation` carrier.
 *
 * @param message - The received message
 * @returns The trace context of the sender, or undefined
 */
export function traceContextOf(message: MessageTraceFields): TraceContext | undefined {
  if (message.traceContext !== undefined) {
    return message.traceContext
  }
  const traceparent = message.propagation?.traceparent
  return traceparent === undefined ? undefined : parseTraceparent(traceparent, message.propagation?.tracestate)
}
