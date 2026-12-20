/**
 * Facts for an audit record: a JSON object, for example the ids of the changed records or the reason for a refusal.
 */
export type AuditDetail = Readonly<Record<string, unknown>>

/**
 * A detail in an audit record, with the time it was added.
 */
export type TimedAuditDetail = AuditDetail & { readonly timestamp: string }

/**
 * Attributes that name the service that writes the audit records. Use the OpenTelemetry resource attribute names,
 * for example `service.name`, `service.namespace`, `service.version` and `deployment.environment.name`.
 */
export type AuditResource = Readonly<Record<string, string>>

/**
 * The outcome of an audited operation. Use `Success` and `Error`, or a more exact value such as `Skipped`, `Fault`
 * or `Denied`.
 */
export type AuditStatus = 'Success' | 'Error' | (string & {})

/**
 * The facts known when an audited operation starts.
 */
export interface AuditStart {
  /** The id of this request or message delivery. */
  readonly requestId: string
  /**
   * The id that links the records of one business transaction across services. Without it, `BufferedAuditor` takes
   * the correlation id of the current event scope from `@catalyst-ts/async-context`.
   */
  readonly correlationId?: string
  readonly messageId?: string
  /** The route, channel or operation name, for example `GET /orders/{id}`. */
  readonly route?: string
  readonly method?: string
  readonly parameters?: Readonly<Record<string, string>>
  /** A reference to the principal (never the token), for example `User:ann` or a subject id. */
  readonly principal?: string
  /** The request body, when the audit policy captures it. */
  readonly body?: unknown
  /**
   * The W3C trace id of the operation, so the record links to its trace. Without it, `BufferedAuditor` takes the
   * active trace context of `TraceContextAPI` from `@catalyst-ts/trace-context`.
   */
  readonly traceId?: string
  /** The W3C span id of the operation, with `traceId`. */
  readonly spanId?: string
}

/**
 * The facts known when an audited operation ends.
 */
export interface AuditEnd {
  readonly status: AuditStatus
  readonly result?: AuditDetail
}

/**
 * A complete audit record.
 */
export interface AuditEntry extends AuditStart, Partial<AuditEnd> {
  /** What started the operation, for example `http`, `queue` or `schedule`. */
  readonly trigger: string
  readonly resource: AuditResource
  readonly start: string
  readonly end?: string
  readonly details: readonly TimedAuditDetail[]
}
