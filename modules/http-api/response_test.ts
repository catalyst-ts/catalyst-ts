import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { BodySerializer, HttpApiResponse, type HttpResponseBody } from './response.ts'
import { HttpStatusCode } from './http_status_code.ts'
import { HttpResponseHeaders } from './http_headers.ts'
import { MediaType } from './http_media_types.ts'

describe('HttpApiResponse', () => {
  describe('Response Creation', () => {
    it('should create response with no content', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.NoContent,
        headers: {},
      })

      expect(response.statusCode).toBe(HttpStatusCode.NoContent)
      expect(response.body).toBeUndefined()
      expect(response.contentType).toBeUndefined()
      expect(response.getHeader(HttpResponseHeaders.Content_Length)).toBeUndefined()
    })

    it('should create response with content type', () => {
      const response = new HttpApiResponse({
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
      expect(response.getHeader(HttpResponseHeaders.Content_Length)).toBe('13')
    })

    it('should create response with vendor content type', () => {
      const response = new HttpApiResponse({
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

      expect(response.statusCode).toBe(HttpStatusCode.Ok)
      expect(response.contentType?.mediaType).toBe(MediaType.Json)
      expect(response.contentType?.vendorType).toBe('example.user')
      expect(response.body).toEqual({ id: '123', name: 'Test User' })
      expect(response.getHeader(HttpResponseHeaders.Content_Type)).toBe('application/vnd.example.user+json; version=2')
    })

    it('should create response with profile', () => {
      const response = new HttpApiResponse({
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

      expect(response.statusCode).toBe(HttpStatusCode.Ok)
      expect(response.contentType?.mediaType).toBe(MediaType.Json)
      expect(response.contentType?.profile).toBe('https://example.com/schema')
      expect(response.body).toEqual({ key: 'value' })
      expect(response.getHeader(HttpResponseHeaders.Content_Type)).toBe(
        'application/json; profile="https://example.com/schema"',
      )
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
    it('should handle JSON body', () => {
      const response = new HttpApiResponse({
        statusCode: HttpStatusCode.Ok,
        headers: {},
        contentType: {
          contentType: MediaType.Json,
          mediaType: MediaType.Json,
          parameters: {},
        },
        body: { key: 'value' },
      })

      expect(response.body).toEqual({ key: 'value' })
      expect(response.rawBody).toBe('{"key":"value"}')
      expect(response.getHeader(HttpResponseHeaders.Content_Length)).toBe('13')
    })

    it('should handle binary body', () => {
      const binaryData = new Uint8Array([1, 2, 3])
      const response = new HttpApiResponse({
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
        const response = new HttpApiResponse({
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
      expect(() =>
        new HttpApiResponse({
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
  })
})
