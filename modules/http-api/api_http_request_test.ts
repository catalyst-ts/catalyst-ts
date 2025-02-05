import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { ApiHttpRequest, type RawHttpRequest } from './api_http_request.ts'
import type { IdentityDetails, PrincipalClaims } from '@catalyst/security-principal'

// Mock implementation of SecurityPrincipal for testing
interface TestClaims extends PrincipalClaims {
  readonly test: string
}

interface TestDetails extends IdentityDetails {
  readonly test: string
}

class TestRequest extends ApiHttpRequest {
  get principal() {
    return undefined as any // Not needed for query parameter tests
  }
}

// Helper function to create a test request
function createTestRequest(url: string): TestRequest {
  const raw: RawHttpRequest = {
    method: 'GET',
    url: `https://example.com/api${url}`,
    headers: {},
  }
  return new TestRequest(raw)
}

describe('ApiHttpRequest', () => {
  describe('Query Parameters', () => {
    describe('getQueryParameter', () => {
      it('should get a single query parameter', () => {
        const request = createTestRequest('?name=value')
        expect(request.getQueryParameter('name')).toBe('value')
        expect(request.getQueryParameter('missing')).toBeUndefined()
      })

      it('should get first value when multiple values exist', () => {
        const request = createTestRequest('?name=value1&name=value2')
        expect(request.getQueryParameter('name')).toBe('value1')
      })

      it('should handle URL encoded values', () => {
        const request = createTestRequest('?name=hello%20world&special=%26%3D%3F')
        expect(request.getQueryParameter('name')).toBe('hello world')
        expect(request.getQueryParameter('special')).toBe('&=?')
      })

      it('should handle empty values', () => {
        const request = createTestRequest('?empty=&name=value')
        expect(request.getQueryParameter('empty')).toBe('')
      })
    })

    describe('getQueryParameters', () => {
      it('should get all values for a query parameter', () => {
        const request = createTestRequest('?name=value1&name=value2&name=value3')
        expect(request.getQueryParameters('name')).toEqual(['value1', 'value2', 'value3'])
      })

      it('should return empty array for missing parameter', () => {
        const request = createTestRequest('')
        expect(request.getQueryParameters('missing')).toEqual([])
      })

      it('should handle empty values', () => {
        const request = createTestRequest('?empty=&name=value')
        expect(request.getQueryParameters('empty')).toEqual([''])
      })
    })

    describe('Complex URL Handling', () => {
      it('should handle complex query strings', () => {
        const request = createTestRequest('?filter=name%3Dtest&sort=-created&fields=id,name&page=1&limit=10')
        expect(request.getQueryParameter('filter')).toBe('name=test')
        expect(request.getQueryParameter('sort')).toBe('-created')
        expect(request.getQueryParameter('fields')).toBe('id,name')
        expect(request.getQueryParameter('page')).toBe('1')
        expect(request.getQueryParameter('limit')).toBe('10')
      })

      it('should handle plus signs in URLs', () => {
        const request = createTestRequest('?query=hello+world')
        expect(request.getQueryParameter('query')).toBe('hello world')
      })

      it('should handle special characters in parameter names', () => {
        const request = createTestRequest('?special.param=value&special[param]=value2')
        expect(request.getQueryParameter('special.param')).toBe('value')
        expect(request.getQueryParameter('special[param]')).toBe('value2')
      })
    })
  })
})
