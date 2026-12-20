import { runWithAuditRecord } from './active.ts'
import { auditDetailOf } from './auditable_error.ts'
import type { Auditor, AuditRecord } from './auditor.ts'
import type { AuditDetail, AuditEnd, AuditStart } from './entry.ts'

/**
 * The filter of {@link createAuditFilter}: a filter of `@catalyst-ts/filters` (give it to `createFilterChain().use()`).
 * This package declares the shape itself, so it does not depend on `@catalyst-ts/filters`.
 */
export interface AuditFilter<Event, Result, Context> {
  around(event: Event, context: Context, next: (event: Event) => Promise<Result>): Promise<Result>
}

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
   * Gives the end of the record from an error. The default is `Error` with the error name and code. The message is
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
 * Creates a filter that writes an audit record for each event: it starts the record before the target, makes it the
 * active record while the target runs (so the target can call `addAuditDetail()`), adds the audit detail of the
 * result (or of an {@link AuditableError}), and ends the record with the outcome. A failed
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
): AuditFilter<Event, Result, Context> {
  const flush = options.flush ?? true

  const finish = async (record: AuditRecord, end: AuditEnd, detail: AuditDetail | undefined): Promise<void> => {
    if (detail !== undefined) {
      record.detail(detail)
    }
    record.end(end)
    if (flush) {
      await options.auditor.flush()
    }
  }

  return {
    async around(event: Event, context: Context, next: (event: Event) => Promise<Result>): Promise<Result> {
      const record = options.auditor.start(await options.describe(event, context))
      let result: Result
      try {
        result = await runWithAuditRecord(record, () => next(event))
      } catch (error: unknown) {
        await finish(record, (options.failure ?? defaultFailure)(error, event), auditDetailOf(error))
        throw error
      }
      await finish(record, options.outcome?.(result, event) ?? { status: 'Success' }, auditDetailOf(result))
      return result
    },
  }
}
