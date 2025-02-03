import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { HttpMethod, validateHttpMethod } from './http_method.ts'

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
        expect(validateHttpMethod(method)).toBe(method.toUpperCase())
      })
    })

    it('should normalize method case to uppercase', () => {
      expect(validateHttpMethod('get')).toBe('GET')
      expect(validateHttpMethod('Post')).toBe('POST')
      expect(validateHttpMethod('delete')).toBe('DELETE')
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
        expect(() => validateHttpMethod(method)).toThrow('Not a valid http method.')
      })
    })

    it('should throw for non-string inputs', () => {
      const invalidInputs = [
        null,
        undefined,
        123,
        true,
        false,
        {},
        [],
        () => {},
      ]

      invalidInputs.forEach((input) => {
        // @ts-ignore: Testing invalid types
        expect(() => validateHttpMethod(input)).toThrow('Not a valid http method.')
      })
    })

    it('should handle method names with different lengths', () => {
      // All these should be valid
      expect(validateHttpMethod('GET')).toBe('GET') // 3 chars
      expect(validateHttpMethod('POST')).toBe('POST') // 4 chars
      expect(validateHttpMethod('PATCH')).toBe('PATCH') // 5 chars
      expect(validateHttpMethod('DELETE')).toBe('DELETE') // 6 chars
      expect(validateHttpMethod('CONNECT')).toBe('CONNECT') // 7 chars
      expect(validateHttpMethod('OPTIONS')).toBe('OPTIONS') // 7 chars
    })
  })
})
