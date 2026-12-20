import type { TraceContext } from '@catalyst-ts/trace-context'
import { describe, expect, it } from 'vitest'
import { HttpResponseHeaders } from './http_headers.ts'
import { MediaType } from './http_media_types.ts'
import { HttpStatusCode } from './http_status_code.ts'
import { parseAccept } from './request_accept.ts'
import {
  createBodySerializerRegistry,
  defaultBodySerializers,
  HttpApiResponse,
  type HttpApiResponseInput,
  NotAcceptableError,
} from './response.ts'

describe('HttpApiResponse', () => {
  describe('Basic Response Creation', () => {
    it('should create response with no content', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.NoContent,
        headers: {},
      })

      expect(response.statusCode).toBe(HttpStatusCode.NoContent)
      expect(response.body).toBeUndefined()
      expect(response.contentType).toBeUndefined()
      expect(response.getHeader(HttpResponseHeaders.Content_Length)).toBeUndefined()
    })

    it('should create response with simple content type', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        contentType: {
          contentType: MediaType.Json,
          mediaType: MediaType.Json,
          parameters: {},
        },
        body: { key: 'value' },
      })

      expect(response.statusCode).toBe(HttpStatusCode.Ok)
      expect(response.contentType?.mediaType).toBe(MediaType.Json)
      expect(response.body).toEqual({ key: 'value' })
      expect(response.getHeader(HttpResponseHeaders.Content_Type)).toBe('application/json')
      expect(response.getHeader(HttpResponseHeaders.Content_Length)).toBe('15')
    })

    it('should create response with existing headers', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {
          'X-Custom-Header': ['custom-value'],
          'X-Multi-Value': ['value1', 'value2'],
        },
      })

      expect(response.getHeader('X-Custom-Header')).toBe('custom-value')
      expect(response.getHeaders('X-Multi-Value')).toEqual(['value1', 'value2'])
    })

    it('should default to JSON serialization when no content type is specified', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        body: { key: 'value' },
      })

      expect(response.contentType?.mediaType).toBe(MediaType.Json)
      expect(response.getHeader(HttpResponseHeaders.Content_Type)).toBe('application/json')
      expect(response.rawBody).toBe('{"key":"value"}')
    })
  })

  describe('Content Type Handling', () => {
    it('should handle vendor content type', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        contentType: {
          contentType: 'application/vnd.example.user+json',
          mediaType: MediaType.Json,
          vendorType: 'example.user',
          parameters: { version: '2' },
        },
        body: { id: '123', name: 'Test User' },
      })

      expect(response.contentType?.mediaType).toBe(MediaType.Json)
      expect(response.contentType?.vendorType).toBe('example.user')
      expect(response.getHeader(HttpResponseHeaders.Content_Type)).toBe('application/vnd.example.user+json; version=2')
    })

    it('should handle profile parameter', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        contentType: {
          contentType: 'application/json; profile="https://example.com/schema"',
          mediaType: MediaType.Json,
          profile: 'https://example.com/schema',
          parameters: {},
        },
        body: { key: 'value' },
      })

      expect(response.contentType?.profile).toBe('https://example.com/schema')
      expect(response.getHeader(HttpResponseHeaders.Content_Type)).toBe(
        'application/json; profile="https://example.com/schema"',
      )
    })

    it('should handle multiple content type parameters', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        contentType: {
          contentType: 'application/json; charset=utf-8; version=2',
          mediaType: MediaType.Json,
          parameters: { charset: 'utf-8', version: '2' },
        },
        body: { key: 'value' },
      })

      expect(response.getHeader(HttpResponseHeaders.Content_Type)).toBe('application/json; charset=utf-8; version=2')
    })
  })

  describe('Body Serialization', () => {
    it('should serialize JSON body with no whitespace', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        contentType: {
          contentType: MediaType.Json,
          mediaType: MediaType.Json,
          parameters: {},
        },
        body: {
          nested: {
            array: [1, 2, 3],
            object: { key: 'value' },
          },
        },
      })

      expect(response.body).toEqual({
        nested: {
          array: [1, 2, 3],
          object: { key: 'value' },
        },
      })
      expect(response.rawBody).toBe('{"nested":{"array":[1,2,3],"object":{"key":"value"}}}')
      const expectedLength = new TextEncoder().encode('{"nested":{"array":[1,2,3],"object":{"key":"value"}}}').length
      expect(response.getHeader(HttpResponseHeaders.Content_Length)).toBe(expectedLength.toString())
    })

    it('should keep whitespace inside JSON string values', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        contentType: {
          contentType: MediaType.Json,
          mediaType: MediaType.Json,
          parameters: {},
        },
        body: { name: 'John Doe', note: 'line one\nline two' },
      })

      expect(response.rawBody).toBe('{"name":"John Doe","note":"line one\\nline two"}')
    })

    it('should handle binary body', () => {
      const binaryData = new Uint8Array([1, 2, 3])
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        contentType: {
          contentType: MediaType.Binary,
          mediaType: MediaType.Binary,
          parameters: {},
        },
        body: binaryData,
      })

      expect(response.body).toBe(binaryData)
      expect(response.rawBody).toBe(binaryData)
      expect(response.getHeader(HttpResponseHeaders.Content_Length)).toBe('3')
    })

    it('should use the serializers of the response', () => {
      const serializers = createBodySerializerRegistry(defaultBodySerializers).register(
        ['text/csv'],
        (body: unknown) => {
          if (!Array.isArray(body)) {
            throw new Error('Expected array for CSV serialization')
          }
          return body.join(',')
        },
      )
      const csv = { contentType: 'text/csv', mediaType: 'text/csv', parameters: {} }

      const response = HttpApiResponse.of(
        { statusCode: HttpStatusCode.Ok, headers: {}, contentType: csv, body: ['a', 'b', 'c'] },
        { serializers },
      )
      expect(response.body).toEqual(['a', 'b', 'c'])
      expect(response.rawBody).toBe('a,b,c')
      expect(response.getHeader(HttpResponseHeaders.Content_Length)).toBe('5')

      // Content negotiation chooses from the serializers of the response
      const negotiated = HttpApiResponse.of(
        { statusCode: HttpStatusCode.Ok, headers: {}, body: ['a'], accept: parseAccept(['text/csv']) },
        { serializers },
      )
      expect(negotiated.rawBody).toBe('a')

      // The default registry does not see the serializer
      expect(defaultBodySerializers.getSerializer('text/csv')).toBeUndefined()
      expect(() =>
        HttpApiResponse.of({ statusCode: HttpStatusCode.Ok, headers: {}, contentType: csv, body: ['a'] }),
      ).toThrow("No serializer found for content type: 'text/csv'")
    })
  })

  describe('Accept Header Handling', () => {
    it('should handle response with accept header', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        accept: {
          mediaRanges: [
            { mediaType: MediaType.Json, quality: 1.0, parameters: {} },
            { mediaType: MediaType.Text, quality: 0.8, parameters: {} },
          ],
        },
        body: { key: 'value' },
      })

      expect(response.contentType?.mediaType).toBe(MediaType.Json)
      expect(response.body).toEqual({ key: 'value' })
      expect(response.getHeader(HttpResponseHeaders.Content_Type)).toBe('application/json')
    })

    it('should use appropriate serializer regardless of quality values', () => {
      // Even though text/plain has higher quality, we can't use it for objects
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        accept: {
          mediaRanges: [
            { mediaType: MediaType.Text, quality: 1.0, parameters: {} },
            { mediaType: MediaType.Json, quality: 0.8, parameters: {} },
          ],
        },
        body: { key: 'value' },
      })

      // Should use JSON since it's the only one that can serialize objects
      expect(response.contentType?.mediaType).toBe(MediaType.Json)
      expect(response.getHeader(HttpResponseHeaders.Content_Type)).toBe('application/json')
    })

    it('should preserve content type when using accept header', () => {
      const contentType = {
        contentType: 'application/vnd.example.user+json',
        mediaType: MediaType.Json,
        vendorType: 'example.user',
        parameters: { version: '2' },
      }

      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        contentType,
        accept: {
          mediaRanges: [{ mediaType: MediaType.Json, quality: 1.0, parameters: {} }],
        },
        body: { id: '123', name: 'Test User' },
      })

      // Should preserve the original content type since it's compatible with the accept header
      expect(response.contentType).toEqual({
        contentType: 'application/vnd.example.user+json',
        mediaType: MediaType.Json,
        vendorType: 'example.user',
        parameters: { version: '2' },
      })
      expect(response.getHeader(HttpResponseHeaders.Content_Type)).toBe('application/vnd.example.user+json; version=2')
    })

    it('should throw when no acceptable media type is found', () => {
      expect(() =>
        HttpApiResponse.of({
          statusCode: HttpStatusCode.Ok,
          headers: {},
          accept: {
            mediaRanges: [{ mediaType: 'application/unknown', quality: 1.0, parameters: {} }],
          },
          body: { key: 'value' },
        }),
      ).toThrow(NotAcceptableError)
    })

    const respond = (ranges: string, extra: Partial<HttpApiResponseInput> = {}) =>
      HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        accept: parseAccept([ranges]),
        body: { key: 'value' },
        ...extra,
      })

    it('should use the default serializer for */*', () => {
      const response = respond('*/*')
      expect(response.contentType?.mediaType).toBe(MediaType.Json)
      expect(response.rawBody).toBe('{"key":"value"}')
    })

    it('should match a type/* range', () => {
      expect(respond('text/html, application/*;q=0.5').contentType?.mediaType).toBe(MediaType.Json)
    })

    it('should treat q=0 as not acceptable', () => {
      expect(() => respond('application/json;q=0')).toThrow(NotAcceptableError)
    })

    it('should let the most specific range set the quality', () => {
      // application/json is excluded even though */* allows everything else.
      const bytes = new Uint8Array([1, 2, 3])
      expect(respond('application/json;q=0, */*', { body: bytes }).contentType?.mediaType).toBe(MediaType.Binary)
      // */* has a lower quality than the specific range, but JSON still wins as the only match with q > 0.
      expect(respond('*/*;q=0.1, application/json').contentType?.mediaType).toBe(MediaType.Json)
    })

    it('should keep the parameters of an exact range but not of a wildcard', () => {
      expect(respond('application/json;charset=utf-8').contentType?.parameters).toEqual({ charset: 'utf-8' })
      expect(respond('*/*;level=1').contentType?.parameters).toEqual({})
    })

    it('should accept anything when there are no media ranges', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        accept: { mediaRanges: [] },
        body: { key: 'value' },
      })
      expect(response.contentType?.mediaType).toBe(MediaType.Json)
    })

    it('should check a content type set by the caller against the Accept header', () => {
      const contentType = { contentType: MediaType.Json, mediaType: MediaType.Json, parameters: {} }
      expect(respond('*/*', { contentType }).contentType).toEqual(contentType)
      expect(respond('application/*', { contentType }).contentType).toEqual(contentType)

      let error: unknown
      try {
        respond('text/html', { contentType })
      } catch (e) {
        error = e
      }
      expect(error).toBeInstanceOf(NotAcceptableError)
      expect((error as NotAcceptableError).statusCode).toBe(406)
      expect((error as NotAcceptableError).supported).toEqual([MediaType.Json])
    })

    it('should list the supported media types in NotAcceptableError', () => {
      try {
        respond('text/html')
        expect.unreachable()
      } catch (error) {
        expect(error).toBeInstanceOf(NotAcceptableError)
        expect((error as NotAcceptableError).name).toBe('NotAcceptableError')
        expect((error as NotAcceptableError).supported).toEqual([MediaType.Json, MediaType.Binary])
      }
    })
  })

  describe('Header Handling', () => {
    it('should get and set headers', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
      })

      response.setHeader('X-Custom', 'value')
      expect(response.getHeader('X-Custom')).toBe('value')
      expect(response.getHeader('x-custom')).toBe('value') // Case-insensitive
    })

    it('should append headers', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {
          'Set-Cookie': ['session=123'],
        },
      })

      response.appendHeader('Set-Cookie', 'theme=dark')
      expect(response.getHeaders('Set-Cookie')).toEqual(['session=123', 'theme=dark'])
    })

    it('should normalize header names', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {
          'content-type': ['application/json'],
          'CONTENT-LENGTH': ['13'],
        },
      })

      expect(response.getHeader('Content-Type')).toBe('application/json')
      expect(response.getHeader('Content-Length')).toBe('13')
    })
  })

  describe('Trace Context', () => {
    it('should set the traceresponse header, not the request headers', () => {
      const traceContext: TraceContext = {
        traceId: '12345678901234567890123456789012',
        spanId: '1234567890123456',
        traceFlags: 1,
      }

      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        traceContext,
      })

      expect(response.traceContext).toBe(traceContext)
      expect(response.getHeader('traceresponse')).toBe('00-12345678901234567890123456789012-1234567890123456-01')
      expect(response.getHeader('traceparent')).toBeUndefined()
    })

    it('should not send tracestate on a response', () => {
      const traceContext: TraceContext = {
        traceId: '12345678901234567890123456789012',
        spanId: '1234567890123456',
        traceFlags: 1,
        traceState: 'vendor1=value1,vendor2=value2',
      }

      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        traceContext,
      })

      expect(response.getHeader('tracestate')).toBeUndefined()
    })
  })

  describe('Error Handling', () => {
    it('should throw for invalid status codes', () => {
      expect(() =>
        HttpApiResponse.of({
          statusCode: 999,
          headers: {},
        }),
      ).toThrow()
    })

    it('should throw for unsupported media types', () => {
      expect(() =>
        HttpApiResponse.of({
          statusCode: HttpStatusCode.Ok,
          headers: {},
          contentType: {
            contentType: 'application/unknown',
            mediaType: 'application/unknown',
            parameters: {},
          },
          body: 'data',
        }),
      ).toThrow("No serializer found for content type: 'application/unknown'")
    })

    it('should throw for invalid body type', () => {
      expect(() =>
        HttpApiResponse.of({
          statusCode: HttpStatusCode.Ok,
          headers: {},
          contentType: {
            contentType: MediaType.Json,
            mediaType: MediaType.Json,
            parameters: {},
          },
          body: Symbol('invalid'), // Symbols can't be serialized to JSON
        }),
      ).toThrow()
    })
  })
})
