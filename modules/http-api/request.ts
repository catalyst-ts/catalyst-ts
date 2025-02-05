import type { SecurityPrincipal } from '@catalyst/security-principal'

import { type HttpMethod, parseHttpMethod } from './http_methods.ts'
import { HttpRequestHeaders, normalizeRequestHeader, parseRequestHeaders } from './http_headers.ts'
import { parseTraceContext, type TraceContext } from './otel_trace_context.ts'
import { type ContentType, parseContentType } from './request_content_type.ts'
import { type Accept, parseAccept } from './request_accept.ts'

/**
 * Limiting the types to text and smaller binary data structures.
 */
export type HttpRequestBody = string | Uint8Array

/**
 * A low-level representation of an HTTP request.
 */
export interface RawHttpRequest<Body = HttpRequestBody> {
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
  readonly body?: Body
}

export interface ParsedHttpRequest<Principal extends SecurityPrincipal = SecurityPrincipal> {
  /**
   * The HTTP method used for the request, normalized to all uppercase.
   */
  readonly method: HttpMethod

  /**
   * The full URL for the request, parsed as an URL object.
   */
  readonly url: URL

  /**
   * A map of HTTP header names to values, header names normalized to their
   * canonical form.
   */
  readonly headers: Record<string, string[]>

  /**
   * A map of query parameter names to values.
   */
  readonly queryParameters: Record<string, string[]>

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
}

/**
 * Parses the raw http request and provides helpful accessors to the request.
 */
export abstract class ApiHttpRequest<
  Body = HttpRequestBody,
  Principal extends SecurityPrincipal = SecurityPrincipal,
> implements ParsedHttpRequest<Principal> {
  readonly method: HttpMethod
  readonly url: URL
  readonly headers: Record<string, string[]>
  readonly queryParameters: Record<string, string[]>
  readonly principal?: Principal
  readonly traceContext?: TraceContext
  readonly contentType?: ContentType
  readonly accept?: Accept

  constructor(readonly raw: RawHttpRequest) {
    this.method = parseHttpMethod(raw.method)
    this.url = new URL(raw.url)
    this.headers = parseRequestHeaders(raw.headers)

    this.queryParameters = {}
    this.url.searchParams.forEach((value, name) => {
      this.queryParameters[name] ??= []
      this.queryParameters[name].push(decodeURIComponent(value))
    })

    // TODO: parse principal

    this.traceContext = parseTraceContext(this.headers)

    const contentType = this.getHeader(HttpRequestHeaders.Content_Type)
    this.contentType = contentType !== undefined ? parseContentType(contentType) : undefined

    const accept = this.getHeaders(HttpRequestHeaders.Accept)
    this.accept = accept.length > 0 ? parseAccept(accept) : undefined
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

  // abstract get resource(): string

  // abstract get pathParameters(): { [name: string]: string }

  // abstract get body(): TBody | string | Buffer | undefined

  // abstract get bodyJson(): TBody

  // abstract get bodyText(): string

  // abstract get bodyData(): Buffer

  // getPathParameter(name: string): string {
  //   const value = this.pathParameters[name]
  //   if (value !== undefined) {
  //     return value
  //   }
  //   throw new Error(`expecting a path parameter value for ${name}`)
  // }
}
