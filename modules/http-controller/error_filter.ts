import type { AuditDetail, HttpApiRequest, HttpApiResponse } from '@catalyst-ts/http-api'
import { getLibraryLogger, type Logger } from '@catalyst-ts/logger-api'
import { TraceContextAPI } from '@catalyst-ts/trace-context'
import type { HttpFilter } from './http_filter.ts'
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
 * - The request errors of `@catalyst-ts/http-api` give their status: `InvalidRequestBodyError` 400,
 *   `NotAcceptableError` 406, `ContentTooLargeError` 413 and `UnsupportedMediaTypeError` 415.
 * - A `SchemaValidationError` (from `validate` of `@catalyst-ts/filters`, known by its name and its `issues`) gives
 *   422, with an `errors` member: one `{ detail, pointer }` for each issue, as in RFC 9457.
 * - Any other error gives 500 with no detail, so no internal data goes to the client. The error is logged.
 *
 * Each problem gets a `requestId` extension, and a `traceId` extension when there is a trace, so a client can
 * report them. The audit detail of an error with `getAuditDetail()` (an `AuditableError`, an `HttpError`) is copied
 * to the response, so an audit filter in front of this filter records it.
 */
export function createErrorFilter<Principal, Context>(
  options: ErrorFilterOptions = {},
): HttpFilter<Principal, Context> {
  return new ErrorFilterImpl<Principal, Context>(options)
}

class ErrorFilterImpl<Principal, Context> implements HttpFilter<Principal, Context> {
  readonly #options: ErrorFilterOptions
  readonly #logger: Logger

  constructor(options: ErrorFilterOptions = {}) {
    this.#options = options
    this.#logger = options.logger ?? getLibraryLogger('@catalyst-ts/http-controller')
  }

  async around(
    request: HttpApiRequest<unknown, Principal>,
    _context: Context,
    next: (request: HttpApiRequest<unknown, Principal>) => Promise<HttpApiResponse>,
  ): Promise<HttpApiResponse> {
    try {
      return await next(request)
    } catch (error: unknown) {
      return this.#toResponse(request, error)
    }
  }

  #toResponse(request: HttpApiRequest<unknown, Principal>, original: unknown): HttpApiResponse {
    const httpError = this.#toHttpError(original)
    const context = { requestId: request.requestId, method: request.method, path: request.path }
    if (httpError === undefined) {
      this.#logger.error('Request failed', { ...context, error: original })
    } else if (httpError.status >= 500) {
      this.#logger.error(httpError.message, { ...context, status: httpError.status, error: original })
    } else {
      // A client error is not a fault of the service: debug, so a scan of unknown paths does not fill the logs
      this.#logger.debug(httpError.message, { ...context, status: httpError.status })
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
    if (isRequestError(error)) {
      const supported = (error as { supported?: unknown }).supported
      return new HttpError(error.statusCode, {
        message: error.message,
        detail: error.message,
        ...(Array.isArray(supported) ? { extensions: { supported } } : {}),
      })
    }
    if (isSchemaValidationError(error)) {
      return new HttpError(422, {
        message: error.message,
        detail: 'The request is not valid.',
        extensions: {
          errors: error.issues.map((issue) => ({ detail: issue.message, pointer: pointerOf(issue) })),
        },
      })
    }
    return undefined
  }
}

/** The request errors of `@catalyst-ts/http-api`, by name, and their status. */
const REQUEST_ERRORS: Readonly<Record<string, number>> = {
  InvalidRequestBodyError: 400,
  NotAcceptableError: 406,
  ContentTooLargeError: 413,
  UnsupportedMediaTypeError: 415,
}

/** A request error of `@catalyst-ts/http-api`, known by its name and status, so a second copy of the package works. */
function isRequestError(error: unknown): error is Error & { readonly statusCode: number } {
  return (
    error instanceof Error &&
    Object.hasOwn(REQUEST_ERRORS, error.name) &&
    (error as { statusCode?: unknown }).statusCode === REQUEST_ERRORS[error.name]
  )
}

/** One issue of a validation error: the shape of a Standard Schema issue. */
interface ValidationIssue {
  readonly message: string
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>
}

/** A `SchemaValidationError` of `@catalyst-ts/filters`, known by its shape, so this package does not import it. */
function isSchemaValidationError(error: unknown): error is Error & { readonly issues: readonly ValidationIssue[] } {
  return (
    error instanceof Error &&
    error.name === 'SchemaValidationError' &&
    Array.isArray((error as { issues?: unknown }).issues)
  )
}

/** The path of an issue as a JSON Pointer (RFC 6901) fragment, for example `#/items/0/quantity`. */
function pointerOf(issue: ValidationIssue): string {
  const segments = (issue.path ?? []).map((segment) => {
    const key = typeof segment === 'object' ? segment.key : segment
    return String(typeof key === 'symbol' ? (key.description ?? '') : key)
      .replaceAll('~', '~0')
      .replaceAll('/', '~1')
  })
  return segments.length === 0 ? '#' : `#/${segments.join('/')}`
}

/**
 * The audit detail of an error that has `getAuditDetail()`, such as an `AuditableError` of `@catalyst-ts/audit` or an
 * {@link HttpError}. The shape is the contract, so this package does not import `@catalyst-ts/audit`.
 */
function auditDetailOf(value: unknown): AuditDetail | undefined {
  const getter = (value as { getAuditDetail?: unknown } | null | undefined)?.getAuditDetail
  if (typeof getter !== 'function') {
    return undefined
  }
  const detail: unknown = getter.call(value)
  return typeof detail === 'object' && detail !== null ? (detail as AuditDetail) : undefined
}
