import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { BodySerializer, HttpApiResponse } from './response.ts'
import { HttpStatusCode } from './http_status_code.ts'
import { HttpResponseHeaders } from './http_headers.ts'
import { MediaType } from './http_media_types.ts'
import type { TraceContext } from './otel_trace_context.ts'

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

    it('should handle custom serializer', () => {
      // Register a custom serializer for test
      const originalSerializers = { ...BodySerializer['serializers'] }
      BodySerializer.register(['text/csv'], (body: unknown, _contentType) => {
        if (!Array.isArray(body)) {
          throw new Error('Expected array for CSV serialization')
        }
        return body.join(',')
      })

      try {
        const response = HttpApiResponse.of({
          statusCode: HttpStatusCode.Ok,
          headers: {},
          contentType: {
            contentType: 'text/csv',
            mediaType: 'text/csv',
            parameters: {},
          },
          body: ['a', 'b', 'c'],
        })

        expect(response.body).toEqual(['a', 'b', 'c'])
        expect(response.rawBody).toBe('a,b,c')
        expect(response.getHeader(HttpResponseHeaders.Content_Length)).toBe('5')
      } finally {
        // Restore original serializers
        BodySerializer['serializers'] = originalSerializers
      }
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
          mediaRanges: [
            { mediaType: MediaType.Json, quality: 1.0, parameters: {} },
          ],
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
            mediaRanges: [
              { mediaType: 'application/unknown', quality: 1.0, parameters: {} },
            ],
          },
          body: { key: 'value' },
        })
      ).toThrow('No serializer found for media ranges in accept request header')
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
    it('should set trace context headers', () => {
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
      expect(response.getHeader('traceparent')).toBe('00-12345678901234567890123456789012-1234567890123456-01')
    })

    it('should include tracestate if present', () => {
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

      expect(response.getHeader('tracestate')).toBe('vendor1=value1,vendor2=value2')
    })
  })

  describe('Error Handling', () => {
    it('should throw for invalid status codes', () => {
      expect(() =>
        HttpApiResponse.of({
          statusCode: 999,
          headers: {},
        })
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
        })
      ).toThrow('No serializer found for content type: application/unknown')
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
        })
      ).toThrow()
    })
  })
})
