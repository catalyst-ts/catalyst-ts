import type { SecurityPrincipal } from '@catalyst-ts/principal-api'
import { parseTraceContext, type TraceContext } from '@catalyst-ts/trace-context'
import { type ContentType, parseContentType } from './http_content_type.ts'
import { HttpRequestHeaders, normalizeRequestHeader, parseRequestHeaders } from './http_headers.ts'
import { MediaType } from './http_media_types.ts'
import { type HttpMethod, parseHttpMethod } from './http_methods.ts'
import { type Accept, parseAccept } from './request_accept.ts'
import type { RouteMatchResult } from './request_routes.ts'

/**
 * Limiting the types to text and smaller binary data structures.
 */
export type HttpRequestBody = string | Uint8Array

/**
 * A function that parses a raw HTTP request body into a typed object.
 */
export type BodyParser<T = unknown> = (body: HttpRequestBody, contentType: ContentType) => T

/**
 * A registry of body parsers, by media type, from {@link createBodyParserRegistry}.
 */
export interface BodyParserRegistry {
  /** Registers a body parser for the given media types, and returns the registry. */
  register(mediaTypes: string[], parser: BodyParser): BodyParserRegistry
  /** Returns the body parser for the given media type. */
  getParser<T = unknown>(mediaType: string): BodyParser<T> | undefined
  /** Returns the media types that have a parser, in the order they were first registered. */
  mediaTypes(): string[]
}

/**
 * Returns a new registry of body parsers.
 *
 * @param base - A registry to copy the parsers from, for example `defaultBodyParsers`
 * @returns The registry
 */
export function createBodyParserRegistry(base?: BodyParserRegistry): BodyParserRegistry {
  const parsers = new Map<string, BodyParser>()
  for (const mediaType of base?.mediaTypes() ?? []) {
    const parser = base?.getParser(mediaType)
    if (parser !== undefined) {
      parsers.set(mediaType, parser)
    }
  }
  const registry: BodyParserRegistry = {
    register(mediaTypes: string[], parser: BodyParser): BodyParserRegistry {
      for (const mediaType of mediaTypes) {
        parsers.set(mediaType, parser)
      }
      return registry
    },
    getParser<T = unknown>(mediaType: string): BodyParser<T> | undefined {
      return parsers.get(mediaType) as BodyParser<T> | undefined
    },
    mediaTypes: () => [...parsers.keys()],
  }
  return registry
}

/**
 * The default body parsers, for JSON and form-urlencoded bodies. A request uses them when it has no registry of its
 * own. A parser registered here affects every request in the process: to add a parser for some requests only, give
 * those requests their own registry, for example `createBodyParserRegistry(defaultBodyParsers)`.
 */
export const defaultBodyParsers: BodyParserRegistry = createBodyParserRegistry()

/**
 * The default maximum size of a request body that `body` parses, in bytes: 4.5 MB. This is the lowest request
 * limit of the common function-as-a-service platforms (Vercel Functions; AWS Lambda allows 6 MB for the whole event,
 * which leaves about 4.5 MB for a base64-encoded binary body).
 */
export const DEFAULT_MAX_BODY_SIZE = 4_500_000

/**
 * Thrown when a request body is larger than the maximum size. Map it to `413 Content Too Large`.
 */
export class ContentTooLargeError extends Error {
  readonly statusCode = 413
  /** The maximum size in bytes. */
  readonly maxBodySize: number

  constructor(maxBodySize: number, options?: ErrorOptions) {
    super(`Request body is larger than the maximum of ${maxBodySize} bytes`, options)
    this.name = 'ContentTooLargeError'
    this.maxBodySize = maxBodySize
  }
}

/**
 * Thrown when a request has a body with no Content-Type header, or with a media type that has no body parser. Map it
 * to `415 Unsupported Media Type`.
 */
export class UnsupportedMediaTypeError extends Error {
  readonly statusCode = 415
  /** The media type of the request, or `undefined` when the request has no Content-Type header. */
  readonly mediaType: string | undefined

  constructor(mediaType: string | undefined, options?: ErrorOptions) {
    super(
      mediaType === undefined
        ? 'The request body has no Content-Type header'
        : `The media type '${mediaType}' of the request body is not supported`,
      options,
    )
    this.name = 'UnsupportedMediaTypeError'
    this.mediaType = mediaType
  }
}

/**
 * Thrown when the body parser cannot parse a request body, for example JSON that is not valid. The error of the parser
 * is the `cause`. Map it to `400 Bad Request`.
 */
export class InvalidRequestBodyError extends Error {
  readonly statusCode = 400
  /** The media type of the request body. */
  readonly mediaType: string

  constructor(mediaType: string, options?: ErrorOptions) {
    super(`The request body is not valid '${mediaType}'`, options)
    this.name = 'InvalidRequestBodyError'
    this.mediaType = mediaType
  }
}

/**
 * Returns true when the body is larger than `max` bytes. A string is measured in UTF-8 bytes, without encoding it.
 */
function isLargerThan(body: HttpRequestBody, max: number): boolean {
  if (typeof body !== 'string') {
    return body.byteLength > max
  }
  // Each UTF-16 code unit is 1 to 3 UTF-8 bytes
  if (body.length > max) {
    return true
  }
  if (body.length * 3 <= max) {
    return false
  }
  let bytes = 0
  for (let i = 0; i < body.length; i++) {
    const code = body.charCodeAt(i)
    if (code < 0x80) {
      bytes += 1
    } else if (code < 0x800) {
      bytes += 2
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < body.length) {
      // A surrogate pair is one code point of 4 bytes
      const next = body.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4
        i++
      } else {
        bytes += 3
      }
    } else {
      bytes += 3
    }
    if (bytes > max) {
      return true
    }
  }
  return false
}

/**
 * Options for parsing the body of a request.
 */
export interface HttpApiRequestOptions {
  /**
   * The body parsers. The default is `defaultBodyParsers`.
   */
  readonly bodyParsers?: BodyParserRegistry

  /**
   * The maximum size of a body that `body` parses, in bytes. The default is `DEFAULT_MAX_BODY_SIZE`. Use `Infinity`
   * for no limit. This limit protects the parser only: the runtime must limit how much of the body it reads.
   */
  readonly maxBodySize?: number
}

/**
 * Register body parsers for the default media types.
 */
const utf8 = new TextDecoder('utf-8', { fatal: true })

/**
 * The body as text. The runtimes give the body as bytes (Node.js, Workers, base64 bodies on Lambda) or as a string.
 * JSON and form-urlencoded bodies are UTF-8.
 *
 * @throws TypeError when the bytes are not valid UTF-8
 */
function bodyText(body: HttpRequestBody): string {
  return typeof body === 'string' ? body : utf8.decode(body)
}

defaultBodyParsers.register([MediaType.Json], (body, _contentType) => JSON.parse(bodyText(body)))

/**
 * Register a body parser for the form-urlencoded media type. The body has the same shape as
 * `queryParameters`: each name maps to all of its values, in order.
 */
defaultBodyParsers.register([MediaType.FormUrlEncoded], (body, _contentType) =>
  searchParamsToRecord(new URLSearchParams(bodyText(body))),
)

/**
 * Groups URL search parameters by name. URLSearchParams already decodes names and values
 * (including '+' as a space); decoding again corrupts values such as '%2520'.
 * Object.fromEntries defines own properties, so a name like '__proto__' is stored as data.
 */
function searchParamsToRecord(params: URLSearchParams): Record<string, string[]> {
  const grouped = new Map<string, string[]>()
  params.forEach((value, name) => {
    const values = grouped.get(name)
    if (values === undefined) {
      grouped.set(name, [value])
    } else {
      values.push(value)
    }
  })
  return Object.fromEntries(grouped)
}

/**
 * A low-level representation of an HTTP request.
 */
export interface RawHttpRequest {
  /**
   * The HTTP method used for the request.
   */
  readonly method: string

  /**
   * The full URL for the request.
   */
  readonly url: string

  /**
   * A map of HTTP header names to values, header values are normalized to
   * their canonical form (i.e. content-type -> Content-Type).
   */
  readonly headers: Record<string, string[]>

  /**
   * The raw body/payload of the request (if any).
   */
  readonly body?: HttpRequestBody

  /**
   * The id that the platform gave the request, for example the API Gateway request id. When it is missing, the
   * `X-Request-Id` header is used, or a new UUID.
   */
  readonly requestId?: string

  /**
   * Aborts when the request must stop: the client has gone, or the time of the runtime is almost over. The runtime
   * adapters set it, and `createHttpHandler` of `@catalyst-ts/http-controller` gives it to the event scope, so
   * `activeSignal()` of `@catalyst-ts/async-context` returns it.
   */
  readonly signal?: AbortSignal
}

/**
 * The form of a request id or correlation id that is taken from a header: 1 to 128 letters, digits, `.`, `_`, `:`
 * or `-`. Other values are ignored, so a client cannot write arbitrary text into the logs.
 */
const ID_FORM = /^[A-Za-z0-9._:-]{1,128}$/

function headerId(headers: Record<string, string[]>, name: string): string | undefined {
  const values = headers[normalizeRequestHeader(name)]
  return values?.length === 1 && ID_FORM.test(values[0]) ? values[0] : undefined
}

/**
 * A parsed HTTP request.
 */
export interface HttpApiRequestType<T = unknown, Principal = SecurityPrincipal> {
  /**
   * The HTTP method used for the request, normalized to all uppercase.
   */
  readonly method: HttpMethod

  /**
   * The full URL for the request, parsed as an URL object.
   */
  readonly url: URL

  /**
   * The route that matched the request.
   */
  readonly route?: string

  /**
   * The path of the request, without query parameters.
   */
  readonly path: string

  /**
   * A map of path parameter names to values.
   */
  readonly pathParameters: Record<string, string>

  /**
   * A map of query parameter names to values.
   */
  readonly queryParameters: Record<string, string[]>

  /**
   * A map of HTTP header names to values, header names normalized to their
   * canonical form.
   */
  readonly headers: Record<string, string[]>

  /**
   * Parsed security principal
   */
  readonly principal?: Principal

  /**
   * The id of this request, for logs and audit records. See {@link RawHttpRequest.requestId}.
   */
  readonly requestId?: string

  /**
   * The id that connects this request to the work that caused it, across services: the `X-Correlation-Id` header,
   * or the request id when there is no such header. Send it on to the services that this request calls.
   */
  readonly correlationId?: string

  /**
   * The trace context of the caller, from the `traceparent` and `tracestate` headers: the remote parent of this
   * request. With a tracer, the current server span is a different span, a child of this one. Use
   * `TraceContextAPI.active()` from `@catalyst-ts/trace-context` for the current span.
   */
  readonly traceContext?: TraceContext

  /**
   * The content type of the message.
   */
  readonly contentType?: ContentType

  /**
   * Media types the client is requesting.
   */
  readonly accept?: Accept

  /**
   * The raw body/payload of the request (if any).
   */
  readonly rawBody?: HttpRequestBody

  /**
   * The higher-level representation of the body.
   */
  readonly body?: T
}

/**
 * Parameters for creating a new HTTP API request.
 */
export interface ParseRawHttpRequestParams<Principal = SecurityPrincipal> {
  /**
   * The raw HTTP request.
   */
  readonly raw: RawHttpRequest

  /**
   * A function that matches a path to a route.
   */
  readonly matchRoute?: (path: string) => RouteMatchResult | undefined

  /**
   * A function that parses the principal from the request headers.
   */
  readonly parsePrincipal?: (headers: Record<string, string[]>) => Principal | undefined

  /**
   * Makes a new request id when the platform and the headers do not give one. The default is `crypto.randomUUID`.
   */
  readonly generateId?: () => string
}

/**
 * Parses a raw HTTP request into a parsed HTTP request.
 */
export function parseRawHttpRequest<T = unknown, Principal = SecurityPrincipal>(
  params: ParseRawHttpRequestParams<Principal>,
): Omit<HttpApiRequestType<T, Principal>, 'body'> {
  // HTTP Method
  const method = parseHttpMethod(params.raw.method)

  // URL and derived properties
  const url = new URL(params.raw.url)

  let route: string | undefined
  let path: string
  let pathParameters: Record<string, string>
  const match = params.matchRoute?.(url.pathname)
  if (match !== undefined) {
    route = match.route
    path = match.path
    pathParameters = match.parameters
  } else {
    route = undefined
    path = url.pathname
    pathParameters = {}
  }

  const queryParameters = searchParamsToRecord(url.searchParams)

  // Headers and derived properties
  const headers = parseRequestHeaders(params.raw.headers)

  const principal = params.parsePrincipal?.(headers)

  const requestId =
    params.raw.requestId ?? headerId(headers, 'x-request-id') ?? (params.generateId ?? (() => crypto.randomUUID()))()
  const correlationId = headerId(headers, 'x-correlation-id') ?? requestId

  const traceContext = parseTraceContext(headers)

  const contentTypeHeader = headers[HttpRequestHeaders.Content_Type]
  const contentType = contentTypeHeader?.length === 1 ? parseContentType(contentTypeHeader[0]) : undefined

  const acceptHeader = headers[HttpRequestHeaders.Accept]
  const accept = acceptHeader?.length > 0 ? parseAccept(acceptHeader) : undefined

  // Body
  const rawBody = params.raw.body

  return {
    method,
    url,
    route,
    path,
    pathParameters,
    queryParameters,
    headers,
    principal,
    requestId,
    correlationId,
    traceContext,
    contentType,
    accept,
    rawBody,
  }
}

/**
 * HTTP API request, wraps a raw HTTP request and provides helpful accessors.
 */
export class HttpApiRequest<T = unknown, Principal = SecurityPrincipal> implements HttpApiRequestType<T, Principal> {
  readonly method: HttpMethod
  readonly url: URL
  readonly route?: string
  readonly path: string
  readonly pathParameters: Record<string, string>
  readonly queryParameters: Record<string, string[]>
  readonly headers: Record<string, string[]>
  readonly principal?: Principal
  readonly requestId: string
  readonly correlationId: string
  readonly traceContext?: TraceContext
  readonly contentType?: ContentType
  readonly accept?: Accept
  readonly rawBody?: HttpRequestBody

  readonly #bodyParsers: BodyParserRegistry
  readonly #maxBodySize: number
  #parsed = false
  #body?: T

  /**
   * Returns the body of the request, parsed from the raw body with the body parser for the Content-Type header. The
   * body is parsed once, on the first read, so later reads return the same object.
   *
   * @throws ContentTooLargeError when the raw body is larger than the maximum body size
   * @throws UnsupportedMediaTypeError when there is no Content-Type header, or no body parser for its media type
   * @throws InvalidRequestBodyError when the body parser fails, with the error of the parser as the cause
   */
  get body(): T | undefined {
    if (this.#parsed) {
      return this.#body
    }
    if (this.rawBody === undefined) {
      return undefined
    }
    if (this.contentType === undefined) {
      throw new UnsupportedMediaTypeError(undefined)
    }
    if (isLargerThan(this.rawBody, this.#maxBodySize)) {
      throw new ContentTooLargeError(this.#maxBodySize)
    }

    const parser = this.#bodyParsers.getParser<T>(this.contentType.mediaType)
    if (parser === undefined) {
      throw new UnsupportedMediaTypeError(this.contentType.mediaType)
    }

    try {
      this.#body = parser(this.rawBody, this.contentType)
    } catch (error: unknown) {
      throw new InvalidRequestBodyError(this.contentType.mediaType, { cause: error })
    }
    this.#parsed = true
    return this.#body
  }

  constructor(request: HttpApiRequestType<T, Principal>, options?: HttpApiRequestOptions)
  constructor(params: ParseRawHttpRequestParams<Principal>, options?: HttpApiRequestOptions)
  constructor(
    requestOrParams: HttpApiRequestType<T, Principal> | ParseRawHttpRequestParams<Principal>,
    options: HttpApiRequestOptions = {},
  ) {
    this.#bodyParsers = options.bodyParsers ?? defaultBodyParsers
    this.#maxBodySize = options.maxBodySize ?? DEFAULT_MAX_BODY_SIZE
    const parsed = 'raw' in requestOrParams ? parseRawHttpRequest(requestOrParams) : requestOrParams
    this.method = parsed.method
    this.url = parsed.url
    this.route = parsed.route
    this.path = parsed.path
    this.pathParameters = parsed.pathParameters
    this.queryParameters = parsed.queryParameters
    this.headers = parsed.headers
    this.principal = parsed.principal
    this.requestId = parsed.requestId ?? crypto.randomUUID()
    this.correlationId = parsed.correlationId ?? this.requestId
    this.traceContext = parsed.traceContext
    this.contentType = parsed.contentType
    this.accept = parsed.accept
    this.rawBody = parsed.rawBody
  }

  /**
   * Returns a copy of the request with the route and path parameters of a route match, for example from a
   * dispatcher that matches the path after the request was parsed. The copy keeps the body parsers and a parsed
   * body.
   *
   * @param match - The route match
   */
  withRoute(match: RouteMatchResult): HttpApiRequest<T, Principal> {
    return this.#copy({ route: match.route, pathParameters: { ...match.parameters } })
  }

  /**
   * Returns a copy of the request with a principal, for example the principal that the HTTP handler resolved before
   * the filter chain runs. The copy keeps the body parsers and a parsed body.
   *
   * @param principal - The principal
   */
  withPrincipal(principal: Principal | undefined): HttpApiRequest<T, Principal> {
    return this.#copy({ principal })
  }

  #copy(changes: Partial<Pick<HttpApiRequestType<T, Principal>, 'route' | 'pathParameters' | 'principal'>>) {
    const copy = new HttpApiRequest<T, Principal>(
      {
        method: this.method,
        url: this.url,
        route: this.route,
        path: this.path,
        pathParameters: this.pathParameters,
        queryParameters: this.queryParameters,
        headers: this.headers,
        principal: this.principal,
        ...changes,
        requestId: this.requestId,
        correlationId: this.correlationId,
        traceContext: this.traceContext,
        contentType: this.contentType,
        accept: this.accept,
        rawBody: this.rawBody,
      },
      { bodyParsers: this.#bodyParsers, maxBodySize: this.#maxBodySize },
    )
    copy.#parsed = this.#parsed
    copy.#body = this.#body
    return copy
  }

  /**
   * Returns the header value for the given header name.
   * If multiple values are present, returns the first one.
   * Returns undefined if the header is not found.
   *
   * @param name - The header name.
   */
  getHeader(name: string): string | undefined {
    const values = this.getHeaders(name)
    return values.length > 0 ? values[0] : undefined
  }

  /**
   * Returns all header values for the given header name.
   * Always returns an array (which may be empty).
   *
   * @param name - The header name.
   */
  getHeaders(name: string): string[] {
    return this.headers[normalizeRequestHeader(name)] ?? []
  }

  /**
   * Returns the path parameter value for the given parameter name.
   * Returns undefined if the parameter is not present.
   *
   * @param name - The path parameter name.
   */
  getPathParameter(name: string): string | undefined {
    return this.pathParameters[name]
  }

  /**
   * Returns the query parameter value for the given parameter name.
   * If multiple values are present, returns the first one.
   * Returns undefined if the parameter is not present.
   *
   * @param name - The query parameter name.
   */
  getQueryParameter(name: string): string | undefined {
    const values = this.getQueryParameters(name)
    return values.length > 0 ? values[0] : undefined
  }

  /**
   * Returns all query parameter values for the given parameter name.
   * Always returns an array (which may be empty).
   * Values are URL-decoded.
   *
   * @param name - The query parameter name.
   */
  getQueryParameters(name: string): string[] {
    return this.queryParameters[name] ?? []
  }
}
