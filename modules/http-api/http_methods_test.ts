import { describe, expect, it } from 'vitest'

import { HttpRequestHeaders } from './http_headers.ts'
import { MediaType } from './http_media_types.ts'
import { HttpMethod, parseHttpMethod } from './http_methods.ts'

describe('HTTP Method', () => {
  describe('HttpMethod constants', () => {
    it('should define standard HTTP methods', () => {
      expect(HttpMethod.Get).toBe('GET')
      expect(HttpMethod.Head).toBe('HEAD')
      expect(HttpMethod.Post).toBe('POST')
      expect(HttpMethod.Put).toBe('PUT')
      expect(HttpMethod.Delete).toBe('DELETE')
      expect(HttpMethod.Connect).toBe('CONNECT')
      expect(HttpMethod.Options).toBe('OPTIONS')
      expect(HttpMethod.Trace).toBe('TRACE')
      expect(HttpMethod.Patch).toBe('PATCH')
    })
  })

  describe('validateHttpMethod', () => {
    it('should accept valid HTTP methods in any case', () => {
      const validMethods = [
        'GET',
        'get',
        'Get',
        'POST',
        'post',
        'Post',
        'PUT',
        'put',
        'Put',
        'DELETE',
        'delete',
        'Delete',
        'CONNECT',
        'connect',
        'Connect',
        'OPTIONS',
        'options',
        'Options',
        'TRACE',
        'trace',
        'Trace',
        'PATCH',
        'patch',
        'Patch',
      ]

      validMethods.forEach((method) => {
        expect(parseHttpMethod(method)).toBe(method.toUpperCase())
      })
    })

    it('should normalize method case to uppercase', () => {
      expect(parseHttpMethod('get')).toBe('GET')
      expect(parseHttpMethod('Post')).toBe('POST')
      expect(parseHttpMethod('delete')).toBe('DELETE')
    })

    it('should throw for invalid HTTP methods', () => {
      const invalidMethods = [
        '', // Empty string
        ' ', // Whitespace
        'INVALID', // Non-standard method
        'G ET', // Space in method
        'POST\t', // Tab character
        'PUT\n', // Newline
        'DELETE ', // Trailing space
        ' CONNECT', // Leading space
        'CUSTOM', // Custom method
        'FETCH', // Not standard
      ]

      invalidMethods.forEach((method) => {
        expect(() => parseHttpMethod(method)).toThrow(`Invalid HTTP method: '${method}'`)
      })
    })

    it('should throw for non-string inputs', () => {
      const invalidInputs = [null, undefined, 123, true, false, {}, [], () => {}]

      invalidInputs.forEach((input) => {
        // @ts-expect-error: Testing invalid types
        expect(() => parseHttpMethod(input)).toThrow('Invalid HTTP method:')
      })
    })

    it('should handle method names with different lengths', () => {
      // All these should be valid
      expect(parseHttpMethod('GET')).toBe('GET') // 3 chars
      expect(parseHttpMethod('POST')).toBe('POST') // 4 chars
      expect(parseHttpMethod('PATCH')).toBe('PATCH') // 5 chars
      expect(parseHttpMethod('DELETE')).toBe('DELETE') // 6 chars
      expect(parseHttpMethod('CONNECT')).toBe('CONNECT') // 7 chars
      expect(parseHttpMethod('OPTIONS')).toBe('OPTIONS') // 7 chars
    })
  })

  it('should keep the literal types of the constants', () => {
    // `npm run typecheck` fails if the constants widen to string again.
    const get: 'GET' = HttpMethod.Get
    const json: 'application/json' = MediaType.Json
    const accept: 'Accept' = HttpRequestHeaders.Accept
    expect([get, json, accept]).toEqual(['GET', 'application/json', 'Accept'])
  })
})
