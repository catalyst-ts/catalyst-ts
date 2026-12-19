import { type Filter, unwrap } from '@catalyst-ts/filters'

import { auditDetailOf } from './auditable_error.ts'
import type { AuditRecord, Auditor } from './auditor.ts'
import type { AuditDetail, AuditEnd, AuditStart } from './entry.ts'

/**
 * Options for {@link createAuditFilter}.
 */
export interface AuditFilterOptions<Event, Result, Context> {
  /** The auditor. */
  readonly auditor: Auditor
  /** Gives the facts for the start of the record. Capture the body here only when the audit policy needs it. */
  readonly describe: (event: Event, context: Context) => AuditStart | Promise<AuditStart>
  /**
   * Gives the end of the record from the result. The default is `Success`. For HTTP, map a status code of 400 or
   * more to `Error`.
   */
  readonly outcome?: (result: Result, event: Event) => AuditEnd
  /**
   * Gives the end of the record from an error (unwrapped from the filter chain errors). The default is `Error` with
   * the error name and code. The message is
   * not in the record by default, because it can hold data for the logs only.
   */
  readonly failure?: (error: unknown, event: Event) => AuditEnd
  /** Write the records after each event. The default is true, as a function needs. */
  readonly flush?: boolean
}

function defaultFailure(error: unknown): AuditEnd {
  const fields = error as { name?: unknown; code?: unknown } | null | undefined
  const result: Record<string, unknown> = {}
  if (typeof fields?.name === 'string') result.error = fields.name
  if (typeof fields?.code === 'string') result.code = fields.code
  return { status: 'Error', result }
}

/**
 * Creates a filter that writes an audit record for each event: it starts the record before the target, adds the
 * audit detail of the result (or of an {@link AuditableError}), and ends the record with the outcome. A failed
 * write of the records fails the event, because a missing audit record is a compliance failure.
 *
 * Put it outside the error filter, so it sees the response that the client gets, and inside the authentication
 * filter, so it has the principal.
 *
 * @example
 * ```typescript
 * const audit = createAuditFilter<HttpApiRequest, HttpApiResponse, Context>({
 *   auditor,
 *   describe: (request) => ({
 *     requestId: request.requestId,
 *     correlationId: request.correlationId,
 *     route: request.resource,
 *     method: request.httpMethod,
 *     principal: request.principal.subject.id,
 *   }),
 *   outcome: (response) => ({ status: response.statusCode < 400 ? 'Success' : 'Error' }),
 * })
 * ```
 */
export function createAuditFilter<Event, Result, Context>(
  options: AuditFilterOptions<Event, Result, Context>,
): Filter<Event, Result, Context> {
  // The open record of each event. A filter instance is shared by concurrent events.
  const records = new Map<Event, AuditRecord>()
  const flush = options.flush ?? true

  const finish = async (event: Event, end: AuditEnd, detail: AuditDetail | undefined): Promise<void> => {
    const record = records.get(event)
    if (record === undefined) {
      return
    }
    records.delete(event)
    if (detail !== undefined) {
      record.detail(detail)
    }
    record.end(end)
    if (flush) {
      await options.auditor.flush()
    }
  }

  return {
    async before(event: Event, context: Context): Promise<Event> {
      records.set(event, options.auditor.start(await options.describe(event, context)))
      return event
    },

    async success(event: Event, result: Result): Promise<Result> {
      await finish(event, options.outcome?.(result, event) ?? { status: 'Success' }, auditDetailOf(result))
      return result
    },

    async failure(event: Event, error: unknown): Promise<Result> {
      // The chain wraps errors in FilterChainError: audit the original error
      const original = unwrap(error)
      await finish(event, (options.failure ?? defaultFailure)(original, event), auditDetailOf(original))
      throw error
    },
  }
}
