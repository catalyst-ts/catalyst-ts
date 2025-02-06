import type { TraceContext } from './otel_trace_context.ts'
import type { ContentType } from './http_content_type.ts'
import { normalizeResponseHeader } from './http_headers.ts'
import type { Accept } from './request_accept.ts'
import { type HttpStatusCode, parseHttpStatusCode } from './http_status_code.ts'
import { parseResponseHeaders } from './http_headers.ts'
import { parseTraceContext } from './otel_trace_context.ts'
import { HttpResponseHeaders } from './http_headers.ts'
import { parseContentType } from './http_content_type.ts'
import { MediaType } from './http_media_types.ts'
import { BodyParser } from './request.ts'

/**
 * Limiting the types to text and smaller binary data structures.
 */
export type HttpResponseBody = string | Uint8Array

/**
 * A function that serializes a typed object into a raw HTTP response body.
 */
export type BodySerializer<T = unknown, Body = HttpResponseBody> = (
  body: T,
  contentType: ContentType,
) => Body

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
  getSerializer<T = unknown, Body = HttpResponseBody>(
    mediaType: string,
  ): BodySerializer<T, Body> | undefined {
    return this.serializers[mediaType] as BodySerializer<T, Body> | undefined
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
  return JSON.stringify(body)
})

/**
 * A low-level representation of an HTTP response.
 * - Headers can hold multiple values for each key.
 */
export interface RawHttpResponse<Body = HttpResponseBody> {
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
  readonly body?: Body
}

/**
 * The length of the body in bytes.
 */
export type ContentLength = number

/**
 * A high-level representation of an HTTP response.
 */
export interface HttpApiResponseType<Body = HttpResponseBody> {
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
  traceContext?: TraceContext

  /**
   * The content type of the message.
   */
  contentType?: ContentType

  /**
   * The length of the body in bytes.
   */
  contentLength?: ContentLength

  /**
   * The raw body/payload of the response (if any).
   */
  body?: Body
}

/**
 * Parameters for parsing a raw HTTP response.
 */
export interface ParseRawHttpResponseParams<Body = HttpResponseBody> {
  readonly raw: RawHttpResponse<Body>
}

/**
 * Parse a raw HTTP response into a high-level HTTP API response.
 */
export function parseRawHttpResponse<Body = HttpResponseBody>(
  params: ParseRawHttpResponseParams<Body>,
): HttpApiResponseType<Body> {
  const statusCode = parseHttpStatusCode(params.raw.statusCode)

  const headers = parseResponseHeaders(params.raw.headers)

  const traceContext = parseTraceContext(headers)

  const contentTypeHeader = headers[HttpResponseHeaders.Content_Type]
  const contentType = contentTypeHeader?.length === 1 ? parseContentType(contentTypeHeader[0]) : undefined

  const contentLengthHeader = headers[HttpResponseHeaders.Content_Length]
  const contentLength = contentLengthHeader?.length === 1 ? parseInt(contentLengthHeader[0]) : undefined

  const body = params.raw.body

  return {
    statusCode,
    headers,
    traceContext,
    contentType,
    contentLength,
    body,
  }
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

/**
 * A high-level representation of an HTTP response.
 */
export class HttpApiResponse<Body = HttpResponseBody> implements HttpApiResponseType<Body> {
  readonly statusCode: HttpStatusCode
  readonly headers: Record<string, string[]>

  get traceContext(): TraceContext | undefined {
    throw new Error('Not implemented')
  }

  set traceContext(value: TraceContext | undefined) {
    throw new Error('Not implemented')
  }

  get contentType(): ContentType | undefined {
    const contentTypeHeader = this.headers[HttpResponseHeaders.Content_Type]
    return contentTypeHeader?.length === 1 ? parseContentType(contentTypeHeader[0]) : undefined
  }

  set contentType(value: ContentType | undefined) {
    if (value === undefined) {
      delete this.headers[HttpResponseHeaders.Content_Type]
    } else {
      // TODO: add
      this.headers[HttpResponseHeaders.Content_Type] = [value.toString()]
    }
  }

  get contentLength(): ContentLength | undefined {
    const contentLengthHeader = this.headers[HttpResponseHeaders.Content_Length]
    return contentLengthHeader?.length === 1 ? parseInt(contentLengthHeader[0]) : undefined
  }

  set contentLength(value: ContentLength | undefined) {
    if (value === undefined) {
      delete this.headers[HttpResponseHeaders.Content_Length]
    } else {
      this.headers[HttpResponseHeaders.Content_Length] = [value.toString()]
    }
  }

  body?: Body

  static of<Body = HttpResponseBody>(params: HttpResponseNoContentParams): HttpApiResponse<Body>
  static of<Body = HttpResponseBody>(params: HttpResponseWithAcceptParams): HttpApiResponse<Body>
  static of<Body = HttpResponseBody>(params: HttpResponseWithContentTypeParams): HttpApiResponse<Body>
  static of<Body = HttpResponseBody>(
    params: HttpResponseNoContentParams | HttpResponseWithAcceptParams | HttpResponseWithContentTypeParams,
  ): HttpApiResponse<Body> {
    if ('accept' in params) {
      let contentType: ContentType | undefined = undefined
      let serializer: BodySerializer | undefined
      for (const mediaRange of params.accept.mediaRanges) {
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

      const response = new HttpApiResponse({
        statusCode: params.statusCode,
        headers: params.headers,
        traceContext: params.traceContext,
        body: serializer(params.body as any, params.accept as any),
      })
      response.setBody(params.body, contentType)
      return response as HttpApiResponse<Body>
    } else if ('contentType' in params) {
      const serializer = BodySerializer.getSerializer(params.contentType.mediaType)

      if (serializer === undefined) {
        throw new Error('No serializer found for media ranges in accept request header')
      }

      const response = new HttpApiResponse({
        statusCode: params.statusCode,
        headers: params.headers,
        traceContext: params.traceContext,
        body: serializer(params.body as any, params.contentType),
      })
      response.setBody(params.body, params.contentType)
      return response as HttpApiResponse<Body>
    } else {
      const response = new HttpApiResponse({
        statusCode: params.statusCode,
        headers: params.headers,
        traceContext: params.traceContext,
      })
      return response as HttpApiResponse<Body>
    }
  }

  constructor(response: HttpApiResponseType<Body>)
  constructor(params: ParseRawHttpResponseParams<Body>)
  constructor(responseOrParams: HttpApiResponseType<Body> | ParseRawHttpResponseParams<Body>) {
    const parsed = 'raw' in responseOrParams ? parseRawHttpResponse(responseOrParams) : responseOrParams
    this.statusCode = parsed.statusCode
    this.headers = parsed.headers
    this.traceContext = parsed.traceContext
    this.contentType = parsed.contentType
    this.contentLength = parsed.contentLength
    this.body = parsed.body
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

  /**
   * Set the body of the response, serializing the body to the appropriate
   * format based on the Content-Type header already set on the response.
   *
   * @param body - The body to set.
   * @param contentType - The content type to use for serialization.
   */
  setBody<T = unknown>(body: T, contentType?: ContentType): void {
    if (body === undefined) {
      this.body = undefined
      this.contentType = undefined
      this.contentLength = undefined
      return
    }
    const _contentType = contentType ?? this.contentType
    if (_contentType === undefined) {
      throw new Error(
        'Unable to serialize response body without a Content-Type header.',
      )
    }

    const serializer = BodySerializer.getSerializer<T, Body>(_contentType!.mediaType)
    if (serializer === undefined) {
      throw new Error(`No serializer found for content type: ${_contentType!.mediaType}`)
    }

    this.body = serializer!(body, _contentType!)
    this.contentType = _contentType
    this.contentLength = typeof this.body === 'string'
      ? new TextEncoder().encode(this.body).length
      : this.body?.byteLength
  }

  /**
   * Returns the body of the response as a JSON object, parsed from the raw
   * body, using the registered body parser for the Content-Type header.
   */
  getBody<T = unknown>(): T {
    const body = this.body
    if (body === undefined) {
      throw new Error('Unable to parse an empty request body.')
    }
    const contentType = this.contentType
    if (contentType === undefined) {
      throw new Error(
        'Unable to parse response body without a Content-Type header.',
      )
    }

    const parser = BodyParser.getParser<T, Body>(contentType!.mediaType)
    if (parser === undefined) {
      throw new Error(`No body parser registered for media type: ${contentType!.mediaType}`)
    }

    return parser!(body!, contentType!)
  }
}
