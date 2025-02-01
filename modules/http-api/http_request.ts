import type { SecurityPrincipal } from '@catalyst/security-principal'

import { parseTraceContext, type TraceContext } from './trace_context.ts'
import { normalizeRequestHeader } from './http_headers.ts'
import { HttpRequestHeaders } from './http_headers.ts'

export type HttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE' | 'CONNECT' | 'OPTIONS' | 'TRACE' | 'PATCH'

export const HttpMethod = {
  Get: 'GET',
  Head: 'HEAD',
  Post: 'POST',
  Put: 'PUT',
  Delete: 'DELETE',
  Connect: 'CONNECT',
  Options: 'OPTIONS',
  Trace: 'TRACE',
  Patch: 'PATCH',
}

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
  readonly method: HttpMethod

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
export class HttpApiRequest {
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
  get traceContext(): TraceContext | undefined {
    return parseTraceContext(this.headers)
  }

  /**
   * The base content type.
   *
   * All of the parameters and specialized types are dropped, the following will all
   * be normalized to `application/json`:
   * - application/json; profile=https://example.com/user-schema; encoding=utf-8;
   * - application/vnd.example.user+json
   * - application/hal+json
   */
  get contentType(): string | undefined {
    let value = this.getHeaderValue(HttpRequestHeaders.Content_Type)
    if (value === undefined) {
      return undefined
    }
    const idx = value.indexOf(';')
    if (idx > -1) {
      value = value.substring(0, idx)
    }
    return value
  }

  /**
   * If a profile attribute is provided on the content type header it is
   * used as the schema location.
   */
  get schemaLocation(): string | undefined {
    const value = this.getHeaderValue(HttpRequestHeaders.Content_Type)
    if (value === undefined) {
      return undefined
    }
    const parts = value.split(/\; */)
    for (const part of parts) {
      const [key, value] = part.split('=')
      if (key === 'profile') {
        return value
      }
    }
    return undefined
  }

  /**
   * Returns the specialized schema id:
   * application/vnd.example.user+json; version=2
   *
   * will return `vnd.example.user`
   */
  get schemaId(): string {
    return ''
  }

  /**
   * Will return the version if specified as a parameter to the content type header.
   */
  get schemaVersion(): string {
    return ''
  }

  /**
   * The content type the client will accept.
   */
  get accept(): string | undefined {
    return this.getHeaderValue(HttpRequestHeaders.Accept)
  }

  /**
   * Parsed security principal
   */
  get principal(): SecurityPrincipal {
    return null as any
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

  abstract get resource(): string

  abstract get pathParameters(): { [name: string]: string }

  abstract get queryParameters(): { [name: string]: string[] }

  constructor(readonly raw: RawHttpRequest) {
    // Ensure the incoming values are formatted as expected.
    this.method = raw.method.toUpperCase() as HttpMethod

    // Requires the full, and a valid URL otherwise this will fail.
    this.url = new URL(raw.url)

    // Ensure the header names are formatted as expected
    this.headers = Object.assign(
      {},
      ...Object.entries(raw.headers).map(([header, value]) => ({
        [normalizeRequestHeader(header)]: value,
      })),
    )
  }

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
