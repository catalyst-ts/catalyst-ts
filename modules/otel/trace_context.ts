import type { TraceContext, TraceContextProvider } from '@catalyst-ts/trace-context'
import { context, propagation, trace } from '@opentelemetry/api'

/**
 * A trace-context provider on the OpenTelemetry API: the active trace context is the context of the active span, and
 * the carrier has the fields of the global propagator (for example `traceparent`, `tracestate` and `baggage`). Set it
 * with `TraceContextAPI.setGlobalProvider()`, or with {@link registerOtel}.
 */
export function createOtelTraceContextProvider(): TraceContextProvider {
  return {
    active(): TraceContext | undefined {
      const span = trace.getActiveSpan()?.spanContext()
      if (span === undefined || !trace.isSpanContextValid(span)) {
        return undefined
      }
      const traceState = span.traceState?.serialize()
      return {
        traceId: span.traceId,
        spanId: span.spanId,
        traceFlags: span.traceFlags,
        ...(traceState === undefined || traceState === '' ? {} : { traceState }),
      }
    },
    carrier(): Readonly<Record<string, string>> {
      const carrier: Record<string, string> = {}
      propagation.inject(context.active(), carrier)
      return carrier
    },
  }
}
