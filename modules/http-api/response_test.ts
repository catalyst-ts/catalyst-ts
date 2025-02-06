import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { BodySerializer, HttpApiResponse, type HttpResponseBody, type RawHttpResponse } from './response.ts'
import { HttpStatusCode } from './http_status_code.ts'
import { HttpResponseHeaders } from './http_headers.ts'
import { MediaType } from './http_media_types.ts'

describe('HttpApiResponse', () => {
  describe('Response Creation', () => {
    it('should create response from raw response', () => {
      const raw: RawHttpResponse = {
        statusCode: 200,
        headers: {
          'Content-Type': ['application/json'],
          'Content-Length': ['13'],
        },
        rawBody: '{"key":"value"}',
      }

      const response = new HttpApiResponse({ raw })
      expect(response.statusCode).toBe(HttpStatusCode.Ok)
      expect(response.contentType?.mediaType).toBe('application/json')
      expect(response.contentLength).toBe(13)
      expect(response.body).toBe('{"key":"value"}')
    })

    it('should create response with no content', () => {
      const response = HttpApiResponse.of({
        statusCode: HttpStatusCode.NoContent,
        headers: {},
      })

      expect(response.statusCode).toBe(HttpStatusCode.NoContent)
      expect(response.body).toBeUndefined()
      expect(response.contentType).toBeUndefined()
      expect(response.contentLength).toBeUndefined()
    })

    it('should create response with content type', () => {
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
      expect(response.body).toBe('{"key":"value"}')
    })
  })

  describe('Headers Handling', () => {
    it('should get and set headers', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {
          'Custom-Header': ['value1'],
          'Multi-Value': ['value1', 'value2'],
        },
      })

      expect(response.getHeader('Custom-Header')).toBe('value1')
      expect(response.getHeaders('Multi-Value')).toEqual(['value1', 'value2'])

      response.setHeader('New-Header', 'new-value')
      expect(response.getHeader('New-Header')).toBe('new-value')
    })

    it('should append headers', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {
          'Set-Cookie': ['session=123'],
        },
      })

      response.appendHeader('Set-Cookie', 'theme=dark')
      expect(response.getHeaders('Set-Cookie')).toEqual(['session=123', 'theme=dark'])
    })

    it('should normalize header names', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {},
      })

      response.setHeader('content-type', 'application/json')
      expect(response.getHeader('Content-Type')).toBe('application/json')
      expect(response.getHeader('CONTENT-TYPE')).toBe('application/json')
    })
  })

  describe('Body Handling', () => {
    it('should set and get JSON body', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {},
      })

      const body = { key: 'value' }
      response.setBody(body, {
        contentType: MediaType.Json,
        mediaType: MediaType.Json,
        parameters: {},
      })

      expect(response.body).toBe('{"key":"value"}')
      expect(response.getBody<typeof body>()).toEqual(body)
    })

    it('should handle binary body', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {},
      })

      const binaryData = new Uint8Array([1, 2, 3])
      response.setBody(binaryData, {
        contentType: 'application/octet-stream',
        mediaType: 'application/octet-stream',
        parameters: {},
      })

      expect(response.contentLength).toBe(3)
      expect(response.body).toBe(binaryData)
    })

    it('should throw when setting body without content type', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {},
      })

      expect(() => response.setBody({ key: 'value' })).toThrow(
        'Unable to serialize response body without a Content-Type header',
      )
    })

    it('should throw when getting body without content type', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        body: '{"key":"value"}',
      })

      expect(() => response.getBody()).toThrow(
        'Unable to parse response body without a Content-Type header',
      )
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
        const response = new HttpApiResponse({
          statusCode: HttpStatusCode.Ok,
          headers: {},
        })

        response.setBody(['a', 'b', 'c'], {
          contentType: 'text/csv',
          mediaType: 'text/csv',
          parameters: {},
        })

        expect(response.body).toBe('a,b,c')
      } finally {
        // Restore original serializers
        BodySerializer['serializers'] = originalSerializers
      }
    })
  })

  describe('Content Type and Length', () => {
    it('should update content length when body changes', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {},
      })

      response.setBody('Hello World', {
        contentType: 'text/plain',
        mediaType: 'text/plain',
        parameters: {},
      })

      expect(response.contentLength).toBe(11)
    })

    it('should clear content type and length when body is cleared', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {
          'Content-Type': ['text/plain'],
          'Content-Length': ['11'],
        },
        body: 'Hello World',
      })

      response.setBody(undefined)
      expect(response.contentType).toBeUndefined()
      expect(response.contentLength).toBeUndefined()
      expect(response.body).toBeUndefined()
    })
  })

  describe('Error Handling', () => {
    it('should throw for invalid status codes', () => {
      expect(() =>
        new HttpApiResponse({
          statusCode: 999,
          headers: {},
        })
      ).toThrow()
    })

    it('should throw for unsupported media types', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {},
      })

      expect(() =>
        response.setBody('data', {
          contentType: 'application/unknown',
          mediaType: 'application/unknown',
          parameters: {},
        })
      ).toThrow('No serializer found for content type: application/unknown')
    })
  })
})
