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
  if (traceparent === undefined || Array.isArray(traceparent)) {
    return undefined
  }

  const matches = TRACEPARENT_REGEX.exec(traceparent)
  if (matches === null) {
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

/**
 * Builds a new W3C Trace Context with the provided parameters.
 * If no parameters are provided, generates random values for traceId and spanId.
 *
 * @param params Optional parameters to build the trace context
 * @returns A new TraceContext instance
 */
export function buildTraceContext(params?: {
  traceId?: string
  spanId?: string
  traceFlags?: number
  traceState?: string
}): TraceContext {
  // Generate random trace ID if not provided (32 hex chars = 16 bytes)
  const traceId = params?.traceId ?? Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('')

  // Generate random span ID if not provided (16 hex chars = 8 bytes)
  const spanId = params?.spanId ?? Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('')

  // Default trace flags to 1 (sampled) if not provided
  const traceFlags = params?.traceFlags ?? 1

  return {
    traceId,
    spanId,
    traceFlags,
    traceState: params?.traceState,
  }
}

/**
 * Converts a TraceContext into HTTP headers that conform to the W3C Trace Context specification.
 *
 * @param context The trace context to convert
 * @returns Record of header names to values
 */
export function traceContextToHeaders(context: TraceContext): Record<string, string> {
  // Format traceparent header: version(00)-traceId-spanId-flags
  const traceparent = `00-${context.traceId}-${context.spanId}-${context.traceFlags.toString(16).padStart(2, '0')}`

  const headers: Record<string, string> = {
    [TRACEPARENT_HEADER]: traceparent,
  }

  // Add tracestate header if present
  if (context.traceState) {
    headers[TRACESTATE_HEADER] = context.traceState
  }

  return headers
}
