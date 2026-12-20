/**
 * @module trace-context
 *
 * The W3C Trace Context of a span, with parse and format functions for the `traceparent` and `tracestate`
 * headers, and a global provider of the active trace context. It needs no tracing library: an OpenTelemetry adapter
 * sets the provider, and the core modules read it. Without a provider, the trace context of the caller of each event
 * is active.
 */

export type { TraceContextProvider } from './api.ts'
export { TraceContextAPI } from './api.ts'
export type { TraceContext } from './trace_context.ts'
export {
  buildTraceContext,
  formatTraceparent,
  parseTraceContext,
  parseTraceparent,
  traceContextToHeaders,
} from './trace_context.ts'
