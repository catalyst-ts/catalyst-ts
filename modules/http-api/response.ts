import type { TraceContext } from './otel_trace_context.ts'
import type { ContentType } from './http_content_type.ts'
import { normalizeResponseHeader } from './http_headers.ts'
import type { Accept } from './request_accept.ts'
import { type HttpStatusCode, parseHttpStatusCode } from './http_status_code.ts'
import { parseResponseHeaders } from './http_headers.ts'
import { traceContextToHeaders } from './otel_trace_context.ts'
import { HttpResponseHeaders } from './http_headers.ts'
import { contentTypeToHeader } from './http_content_type.ts'
import { MediaType } from './http_media_types.ts'

/**
 * Limiting the types to text and smaller binary data structures.
 */
export type HttpResponseBody = string | Uint8Array

/**
 * A function that serializes a typed object into a raw HTTP response body.
 */
export type BodySerializer = (
  body: unknown,
  contentType: ContentType,
) => HttpResponseBody

/**
 * A registry of body serializers.
 */
export class BodySerializerRegistry {
  private serializers: Record<string, BodySerializer> = {}

  /**
   * Register a body serializer for the given media types.
   */
  register(mediaTypes: string[], serializer: BodySerializer) {
    for (const mediaType of mediaTypes) {
      this.serializers[mediaType] = serializer
    }
  }

  /**
   * Get the body serializer for the given media type.
   */
  getSerializer(
    mediaType: string,
  ): BodySerializer | undefined {
    return this.serializers[mediaType] as BodySerializer | undefined
  }
}

/**
 * A registry of body serializers.
 */
export const BodySerializer: BodySerializerRegistry = new BodySerializerRegistry()

/**
 * Register a body serializer for the JSON media type.
 */
BodySerializer.register([MediaType.Json], (body, _contentType) => {
  // Use the most compact JSON stringification possible
  return JSON.stringify(body, null, 0).replace(/\s/g, '')
})

/**
 * Register a body serializer for binary data.
 */
BodySerializer.register([MediaType.Binary], (body, _contentType) => {
  if (body instanceof Uint8Array) {
    return body
  }
  throw new Error('Binary content type requires Uint8Array body')
})

/**
 * A low-level representation of an HTTP response.
 * - Headers can hold multiple values for each key.
 */
export interface RawHttpResponse {
  /**
   * The numeric HTTP status code for the response (e.g. 200, 404, 500, etc.)
   */
  readonly statusCode: number

  /**
   * A map of HTTP header names to values.
   * Like the request, each header can have multiple values.
   */
  readonly headers: Record<string, string[]>

  /**
   * The raw body/payload of the response (if any).
   */
  readonly rawBody?: HttpResponseBody
}

/**
 * A high-level representation of an HTTP response.
 */
export interface HttpApiResponseType<T = unknown> {
  /**
   * The numeric HTTP status code for the response (e.g. 200, 404, 500, etc.)
   */
  readonly statusCode: HttpStatusCode

  /**
   * A map of HTTP header names to values.
   * Like the request, each header can have multiple values.
   */
  readonly headers: Record<string, string[]>

  /**
   * The trace context of the message.
   */
  readonly traceContext?: TraceContext

  /**
   * The content type of the message.
   */
  readonly contentType?: ContentType

  /**
   * The raw body/payload of the response (if any).
   */
  readonly rawBody?: HttpResponseBody

  /**
   * The higher-level representation of the body.
   */
  readonly body?: T
}

interface HttpResponseNoContentParams {
  readonly statusCode: HttpStatusCode
  readonly headers: Record<string, string[]>
  readonly traceContext?: TraceContext
}

interface HttpResponseWithAcceptParams<T = unknown> {
  readonly statusCode: HttpStatusCode
  readonly headers: Record<string, string[]>
  readonly traceContext?: TraceContext
  readonly accept: Accept
  readonly body: T
}

interface HttpResponseWithContentTypeParams<T = unknown> {
  readonly statusCode: HttpStatusCode
  readonly headers: Record<string, string[]>
  readonly traceContext?: TraceContext
  readonly contentType: ContentType
  readonly body: T
}

export interface HttpResponseParams<T = unknown> {
  readonly response: Omit<HttpApiResponseType<T>, 'rawBody'>
  readonly serializer?: BodySerializer
}

/**
 * A high-level representation of an HTTP response.
 */
export class HttpApiResponse<T = unknown> implements HttpApiResponseType<T> {
  readonly statusCode: HttpStatusCode
  readonly headers: Record<string, string[]>
  readonly traceContext?: TraceContext
  readonly contentType?: ContentType
  readonly rawBody?: HttpResponseBody
  readonly body?: T

  static of<T = unknown>(params: HttpResponseNoContentParams): HttpApiResponse<T>
  static of<T = unknown>(params: HttpResponseWithAcceptParams<T>): HttpApiResponse<T>
  static of<T = unknown>(params: HttpResponseWithContentTypeParams<T>): HttpApiResponse<T>
  static of(
    params: HttpResponseNoContentParams | HttpResponseWithAcceptParams | HttpResponseWithContentTypeParams,
  ): HttpApiResponse {
    const statusCode = params.statusCode
    const headers = params.headers
    const traceContext = params.traceContext
    const body = 'body' in params ? params.body : undefined
    const contentType = 'contentType' in params ? params.contentType : undefined
    const accept = 'accept' in params ? params.accept : undefined
    let serializer: BodySerializer | undefined = undefined

    if (body !== undefined && accept !== undefined) {
      let contentType: ContentType | undefined = undefined
      let serializer: BodySerializer | undefined

      for (const mediaRange of accept.mediaRanges) {
        contentType = {
          contentType: mediaRange.mediaType,
          mediaType: mediaRange.mediaType,
          parameters: {},
        }
        serializer = BodySerializer.getSerializer(mediaRange.mediaType)
        if (contentType !== undefined && serializer !== undefined) {
          break
        }
      }
      if (serializer === undefined) {
        throw new Error('No serializer found for media ranges in accept request header')
      }
    }

    return new HttpApiResponse({
      response: {
        statusCode,
        headers,
        traceContext,
        body,
        contentType,
      },
      serializer,
    })
  }

  constructor(params: HttpResponseParams<T>) {
    const response = params.response

    this.statusCode = parseHttpStatusCode(response.statusCode)
    this.headers = parseResponseHeaders(response.headers)

    if (response.traceContext !== undefined) {
      this.traceContext = response.traceContext
      const traceHeaders = traceContextToHeaders(response.traceContext)
      for (const [key, value] of Object.entries(traceHeaders)) {
        this.headers[key] = [value]
      }
    }

    if (response.contentType !== undefined) {
      this.contentType = response.contentType
      this.headers[HttpResponseHeaders.Content_Type] = [contentTypeToHeader(response.contentType)]
    }

    if (response.body !== undefined) {
      this.body = response.body

      const mediaType = this.contentType?.mediaType ?? MediaType.Json
      const serializer = params.serializer ?? BodySerializer.getSerializer(mediaType)
      if (serializer === undefined) {
        throw new Error(`No serializer found for content type: ${mediaType}`)
      }

      if (this.contentType === undefined) {
        this.contentType = {
          contentType: mediaType,
          mediaType: mediaType,
          parameters: {},
        }
      }
      this.headers[HttpResponseHeaders.Content_Type] = [contentTypeToHeader(this.contentType)]

      const rawBody = serializer(response.body, this.contentType)
      this.rawBody = rawBody

      const contentLength = typeof rawBody === 'string' ? new TextEncoder().encode(rawBody).length : rawBody.byteLength
      this.headers[HttpResponseHeaders.Content_Length] = [contentLength.toString()]
    }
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
   * Set a header value, replacing any existing values.
   */
  setHeader(name: string, value: string): void {
    this.headers[normalizeResponseHeader(name)] = [value]
  }

  /**
   * Returns all header values for the given header name.
   * Always returns an array (which may be empty).
   *
   * @param name - The header name.
   */
  getHeaders(name: string): string[] {
    return this.headers[normalizeResponseHeader(name)] ?? []
  }

  /**
   * Append a header value. Make sure to only call this method if the header
   * supports multiple values (i.e. Cookies).
   *
   * @param name
   * @param value
   */
  appendHeader(name: string, value: string): void {
    const normalizedName = normalizeResponseHeader(name)
    this.headers[normalizedName] ??= []
    this.headers[normalizedName].push(value)
  }
}
