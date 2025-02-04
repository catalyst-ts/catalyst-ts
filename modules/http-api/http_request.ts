import type { SecurityPrincipal } from '@catalyst/security-principal'

import { parseTraceContext, type TraceContext } from './trace_context.ts'
import { normalizeRequestHeader, parseRequestHeaders } from './http_headers.ts'
import { HttpRequestHeaders } from './http_headers.ts'
import { type HttpMethod, parseHttpMethod } from './http_method.ts'
import { parseContentType } from './content_type.ts'
import { type Accept, parseAccept } from './accept.ts'
import type { ContentType } from './content_type.ts'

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
  readonly headers: Record<string, string | string[]>

  /**
   * The raw body/payload of the request (if any).
   */
  readonly body?: Body
}

/**
 * Parses the raw http request and provides helpful accessors to the request.
 */
export class HttpApiRequest<Body = HttpRequestBody> {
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
  readonly headers: Record<string, string | string[]>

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

  constructor(readonly raw: RawHttpRequest) {
    this.method = parseHttpMethod(raw.method)
    this.url = new URL(raw.url)
    this.headers = parseRequestHeaders(raw.headers)

    this.traceContext = parseTraceContext(this.headers)

    const contentType = this.getHeaderValue(HttpRequestHeaders.Content_Type)
    this.contentType = contentType !== undefined ? parseContentType(contentType) : undefined

    const accept = this.getHeaderValue(HttpRequestHeaders.Accept)
    this.accept = accept !== undefined ? parseAccept(accept) : undefined
  }

  /**
   * Reads the header as a single value, multiple values will be separated
   * with new lines. If the header is not present it will return undefined.
   *
   * @param name
   * @returns
   */
  getHeaderValue(name: string): string | undefined {
    const value = this.headers[normalizeRequestHeader(name)]
    if (Array.isArray(value)) {
      return value.join('\n')
    }
    return value
  }

  /**
   * Reads the header as multiple values, single values will be returned
   * as an array with single item. If the header is not present it will
   * return undefined.
   *
   * @param name
   * @returns
   */
  getHeaderValues(name: string): string[] | undefined {
    const values = this.headers[normalizeRequestHeader(name)]
    if (typeof values === 'string') {
      return [values]
    }
    return values
  }

  /**
   * Parsed security principal
   */
  get principal(): SecurityPrincipal {
    return null as any
  }

  abstract get resource(): string

  abstract get pathParameters(): { [name: string]: string }

  abstract get queryParameters(): { [name: string]: string[] }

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

  // getQueryParameter(name: string): string {
  //   const values = this.queryParameters[name]
  //   if (values !== undefined && values.length === 1) {
  //     return values[0]
  //   }
  //   throw new Error(`expecting exactly one query parameter value for ${name}`)
  // }

  // getAllQueryParameters(name: string): string[] {
  //   const values = this.queryParameters[name]
  //   if (values !== undefined && values.length > 0) {
  //     return values
  //   }
  //   throw new Error(`expecting at least one query parameter value for ${name}`)
  // }
}
