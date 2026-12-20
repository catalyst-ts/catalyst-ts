import { type AuditDetail, HttpApiResponse, normalizeResponseHeader } from '@catalyst-ts/http-api'

/**
 * The media type of an RFC 9457 problem details body.
 */
export const PROBLEM_JSON = 'application/problem+json'

/**
 * An RFC 9457 problem details object: the body of an error response.
 *
 * @see https://www.rfc-editor.org/rfc/rfc9457
 */
export interface ProblemDetails {
  /** A URI that names the problem type. The default is `about:blank`: the problem is the status code. */
  readonly type?: string
  /** A short summary of the problem type. It does not change from one occurrence to the next. */
  readonly title?: string
  /** The HTTP status code. */
  readonly status?: number
  /** An explanation of this occurrence, for the client. Never put internal data here. */
  readonly detail?: string
  /** A URI that names this occurrence. */
  readonly instance?: string
  /** Extension members. */
  readonly [extension: string]: unknown
}

const TITLES: Readonly<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  406: 'Not Acceptable',
  408: 'Request Timeout',
  409: 'Conflict',
  410: 'Gone',
  412: 'Precondition Failed',
  413: 'Content Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Content',
  428: 'Precondition Required',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
}

/**
 * Returns the standard title of an HTTP status code, or `Error` when it has no title here.
 */
export function statusTitle(status: number): string {
  return TITLES[status] ?? 'Error'
}

/**
 * Options for {@link HttpError}.
 */
export interface HttpErrorOptions extends ErrorOptions {
  /**
   * Facts for the audit record only, in a private field: the audit filter of `@catalyst-ts/audit` reads them with
   * `getAuditDetail()`, and a logger that writes the error does not write them.
   */
  readonly auditDetail?: AuditDetail
  /** A stable code for the error, for example `OrderPaid`. */
  readonly code?: string
  /** The message for the logs. The default is the detail, or else the title. It is never sent to the client. */
  readonly message?: string
  /** The explanation for the client. */
  readonly detail?: string
  /** The title. The default is the standard title of the status code. */
  readonly title?: string
  /** A URI that names the problem type. */
  readonly type?: string
  /** A URI that names this occurrence. */
  readonly instance?: string
  /** Extension members of the problem details, for the client. */
  readonly extensions?: Readonly<Record<string, unknown>>
  /** Response headers, for example `Retry-After` or `WWW-Authenticate`. */
  readonly headers?: Readonly<Record<string, string>>
}

/**
 * An error that the error filter sends as an RFC 9457 problem details response. The error has three audiences, and
 * each gets only its own part:
 *
 * - the client gets the problem details: status, title, type, detail and extensions;
 * - the logs get the error message (`message` option);
 * - the audit record gets the audit detail (`auditDetail` option), which is in a private field. It has
 *   `getAuditDetail()`, as an `AuditableError` of `@catalyst-ts/audit` has, so the audit filter reads it without an
 *   import between the packages.
 *
 * @example
 * ```typescript
 * throw HttpError.notFound(`No order '${id}'`)
 * throw new HttpError(409, { detail: 'The order is already paid', type: 'https://example.com/problems/paid' })
 * ```
 */
export class HttpError extends Error {
  readonly code?: string
  readonly #auditDetail?: AuditDetail
  readonly status: number
  readonly title: string
  readonly type?: string
  readonly detail?: string
  readonly instance?: string
  readonly extensions: Readonly<Record<string, unknown>>
  readonly headers: Readonly<Record<string, string>>

  constructor(status: number, options: HttpErrorOptions = {}) {
    if (!Number.isInteger(status) || status < 400 || status > 599) {
      throw new Error(`Invalid HTTP error status: '${status}'`)
    }
    const title = options.title ?? statusTitle(status)
    super(
      options.message ?? options.detail ?? title,
      options.cause === undefined ? undefined : { cause: options.cause },
    )
    this.name = new.target.name
    this.code = options.code
    this.#auditDetail = options.auditDetail === undefined ? undefined : Object.freeze({ ...options.auditDetail })
    this.status = status
    this.title = title
    this.type = options.type
    this.detail = options.detail
    this.instance = options.instance
    this.extensions = Object.freeze({ ...options.extensions })
    this.headers = Object.freeze({ ...options.headers })
  }

  /** Returns the audit detail: facts for the audit record only. */
  getAuditDetail(): AuditDetail | undefined {
    return this.#auditDetail
  }

  /** Returns the problem details for the client. */
  toProblem(): ProblemDetails {
    return {
      ...this.extensions,
      ...(this.type === undefined ? {} : { type: this.type }),
      title: this.title,
      status: this.status,
      ...(this.detail === undefined ? {} : { detail: this.detail }),
      ...(this.instance === undefined ? {} : { instance: this.instance }),
    }
  }

  static badRequest(detail?: string, options: Omit<HttpErrorOptions, 'detail'> = {}): HttpError {
    return new HttpError(400, { ...options, detail })
  }

  static unauthorized(detail?: string, options: Omit<HttpErrorOptions, 'detail'> = {}): HttpError {
    return new HttpError(401, { ...options, detail })
  }

  static forbidden(detail?: string, options: Omit<HttpErrorOptions, 'detail'> = {}): HttpError {
    return new HttpError(403, { ...options, detail })
  }

  static notFound(detail?: string, options: Omit<HttpErrorOptions, 'detail'> = {}): HttpError {
    return new HttpError(404, { ...options, detail })
  }

  static methodNotAllowed(allow: readonly string[], options: Omit<HttpErrorOptions, 'headers'> = {}): HttpError {
    return new HttpError(405, { ...options, headers: { Allow: allow.join(', ') } })
  }

  static conflict(detail?: string, options: Omit<HttpErrorOptions, 'detail'> = {}): HttpError {
    return new HttpError(409, { ...options, detail })
  }

  static unprocessable(detail?: string, options: Omit<HttpErrorOptions, 'detail'> = {}): HttpError {
    return new HttpError(422, { ...options, detail })
  }

  static tooManyRequests(retryAfterSeconds?: number, options: Omit<HttpErrorOptions, 'headers'> = {}): HttpError {
    return new HttpError(429, {
      ...options,
      headers: retryAfterSeconds === undefined ? {} : { 'Retry-After': String(retryAfterSeconds) },
    })
  }
}

/**
 * Creates a problem details response (`application/problem+json`).
 *
 * @param problem - The problem details. The status code of the response is `problem.status`, or 500.
 * @param headers - More response headers
 */
export function problemResponse(
  problem: ProblemDetails,
  headers: Readonly<Record<string, string>> = {},
): HttpApiResponse<ProblemDetails> {
  const responseHeaders: Record<string, string[]> = {}
  for (const [name, value] of Object.entries(headers)) {
    responseHeaders[normalizeResponseHeader(name)] = [value]
  }
  return new HttpApiResponse<ProblemDetails>({
    response: {
      statusCode: problem.status ?? 500,
      headers: responseHeaders,
      body: problem,
      contentType: { contentType: PROBLEM_JSON, mediaType: PROBLEM_JSON, parameters: {} },
    },
    serializer: (body) => JSON.stringify(body),
  })
}
