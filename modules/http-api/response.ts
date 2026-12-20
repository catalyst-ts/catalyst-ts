import { formatTraceparent, type TraceContext } from '@catalyst-ts/trace-context'
import { type ContentType, contentTypeToHeader } from './http_content_type.ts'
import { HttpResponseHeaders, normalizeResponseHeader, parseResponseHeaders } from './http_headers.ts'
import { MediaType } from './http_media_types.ts'
import { type HttpStatusCode, parseHttpStatusCode } from './http_status_code.ts'
import type { Accept, MediaRange } from './request_accept.ts'

/**
 * A response body that is all in memory: text, or binary data.
 */
export type HttpResponseBytes = string | Uint8Array

/**
 * The raw body of a response: text or binary data in memory, or a stream of bytes. A runtime sends a stream as it
 * comes, without a `Content-Length` header, when it can (Node.js, Workers, Lambda response streaming). Otherwise it
 * reads the stream first, see {@link readResponseBody}.
 */
export type HttpResponseBody = HttpResponseBytes | ReadableStream<Uint8Array>

/**
 * A function that serializes a typed object into a raw HTTP response body.
 */
export type BodySerializer = (body: unknown, contentType: ContentType) => HttpResponseBytes

/**
 * Returns true when the value is a stream of bytes (a `ReadableStream`), which a response sends as it is. It checks
 * the shape, not the class, because the stream can come from another realm or runtime.
 */
export function isResponseStream(value: unknown): value is ReadableStream<Uint8Array> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { getReader?: unknown }).getReader === 'function' &&
    typeof (value as { cancel?: unknown }).cancel === 'function'
  )
}

/**
 * Reads a response body into memory. A stream is read to its end, and its chunks are joined. Use it in a runtime that
 * cannot send a stream, for example a buffered Lambda response.
 *
 * @param maxBytes the largest stream to read; a longer stream is canceled, and the function throws
 */
export async function readResponseBody(
  body: HttpResponseBody,
  maxBytes = Number.POSITIVE_INFINITY,
): Promise<HttpResponseBytes> {
  if (!isResponseStream(body)) {
    return body
  }
  const chunks: Uint8Array[] = []
  let length = 0
  const reader = body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }
    length += value.byteLength
    if (length > maxBytes) {
      await reader.cancel()
      throw new RangeError(`The response body is larger than ${maxBytes} bytes`)
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

/**
 * A registry of body serializers, by media type, from {@link createBodySerializerRegistry}.
 */
export interface BodySerializerRegistry {
  /** Registers a body serializer for the given media types, and returns the registry. */
  register(mediaTypes: string[], serializer: BodySerializer): BodySerializerRegistry
  /** Returns the body serializer for the given media type. */
  getSerializer(mediaType: string): BodySerializer | undefined
  /**
   * Returns the media types that have a serializer, in the order they were first registered.
   * Content negotiation uses this order to break ties, so the first registered type is the default.
   */
  mediaTypes(): string[]
}

/**
 * Returns a new registry of body serializers.
 *
 * @param base - A registry to copy the serializers from, for example `defaultBodySerializers`
 * @returns The registry
 */
export function createBodySerializerRegistry(base?: BodySerializerRegistry): BodySerializerRegistry {
  const serializers = new Map<string, BodySerializer>()
  for (const mediaType of base?.mediaTypes() ?? []) {
    const serializer = base?.getSerializer(mediaType)
    if (serializer !== undefined) {
      serializers.set(mediaType, serializer)
    }
  }
  const registry: BodySerializerRegistry = {
    register(mediaTypes: string[], serializer: BodySerializer): BodySerializerRegistry {
      for (const mediaType of mediaTypes) {
        serializers.set(mediaType, serializer)
      }
      return registry
    },
    getSerializer: (mediaType: string) => serializers.get(mediaType),
    mediaTypes: () => [...serializers.keys()],
  }
  return registry
}

/**
 * Thrown when a response cannot be produced in any media type that the request's Accept header allows.
 * Map it to `406 Not Acceptable`.
 */
export class NotAcceptableError extends Error {
  readonly statusCode = 406
  /** The media types the server could have produced. */
  readonly supported: readonly string[]

  constructor(supported: readonly string[], options?: ErrorOptions) {
    super(
      `None of the media types in the Accept header can be produced (supported: ${supported.map((type) => `'${type}'`).join(', ')})`,
      options,
    )
    this.name = 'NotAcceptableError'
    this.supported = supported
  }
}

/**
 * Returns the most specific media range in `accept` that matches `mediaType`
 * (an exact `type/subtype`, then a `type/*` wildcard, then the any-type wildcard), or undefined if no range matches.
 * See RFC 9110 Section 12.5.1.
 */
function matchMediaRange(accept: Accept, mediaType: string): MediaRange | undefined {
  const target = mediaType.toLowerCase()
  const slash = target.indexOf('/')
  const type = target.slice(0, slash)
  let best: MediaRange | undefined
  let bestSpecificity = -1
  // Ranges are sorted by descending quality, so for equal specificity the first one has the highest quality.
  for (const range of accept.mediaRanges) {
    const candidate = range.mediaType.toLowerCase()
    const specificity = candidate === target ? 2 : candidate === `${type}/*` ? 1 : candidate === '*/*' ? 0 : -1
    if (specificity > bestSpecificity) {
      best = range
      bestSpecificity = specificity
    }
  }
  return best
}

/**
 * Returns the quality that `accept` gives to `mediaType`. 0 means not acceptable.
 */
function acceptQuality(accept: Accept, mediaType: string): number {
  return matchMediaRange(accept, mediaType)?.quality ?? 0
}

/**
 * The default body serializers, for JSON and binary bodies. A response uses them when it has no registry of its own.
 * A serializer registered here affects every response in the process: to add a serializer for some responses only,
 * give those responses their own registry, for example `createBodySerializerRegistry(defaultBodySerializers)`.
 */
export const defaultBodySerializers: BodySerializerRegistry = createBodySerializerRegistry()

/**
 * Register a body serializer for the JSON media type.
 */
defaultBodySerializers.register([MediaType.Json], (body, _contentType) => {
  // JSON.stringify without an indent is already compact. Do not strip whitespace: it is part of string values.
  return JSON.stringify(body)
})

/**
 * Register a body serializer for binary data.
 */
defaultBodySerializers.register([MediaType.Binary], (body, _contentType) => {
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
   * The trace context of the span that handled the request. When it is set, the response gets a `traceresponse`
   * header (W3C Trace Context Level 2), so the client can find the server span. `traceparent` and `tracestate` are
   * request headers only.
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
   * The higher-level representation of the body. A `ReadableStream` of bytes is not serialized: it becomes the raw
   * body as it is, with no `Content-Length`, and its content type is `application/octet-stream` unless you give one
   * (for example `text/event-stream`).
   */
  readonly body?: T
}

const STREAM_CONTENT_TYPE: ContentType = { contentType: MediaType.Binary, mediaType: MediaType.Binary, parameters: {} }

/**
 * Details about a response for the audit record only, for example the ids of the records that were changed or the
 * reason for a refusal. They are never sent to the client and are not in the enumerable fields of the response,
 * so a logger that writes the response does not write them. Read them with `getAuditDetail()`.
 */
export type AuditDetail = Readonly<Record<string, unknown>>

export type HttpApiResponseInput<T = unknown> = Omit<HttpApiResponseType<T>, 'rawBody'> & {
  readonly accept?: Accept
  readonly auditDetail?: AuditDetail
}

export interface HttpApiResponseParams<T = unknown> {
  readonly response: HttpApiResponseInput<T>
  readonly serializer?: BodySerializer
  /**
   * The body serializers. The default is `defaultBodySerializers`.
   */
  readonly serializers?: BodySerializerRegistry
}

/**
 * Options for building a response.
 */
export interface HttpApiResponseOptions {
  /**
   * The body serializers, which also give the media types for content negotiation. The default is
   * `defaultBodySerializers`.
   */
  readonly serializers?: BodySerializerRegistry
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
  #auditDetail?: AuditDetail

  static of(params: HttpApiResponseInput, options: HttpApiResponseOptions = {}): HttpApiResponse {
    const serializers = options.serializers ?? defaultBodySerializers
    const accept = 'accept' in params ? params.accept : undefined
    const statusCode = params.statusCode
    const headers = params.headers
    const traceContext = params.traceContext
    const body = 'body' in params ? params.body : undefined
    let contentType = 'contentType' in params ? params.contentType : undefined
    let serializer: BodySerializer | undefined
    if (isResponseStream(body) && contentType === undefined) {
      contentType = STREAM_CONTENT_TYPE
    }

    // An Accept header with no media ranges is the same as no Accept header: any type is acceptable.
    if (body !== undefined && accept !== undefined && accept.mediaRanges.length > 0) {
      if (contentType !== undefined) {
        // The caller chose the content type. Check that the client accepts it, by its full or normalized type.
        if (
          acceptQuality(accept, contentType.contentType) === 0 &&
          acceptQuality(accept, contentType.mediaType) === 0
        ) {
          throw new NotAcceptableError([contentType.contentType])
        }
      } else {
        // Choose the registered media type with the highest quality. Ties go to the first registered type.
        let chosen: { mediaType: string; quality: number; range: MediaRange } | undefined
        for (const mediaType of serializers.mediaTypes()) {
          const range = matchMediaRange(accept, mediaType)
          if (range !== undefined && range.quality > 0 && (chosen === undefined || range.quality > chosen.quality)) {
            chosen = { mediaType, quality: range.quality, range }
          }
        }
        if (chosen === undefined) {
          throw new NotAcceptableError(serializers.mediaTypes())
        }
        serializer = serializers.getSerializer(chosen.mediaType)
        contentType = {
          contentType: chosen.mediaType,
          mediaType: chosen.mediaType,
          // Parameters only apply when the range names this exact type, not a wildcard.
          parameters: chosen.range.mediaType.toLowerCase() === chosen.mediaType ? chosen.range.parameters : {},
        }
      }
    }

    return new HttpApiResponse({
      response: {
        statusCode,
        headers,
        traceContext,
        body,
        contentType,
        auditDetail: params.auditDetail,
      },
      serializer,
      serializers,
    })
  }

  constructor(params: HttpApiResponseParams<T>) {
    const response = params.response

    this.statusCode = parseHttpStatusCode(response.statusCode)
    this.headers = parseResponseHeaders(response.headers)
    if (response.auditDetail !== undefined) {
      this.#auditDetail = Object.freeze({ ...response.auditDetail })
    }

    if (response.traceContext !== undefined) {
      this.traceContext = response.traceContext
      this.headers.traceresponse = [formatTraceparent(response.traceContext)]
    }

    // A body without a content type is serialized as JSON, and a stream is sent as binary data. Compute the content
    // type once: it is readonly.
    const stream = isResponseStream(response.body)
    const contentType: ContentType | undefined =
      response.contentType ??
      (stream
        ? STREAM_CONTENT_TYPE
        : response.body !== undefined
          ? { contentType: MediaType.Json, mediaType: MediaType.Json, parameters: {} }
          : undefined)

    if (contentType !== undefined) {
      this.contentType = contentType
      this.headers[HttpResponseHeaders.Content_Type] = [contentTypeToHeader(contentType)]
    }

    if (stream) {
      // A stream is sent as it is: it has no serializer, and its length is not known
      this.body = response.body
      this.rawBody = response.body
    } else if (response.body !== undefined && contentType !== undefined) {
      this.body = response.body

      const serializer =
        params.serializer ?? (params.serializers ?? defaultBodySerializers).getSerializer(contentType.mediaType)
      if (serializer === undefined) {
        throw new Error(`No serializer found for content type: '${contentType.mediaType}'`)
      }

      const rawBody = serializer(response.body, contentType)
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
  /**
   * Returns the audit detail of the response. See {@link AuditDetail}.
   */
  getAuditDetail(): AuditDetail | undefined {
    return this.#auditDetail
  }

  /**
   * Adds to the audit detail of the response, for example in a filter. Later values replace earlier values with the
   * same name.
   */
  addAuditDetail(detail: AuditDetail): void {
    this.#auditDetail = Object.freeze({ ...this.#auditDetail, ...detail })
  }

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
