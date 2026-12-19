import { describe, expect, it } from 'vitest'

import {
  HttpRequestHeaders,
  HttpResponseHeaders,
  normalizeRequestHeader,
  normalizeResponseHeader,
  parseRequestHeaders,
  parseResponseHeaders,
  XHttpRequestHeaders,
  XHttpResponseHeaders,
} from './http_headers.ts'

describe('HTTP Headers', () => {
  describe('Request Headers Constants', () => {
    it('should define standard request headers', () => {
      expect(HttpRequestHeaders.Accept).toBe('Accept')
      expect(HttpRequestHeaders.Content_Type).toBe('Content-Type')
      expect(HttpRequestHeaders.Authorization).toBe('Authorization')
      expect(HttpRequestHeaders.User_Agent).toBe('User-Agent')
    })

    it('should define common X-prefixed request headers', () => {
      expect(XHttpRequestHeaders.X_Requested_With).toBe('X-Requested-With')
      expect(XHttpRequestHeaders.X_Forwarded_For).toBe('X-Forwarded-For')
      expect(XHttpRequestHeaders.X_Csrf_Token).toBe('X-Csrf-Token')
    })
  })

  describe('Response Headers Constants', () => {
    it('should define standard response headers', () => {
      expect(HttpResponseHeaders.Content_Type).toBe('Content-Type')
      expect(HttpResponseHeaders.Cache_Control).toBe('Cache-Control')
      expect(HttpResponseHeaders.Set_Cookie).toBe('Set-Cookie')
      expect(HttpResponseHeaders.Location).toBe('Location')
    })

    it('should define common X-prefixed response headers', () => {
      expect(XHttpResponseHeaders.X_Content_Type_Options).toBe('X-Content-Type-Options')
      expect(XHttpResponseHeaders.X_XSS_Protection).toBe('X-XSS-Protection')
      expect(XHttpResponseHeaders.Content_Security_Policy).toBe('Content-Security-Policy')
    })
  })

  describe('normalizeRequestHeader', () => {
    it('should normalize standard request headers', () => {
      const cases = [
        { input: 'ACCEPT', expected: 'Accept' },
        { input: 'CONTENT-TYPE', expected: 'Content-Type' },
        { input: 'content-type', expected: 'Content-Type' },
        { input: 'Content-Type', expected: 'Content-Type' },
        { input: 'USER-AGENT', expected: 'User-Agent' },
        { input: 'user-agent', expected: 'User-Agent' },
      ]

      cases.forEach(({ input, expected }) => {
        expect(normalizeRequestHeader(input)).toBe(expected)
      })
    })

    it('should normalize X-prefixed request headers', () => {
      const cases = [
        { input: 'X-REQUESTED-WITH', expected: 'X-Requested-With' },
        { input: 'x-requested-with', expected: 'X-Requested-With' },
        { input: 'X-FORWARDED-FOR', expected: 'X-Forwarded-For' },
        { input: 'x-forwarded-for', expected: 'X-Forwarded-For' },
      ]

      cases.forEach(({ input, expected }) => {
        expect(normalizeRequestHeader(input)).toBe(expected)
      })
    })

    it('should lowerecase unknown headers to achieve case-insensitivity', () => {
      const cases = ['X-Custom-Header', 'X-Application-Version', 'Custom-Token']

      cases.forEach((header) => {
        expect(normalizeRequestHeader(header)).toBe(header.toLowerCase())
      })
    })
  })

  describe('normalizeResponseHeader', () => {
    it('should normalize standard response headers', () => {
      const cases = [
        { input: 'CONTENT-TYPE', expected: 'Content-Type' },
        { input: 'content-type', expected: 'Content-Type' },
        { input: 'CACHE-CONTROL', expected: 'Cache-Control' },
        { input: 'cache-control', expected: 'Cache-Control' },
        { input: 'SET-COOKIE', expected: 'Set-Cookie' },
        { input: 'set-cookie', expected: 'Set-Cookie' },
      ]

      cases.forEach(({ input, expected }) => {
        expect(normalizeResponseHeader(input)).toBe(expected)
      })
    })

    it('should normalize X-prefixed response headers', () => {
      const cases = [
        { input: 'X-CONTENT-TYPE-OPTIONS', expected: 'X-Content-Type-Options' },
        { input: 'x-content-type-options', expected: 'X-Content-Type-Options' },
        { input: 'X-XSS-PROTECTION', expected: 'X-XSS-Protection' },
        { input: 'x-xss-protection', expected: 'X-XSS-Protection' },
      ]

      cases.forEach(({ input, expected }) => {
        expect(normalizeResponseHeader(input)).toBe(expected)
      })
    })

    it('should lowerecase unknown headers to achieve case-insensitivity', () => {
      const cases = ['X-Custom-Response', 'X-Server-Timing', 'Custom-Response-Header']

      cases.forEach((header) => {
        expect(normalizeResponseHeader(header)).toBe(header.toLowerCase())
      })
    })
  })

  describe('normalizeRequestHeaders', () => {
    it('should normalize multiple request headers', () => {
      const input = {
        ACCEPT: ['application/json'],
        'content-type': ['application/json'],
        'USER-AGENT': ['test-client'],
        'x-requested-with': ['XMLHttpRequest'],
        'X-Custom-Header': ['value'],
      }

      const expected = {
        Accept: ['application/json'],
        'Content-Type': ['application/json'],
        'User-Agent': ['test-client'],
        'X-Requested-With': ['XMLHttpRequest'],
        'x-custom-header': ['value'],
      }

      expect(parseRequestHeaders(input)).toEqual(expected)
    })

    it('should handle array values', () => {
      const input = {
        accept: ['application/json', 'text/plain'],
        'x-forwarded-for': ['10.0.0.1', '10.0.0.2'],
      }

      const expected = {
        Accept: ['application/json', 'text/plain'],
        'X-Forwarded-For': ['10.0.0.1', '10.0.0.2'],
      }

      expect(parseRequestHeaders(input)).toEqual(expected)
    })

    it('should join the values of names that differ only in case', () => {
      expect(parseRequestHeaders({ 'X-Foo': ['a'], 'x-foo': ['b'], ACCEPT: ['text/html'], accept: ['*/*'] })).toEqual({
        'x-foo': ['a', 'b'],
        Accept: ['text/html', '*/*'],
      })
    })

    it('should store a header named __proto__ as data', () => {
      const headers = parseRequestHeaders(JSON.parse('{"__proto__": ["x"], "accept": ["*/*"]}'))
      expect(Object.hasOwn(headers, '__proto__')).toBe(true)
      expect(Object.getPrototypeOf(headers)).toBe(Object.prototype)
      expect(headers.Accept).toEqual(['*/*'])
    })

    it('should not share the value arrays with the input', () => {
      const input = { accept: ['*/*'] }
      parseRequestHeaders(input).Accept.push('text/html')
      expect(input.accept).toEqual(['*/*'])
    })
  })

  describe('normalizeResponseHeaders', () => {
    it('should normalize multiple response headers', () => {
      const input = {
        'content-type': ['application/json'],
        'CACHE-CONTROL': ['no-cache'],
        'x-content-type-options': ['nosniff'],
        'X-Custom-Response': ['value'],
      }

      const expected = {
        'Content-Type': ['application/json'],
        'Cache-Control': ['no-cache'],
        'X-Content-Type-Options': ['nosniff'],
        'x-custom-response': ['value'],
      }

      expect(parseResponseHeaders(input)).toEqual(expected)
    })

    it('should handle array values', () => {
      const input = {
        'set-cookie': ['session=123', 'theme=dark'],
        vary: ['Accept', 'Accept-Encoding'],
      }

      const expected = {
        'Set-Cookie': ['session=123', 'theme=dark'],
        Vary: ['Accept', 'Accept-Encoding'],
      }

      expect(parseResponseHeaders(input)).toEqual(expected)
    })

    it('should join the values of names that differ only in case', () => {
      expect(parseResponseHeaders({ 'Set-Cookie': ['a=1'], 'set-cookie': ['b=2'] })).toEqual({
        'Set-Cookie': ['a=1', 'b=2'],
      })
    })
  })
})
