/**
 * The W3C Trace Context specification defines a standard format for trace context.
 * @see https://www.w3.org/TR/trace-context/
 */
export interface TraceContext {
  /**
   * A unique identifier for a trace. All spans from the same trace share the same traceId.
   * It is a 16-byte array represented as a 32-character hexadecimal string.
   */
  readonly traceId: string

  /**
   * A unique identifier for a span within a trace. It is an 8-byte array represented
   * as a 16-character hexadecimal string.
   */
  readonly spanId: string

  /**
   * An 8-bit field that controls tracing flags such as sampling.
   * Represented as an integer between 0 and 255.
   */
  readonly traceFlags: number

  /**
   * An optional string representing vendor-specific trace identification information.
   */
  readonly traceState?: string
}

const TRACEPARENT_HEADER = 'traceparent'
const TRACESTATE_HEADER = 'tracestate'
const TRACEPARENT_REGEX = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/

/**
 * Parses W3C Trace Context from HTTP headers.
 * Returns undefined if required headers are missing or invalid.
 *
 * @param headers Normalized HTTP headers
 * @returns TraceContext if valid, undefined otherwise
 */
export function parseTraceContext(
  headers: Record<string, string | string[]>,
): TraceContext | undefined {
  const traceparent = headers[TRACEPARENT_HEADER]
  if (!traceparent || Array.isArray(traceparent)) {
    return undefined
  }

  const matches = TRACEPARENT_REGEX.exec(traceparent)
  if (!matches) {
    return undefined
  }

  const [, traceId, spanId, flags] = matches
  const traceFlags = parseInt(flags, 16)

  const traceState = headers[TRACESTATE_HEADER]
  if (traceState && Array.isArray(traceState)) {
    return undefined
  }

  return {
    traceId,
    spanId,
    traceFlags,
    traceState,
  }
}
