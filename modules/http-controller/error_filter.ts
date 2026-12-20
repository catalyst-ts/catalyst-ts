import { auditDetailOf } from '@catalyst-ts/audit'
import { type Filter, issuePointer, type NextFn, SchemaValidationError, unwrap } from '@catalyst-ts/filters'
import {
  ContentTooLargeError,
  type HttpApiRequest,
  type HttpApiResponse,
  NotAcceptableError,
} from '@catalyst-ts/http-api'
import { getLibraryLogger, type Logger } from '@catalyst-ts/logger-api'
import { TraceContextAPI } from '@catalyst-ts/trace-context'

import { HttpError, problemResponse } from './problem.ts'

/**
 * Options for {@link createErrorFilter}.
 */
export interface ErrorFilterOptions {
  /** The logger. The default is the library logger of `@catalyst-ts/http-controller`. */
  readonly logger?: Logger
  /** Maps an error of your own to an {@link HttpError}. Return undefined for the default handling. */
  readonly mapError?: (error: unknown) => HttpError | undefined
}

/**
 * Converts each error to an RFC 9457 problem details response (`application/problem+json`).
 *
 * - An {@link HttpError} gives its status, problem details and headers.
 * - `NotAcceptableError` gives 406, and `ContentTooLargeError` gives 413.
 * - `SchemaValidationError` (from `validate` of `@catalyst-ts/filters`) gives 422, with an `errors` member: one
 *   `{ detail, pointer }` for each issue, as in RFC 9457.
 * - Any other error gives 500 with no detail, so no internal data goes to the client. The error is logged.
 *
 * Each problem gets a `requestId` extension, and a `traceId` extension when there is a trace, so a client can
 * report them. The audit detail of an `AuditableError` is copied to the response, so an audit filter in front of
 * this filter records it.
 */
export function createErrorFilter<Principal, Context>(
  options: ErrorFilterOptions = {},
): Filter<HttpApiRequest<unknown, Principal>, HttpApiResponse, Context> {
  return new ErrorFilterImpl<Principal, Context>(options)
}

class ErrorFilterImpl<Principal, Context>
  implements Filter<HttpApiRequest<unknown, Principal>, HttpApiResponse, Context>
{
  readonly #options: ErrorFilterOptions
  readonly #logger: Logger

  constructor(options: ErrorFilterOptions = {}) {
    this.#options = options
    this.#logger = options.logger ?? getLibraryLogger('@catalyst-ts/http-controller')
  }

  async around(
    request: HttpApiRequest<unknown, Principal>,
    _context: Context,
    next: NextFn<HttpApiRequest<unknown, Principal>, HttpApiResponse>,
  ): Promise<HttpApiResponse> {
    try {
      return await next(request)
    } catch (error: unknown) {
      return this.#toResponse(request, error)
    }
  }

  #toResponse(request: HttpApiRequest<unknown, Principal>, error: unknown): HttpApiResponse {
    const original = unwrap(error)
    const httpError = this.#toHttpError(original)
    const context = { requestId: request.requestId, method: request.method, path: request.path }
    if (httpError === undefined) {
      this.#logger.error('Request failed', { ...context, error: original })
    } else if (httpError.status >= 500) {
      this.#logger.error(httpError.message, { ...context, status: httpError.status, error: original })
    } else {
      this.#logger.info(httpError.message, { ...context, status: httpError.status })
    }

    const problem = httpError?.toProblem() ?? { title: 'Internal Server Error', status: 500 }
    // The trace id lets a client report the trace of a failed request. A child span has the trace id of its parent.
    const traceId = (TraceContextAPI.active() ?? request.traceContext)?.traceId
    const response = problemResponse(
      { ...problem, requestId: request.requestId, ...(traceId === undefined ? {} : { traceId }) },
      httpError?.headers,
    )
    const detail = auditDetailOf(original)
    if (detail !== undefined) {
      response.addAuditDetail(detail)
    }
    return response
  }

  #toHttpError(error: unknown): HttpError | undefined {
    if (error instanceof HttpError) {
      return error
    }
    const mapped = this.#options.mapError?.(error)
    if (mapped !== undefined) {
      return mapped
    }
    if (error instanceof NotAcceptableError) {
      return new HttpError(406, { message: error.message, extensions: { supported: error.supported } })
    }
    if (error instanceof ContentTooLargeError) {
      return new HttpError(413, { message: error.message, detail: error.message })
    }
    if (error instanceof SchemaValidationError) {
      return new HttpError(422, {
        message: error.message,
        detail: 'The request is not valid.',
        extensions: {
          errors: error.issues.map((issue) => ({ detail: issue.message, pointer: issuePointer(issue) })),
        },
      })
    }
    return undefined
  }
}
