import { type ContentType, parseContentType } from './http_content_type.ts'
import { HttpRequestHeaders, normalizeRequestHeader, parseRequestHeaders } from './http_headers.ts'
import { MediaType } from './http_media_types.ts'
import { type HttpMethod, parseHttpMethod } from './http_methods.ts'
import { parseTraceContext, type TraceContext } from './otel_trace_context.ts'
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
 * A registry of body parsers.
 */
export class BodyParserRegistry {
  private parsers: Record<string, BodyParser> = {}

  /**
   * Register a body parser for the given media types.
   */
  register(mediaTypes: string[], parser: BodyParser) {
    for (const mediaType of mediaTypes) {
      this.parsers[mediaType] = parser
    }
  }

  /**
   * Get the body parser for the given media type.
   */
  getParser<T = unknown>(mediaType: string): BodyParser<T> | undefined {
    return this.parsers[mediaType] as BodyParser<T> | undefined
  }
}

/**
 * A registry of body parsers.
 */
export const BodyParser: BodyParserRegistry = new BodyParserRegistry()

/**
 * Register body parsers for the default media types.
 */
BodyParser.register([MediaType.Json], (body, _contentType) => {
  if (typeof body !== 'string') {
    throw new Error('Unable to parse a non-string request body.')
  }
  return JSON.parse(body)
})

/**
 * Register a body parser for the form-urlencoded media type. The body has the same shape as
 * `queryParameters`: each name maps to all of its values, in order.
 */
BodyParser.register([MediaType.FormUrlEncoded], (body, _contentType) => {
  if (typeof body !== 'string') {
    throw new Error('Unable to parse a non-string request body.')
  }
  return searchParamsToRecord(new URLSearchParams(body))
})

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
}

/**
 * A parsed HTTP request.
 */
export interface HttpApiRequestType<T = unknown, Principal = unknown> {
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
   * The trace context of the message.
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
export interface ParseRawHttpRequestParams<Principal = unknown> {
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
}

/**
 * Parses a raw HTTP request into a parsed HTTP request.
 */
export function parseRawHttpRequest<T = unknown, Principal = unknown>(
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
    traceContext,
    contentType,
    accept,
    rawBody,
  }
}

/**
 * HTTP API request, wraps a raw HTTP request and provides helpful accessors.
 */
export class HttpApiRequest<T = unknown, Principal = unknown> implements HttpApiRequestType<T, Principal> {
  readonly method: HttpMethod
  readonly url: URL
  readonly route?: string
  readonly path: string
  readonly pathParameters: Record<string, string>
  readonly queryParameters: Record<string, string[]>
  readonly headers: Record<string, string[]>
  readonly principal?: Principal
  readonly traceContext?: TraceContext
  readonly contentType?: ContentType
  readonly accept?: Accept
  readonly rawBody?: HttpRequestBody

  /**
   * Returns the body of the request as a JSON object, parsed from the raw
   * body, using the registered body parser for the Content-Type header.
   */
  get body(): T | undefined {
    if (this.rawBody === undefined) {
      return undefined
    }
    if (this.contentType === undefined) {
      throw new Error('Unable to parse request body without a Content-Type header.')
    }

    const parser = BodyParser.getParser<T>(this.contentType.mediaType)
    if (parser === undefined) {
      throw new Error(`No body parser registered for media type: ${this.contentType.mediaType}`)
    }

    return parser(this.rawBody, this.contentType)
  }

  constructor(request: HttpApiRequestType<T, Principal>)
  constructor(params: ParseRawHttpRequestParams<Principal>)
  constructor(requestOrParams: HttpApiRequestType<T, Principal> | ParseRawHttpRequestParams<Principal>) {
    const parsed = 'raw' in requestOrParams ? parseRawHttpRequest(requestOrParams) : requestOrParams
    this.method = parsed.method
    this.url = parsed.url
    this.route = parsed.route
    this.path = parsed.path
    this.pathParameters = parsed.pathParameters
    this.queryParameters = parsed.queryParameters
    this.headers = parsed.headers
    this.principal = parsed.principal
    this.traceContext = parsed.traceContext
    this.contentType = parsed.contentType
    this.accept = parsed.accept
    this.rawBody = parsed.rawBody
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
