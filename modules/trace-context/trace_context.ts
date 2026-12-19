/**
 * The trace context of a span, in the W3C Trace Context format. It has the same fields as the OpenTelemetry
 * `SpanContext`, with `traceState` as the `tracestate` text.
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
// version-traceId-parentId-flags. A future version can add fields after the flags, see parseTraceparent.
const TRACEPARENT_REGEX = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})(-.*)?$/
const INVALID_TRACE_ID = '0'.repeat(32)
const INVALID_SPAN_ID = '0'.repeat(16)

/**
 * Returns the only value of a header, or undefined when the header is missing or has more than one value.
 */
function singleValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value.length === 1 ? value[0] : undefined
  }
  return value
}

/**
 * Parses a W3C `traceparent` value, and adds a `tracestate` value when one is given.
 *
 * Returns undefined when the value is invalid: a malformed value, version `ff`, version `00` with more than four
 * fields, or a trace id or parent id of all zeros.
 *
 * @param traceparent The `traceparent` value
 * @param tracestate The `tracestate` value, if any
 * @returns TraceContext if valid, undefined otherwise
 */
export function parseTraceparent(traceparent: string, tracestate?: string): TraceContext | undefined {
  const matches = TRACEPARENT_REGEX.exec(traceparent)
  if (matches === null) {
    return undefined
  }

  const [, version, traceId, spanId, flags, rest] = matches
  // Version 00 has exactly four fields. A later version may add fields, so only its first four are read.
  if (version === 'ff' || (version === '00' && rest !== undefined)) {
    return undefined
  }
  if (traceId === INVALID_TRACE_ID || spanId === INVALID_SPAN_ID) {
    return undefined
  }
  return {
    traceId,
    spanId,
    traceFlags: parseInt(flags, 16),
    traceState: tracestate === '' ? undefined : tracestate,
  }
}

/**
 * Formats the `traceparent` value of a trace context (version `00`).
 *
 * @param context The trace context
 * @returns The `traceparent` value
 */
export function formatTraceparent(context: TraceContext): string {
  return `00-${context.traceId}-${context.spanId}-${context.traceFlags.toString(16).padStart(2, '0')}`
}

/**
 * Parses W3C Trace Context from HTTP headers.
 *
 * Returns undefined when the `traceparent` header is missing **or** invalid: more than one `traceparent` header, or a
 * value that {@link parseTraceparent} refuses. The specification treats both cases the same: the receiver ignores
 * the headers and starts a new trace. Use the headers directly if you must tell the cases apart, for example for
 * metrics.
 *
 * More than one `tracestate` header is allowed: the values are joined with commas (RFC 9110, section 5.3).
 *
 * @param headers HTTP headers with lowercase names, each with one value or a list of values
 * @returns TraceContext if valid, undefined otherwise
 */
export function parseTraceContext(headers: Readonly<Record<string, string | string[]>>): TraceContext | undefined {
  const traceparent = singleValue(headers[TRACEPARENT_HEADER])
  if (traceparent === undefined) {
    return undefined
  }
  const tracestate = headers[TRACESTATE_HEADER]
  return parseTraceparent(traceparent, Array.isArray(tracestate) ? tracestate.join(',') : tracestate)
}

/**
 * Builds a new W3C Trace Context with the provided parameters. Without a trace id or span id, it makes random ones.
 *
 * The trace flags default to `0` (not sampled): random ids belong to no recorded span, so a receiver must not take
 * them as a sampling decision. Set `traceFlags: 1` only for a span that a tracer records.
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
  const traceId =
    params?.traceId ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')

  // Generate random span ID if not provided (16 hex chars = 8 bytes)
  const spanId =
    params?.spanId ??
    Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('')

  // Not sampled unless the caller says so
  const traceFlags = params?.traceFlags ?? 0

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
  const headers: Record<string, string> = {
    [TRACEPARENT_HEADER]: formatTraceparent(context),
  }
  if (context.traceState) {
    headers[TRACESTATE_HEADER] = context.traceState
  }
  return headers
}
