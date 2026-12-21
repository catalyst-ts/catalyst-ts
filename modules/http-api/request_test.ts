import { describe, expect, it } from 'vitest'

import { HttpRequestHeaders } from './http_headers.ts'
import { MediaType } from './http_media_types.ts'
import { HttpMethod } from './http_methods.ts'
import {
  ContentTooLargeError,
  createBodyParserRegistry,
  DEFAULT_MAX_BODY_SIZE,
  defaultBodyParsers,
  HttpApiRequest,
  type HttpApiRequestOptions,
  type HttpRequestBody,
  InvalidRequestBodyError,
  type RawHttpRequest,
  UnsupportedMediaTypeError,
} from './request.ts'
import type { RouteMatchResult } from './request_routes.ts'

interface TestClaims {
  id: string
  roles: string[]
}

interface TestDetails {
  name: string
  email: string
}

// Helper function to create a test request with full configuration options
function createTestRequest(
  options: {
    method?: string
    url?: string
    headers?: Record<string, string[]>
    body?: string | Uint8Array
    matchRoute?: (path: string) => RouteMatchResult | undefined
    parsePrincipal?: (headers: Record<string, string[]>) => unknown
  } = {},
  requestOptions?: HttpApiRequestOptions,
): HttpApiRequest<unknown, unknown> {
  const raw: RawHttpRequest = {
    method: options.method ?? 'GET',
    url: options.url ?? 'https://example.com/api',
    headers: options.headers ?? {},
    body: options.body,
  }
  return new HttpApiRequest(
    {
      raw,
      matchRoute: options.matchRoute,
      parsePrincipal: options.parsePrincipal,
    },
    requestOptions,
  )
}

describe('HttpApiRequest', () => {
  describe('HTTP Method Handling', () => {
    it('should parse standard HTTP methods', () => {
      const methods = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS']
      methods.forEach((method) => {
        const request = createTestRequest({ method })
        expect(request.method).toBe(method as HttpMethod)
      })
    })

    it('should handle lowercase methods', () => {
      const request = createTestRequest({ method: 'get' })
      expect(request.method).toBe(HttpMethod.Get)
    })

    it('should throw on invalid methods', () => {
      expect(() => createTestRequest({ method: 'INVALID' })).toThrow()
    })
  })

  describe('URL and Path Handling', () => {
    it('should parse URLs correctly', () => {
      const request = createTestRequest({
        url: 'https://example.com/api/users?page=1&sort=name#section',
      })
      expect(request.url.protocol).toBe('https:')
      expect(request.url.host).toBe('example.com')
      expect(request.url.pathname).toBe('/api/users')
      expect(request.url.search).toBe('?page=1&sort=name')
      expect(request.url.hash).toBe('#section')
    })

    it('should decode query parameter values exactly once', () => {
      const request = createTestRequest({
        url: 'https://example.com/api/search?q=hello%2520world&plus=%2B&space=a%20b&tag=x&tag=y',
      })
      expect(request.queryParameters.q).toEqual(['hello%20world'])
      expect(request.queryParameters.plus).toEqual(['+'])
      expect(request.queryParameters.space).toEqual(['a b'])
      expect(request.queryParameters.tag).toEqual(['x', 'y'])
    })

    it('should store a query parameter named __proto__ as data', () => {
      const request = createTestRequest({ url: 'https://example.com/api?a=1&__proto__=x&constructor=y' })
      expect(Object.hasOwn(request.queryParameters, '__proto__')).toBe(true)
      // biome-ignore lint/suspicious/noProto: the test checks that a parameter named __proto__ is a plain field
      expect(request.queryParameters.__proto__).toEqual(['x'])
      expect(request.queryParameters.constructor).toEqual(['y'])
      expect(request.queryParameters.a).toEqual(['1'])
    })

    it('should handle route matching', () => {
      const matchRoute = (path: string): RouteMatchResult | undefined => {
        if (path === '/api/users/123') {
          return {
            route: '/api/users/{id}',
            path: '/api/users/123',
            parameters: { id: '123' },
          }
        }
        return undefined
      }

      const request = createTestRequest({
        url: 'https://example.com/api/users/123',
        matchRoute,
      })

      expect(request.route).toBe('/api/users/{id}')
      expect(request.path).toBe('/api/users/123')
      expect(request.pathParameters).toEqual({ id: '123' })
    })

    it('should handle URLs without route matching', () => {
      const request = createTestRequest({
        url: 'https://example.com/api/users/123',
      })

      expect(request.route).toBeUndefined()
      expect(request.path).toBe('/api/users/123')
      expect(request.pathParameters).toEqual({})
    })
  })

  describe('Headers Handling', () => {
    it('should normalize header names, custom headers are also case-insensitive', () => {
      const request = createTestRequest({
        headers: {
          'content-type': ['application/json'],
          ACCEPT: ['application/json'],
          'X-Custom-Header': ['value'],
        },
      })

      expect(request.getHeader('Content-Type')).toBe('application/json')
      expect(request.getHeader('Accept')).toBe('application/json')
      expect(request.getHeader('x-custom-header')).toBe('value')
      expect(request.getHeader('X-Custom-Header')).toBe('value')
    })

    it('should handle multiple header values', () => {
      const request = createTestRequest({
        headers: {
          accept: ['application/json', 'text/plain'],
          'x-forwarded-for': ['10.0.0.1', '10.0.0.2'],
        },
      })

      expect(request.getHeaders('accept')).toEqual(['application/json', 'text/plain'])
      expect(request.getHeaders('x-forwarded-for')).toEqual(['10.0.0.1', '10.0.0.2'])
    })

    it('should return undefined for missing headers', () => {
      const request = createTestRequest()
      expect(request.getHeader('nonexistent')).toBeUndefined()
      expect(request.getHeaders('nonexistent')).toEqual([])
    })
  })

  describe('Principal Handling', () => {
    it('should parse principal from headers', () => {
      const parsePrincipal = (headers: Record<string, string[]>) => {
        const auth = headers[HttpRequestHeaders.Authorization]?.[0]
        if (auth === 'Bearer test-token') {
          return {
            id: 'user-123',
            roles: ['admin'],
            name: 'Test User',
            email: 'test@example.com',
          }
        }
        return undefined
      }

      const request = createTestRequest({
        headers: {
          Authorization: ['Bearer test-token'],
        },
        parsePrincipal,
      })

      expect(request.principal).toBeDefined()
      expect(request.principal).toEqual({
        id: 'user-123',
        roles: ['admin'],
        name: 'Test User',
        email: 'test@example.com',
      })
    })

    it('should handle missing principal', () => {
      const request = createTestRequest()
      expect(request.principal).toBeUndefined()
    })
  })

  describe('Content Type Handling', () => {
    it('should parse content type header', () => {
      const request = createTestRequest({
        headers: {
          'Content-Type': ['application/json; charset=utf-8'],
        },
      })

      expect(request.contentType).toBeDefined()
      expect(request.contentType?.mediaType).toBe('application/json')
      expect(request.contentType?.parameters).toEqual({ charset: 'utf-8' })
    })

    it('should handle missing content type', () => {
      const request = createTestRequest()
      expect(request.contentType).toBeUndefined()
    })
  })

  describe('Accept Header Handling', () => {
    it('should parse accept header', () => {
      const request = createTestRequest({
        headers: {
          Accept: ['application/json;q=1.0, text/plain;q=0.9, */*;q=0.8'],
        },
      })

      expect(request.accept).toBeDefined()
      expect(request.accept?.mediaRanges).toHaveLength(3)
      expect(request.accept?.mediaRanges[0].mediaType).toBe('application/json')
      expect(request.accept?.mediaRanges[0].quality).toBe(1.0)
    })

    it('should handle missing accept header', () => {
      const request = createTestRequest()
      expect(request.accept).toBeUndefined()
    })
  })

  describe('Body Handling', () => {
    it('should parse JSON body', () => {
      const request = createTestRequest({
        headers: {
          'Content-Type': ['application/json'],
        },
        body: '{"key": "value"}',
      })

      const body = request.body as { key: string }
      expect(body).toEqual({ key: 'value' })
    })

    it('should parse form-urlencoded body', () => {
      const request = createTestRequest({
        headers: {
          'Content-Type': ['application/x-www-form-urlencoded'],
        },
        body: 'key=value&other=123',
      })

      expect(request.body).toEqual({ key: ['value'], other: ['123'] })
    })

    it('should keep repeated form fields and decode names and values', () => {
      const request = createTestRequest({
        headers: {
          'Content-Type': ['application/x-www-form-urlencoded; charset=utf-8'],
        },
        body: 'tag=a&tag=b&full+name=Jane+Doe&note=50%25+off&empty=&__proto__=x',
      })

      const body = request.body as Record<string, string[]>
      expect(body).toEqual({
        tag: ['a', 'b'],
        'full name': ['Jane Doe'],
        note: ['50% off'],
        empty: [''],
        ['__proto__']: ['x'],
      })
      expect(Object.hasOwn(body, '__proto__')).toBe(true)
      expect(Object.getPrototypeOf(body)).toBe(Object.prototype)
    })

    it('should parse an empty form body', () => {
      const request = createTestRequest({
        headers: { 'Content-Type': ['application/x-www-form-urlencoded'] },
        body: '',
      })
      expect(request.body).toEqual({})
    })

    it('should use the body parsers of the request', () => {
      const bodyParsers = createBodyParserRegistry(defaultBodyParsers).register(
        ['text/csv'],
        (body: HttpRequestBody) => {
          if (typeof body !== 'string') {
            throw new Error('Unable to parse a non-string request body.')
          }
          return body.split(',')
        },
      )

      const csv = createTestRequest({ headers: { 'Content-Type': ['text/csv'] }, body: 'a,b,c' }, { bodyParsers })
      expect(csv.body).toEqual(['a', 'b', 'c'])

      // The copied default parsers still work
      const json = createTestRequest(
        { headers: { 'Content-Type': ['application/json'] }, body: '{"a":1}' },
        { bodyParsers },
      )
      expect(json.body).toEqual({ a: 1 })

      // Other requests and the default registry do not see the parser
      expect(defaultBodyParsers.getParser('text/csv')).toBeUndefined()
      const other = createTestRequest({ headers: { 'Content-Type': ['text/csv'] }, body: 'a,b,c' })
      expect(() => other.body).toThrow("The media type 'text/csv' of the request body is not supported")
    })

    it('should throw UnsupportedMediaTypeError (415) when parsing body without content type', () => {
      const request = createTestRequest({
        body: '{"key": "value"}',
      })

      expect(() => request.body).toThrow(UnsupportedMediaTypeError)
      expect(() => request.body).toThrow('The request body has no Content-Type header')
    })

    it('should throw when parsing body with unsupported media type', () => {
      const request = createTestRequest({
        headers: {
          'Content-Type': ['application/unknown'],
        },
        body: 'some data',
      })

      expect(() => request.body).toThrow(UnsupportedMediaTypeError)
      expect(() => request.body).toThrow("The media type 'application/unknown' of the request body is not supported")
    })

    it('should throw InvalidRequestBodyError (400) with the cause when the parser fails', () => {
      const request = createTestRequest({ headers: { 'Content-Type': ['application/json'] }, body: '{"key": ' })
      let error: unknown
      try {
        void request.body
      } catch (thrown: unknown) {
        error = thrown
      }
      expect(error).toBeInstanceOf(InvalidRequestBodyError)
      expect(error).toMatchObject({ statusCode: 400, mediaType: 'application/json' })
      expect((error as Error).cause).toBeInstanceOf(SyntaxError)
    })

    it('should parse a JSON and a form-urlencoded body that comes as bytes', () => {
      const bytes = (text: string) => new TextEncoder().encode(text)
      const json = createTestRequest({
        headers: { 'Content-Type': [MediaType.Json] },
        body: bytes('{"item":"büch"}'),
      })
      const form = createTestRequest({
        headers: { 'Content-Type': ['application/x-www-form-urlencoded'] },
        body: bytes('a=1&a=2&b=%C3%BC'),
      })

      expect(json.body).toEqual({ item: 'büch' })
      expect(form.body).toEqual({ a: ['1', '2'], b: ['ü'] })
    })

    it('should throw for bytes that are not UTF-8', () => {
      const request = createTestRequest({
        headers: { 'Content-Type': [MediaType.Json] },
        body: new Uint8Array([0x7b, 0xff, 0x7d]),
      })

      expect(() => request.body).toThrow(InvalidRequestBodyError)
    })
  })

  describe('Query Parameters', () => {
    describe('getQueryParameter', () => {
      it('should get a single query parameter', () => {
        const request = createTestRequest({
          url: 'https://example.com/api?name=value',
        })
        expect(request.getQueryParameter('name')).toBe('value')
        expect(request.getQueryParameter('missing')).toBeUndefined()
      })

      it('should get first value when multiple values exist', () => {
        const request = createTestRequest({
          url: 'https://example.com/api?name=value1&name=value2',
        })
        expect(request.getQueryParameter('name')).toBe('value1')
      })

      it('should handle URL encoded values', () => {
        const request = createTestRequest({
          url: 'https://example.com/api?name=hello%20world&special=%26%3D%3F',
        })
        expect(request.getQueryParameter('name')).toBe('hello world')
        expect(request.getQueryParameter('special')).toBe('&=?')
      })

      it('should handle empty values', () => {
        const request = createTestRequest({
          url: 'https://example.com/api?empty=&name=value',
        })
        expect(request.getQueryParameter('empty')).toBe('')
      })
    })

    describe('getQueryParameters', () => {
      it('should get all values for a query parameter', () => {
        const request = createTestRequest({
          url: 'https://example.com/api?name=value1&name=value2&name=value3',
        })
        expect(request.getQueryParameters('name')).toEqual(['value1', 'value2', 'value3'])
      })

      it('should return empty array for missing parameter', () => {
        const request = createTestRequest()
        expect(request.getQueryParameters('missing')).toEqual([])
      })

      it('should handle empty values', () => {
        const request = createTestRequest({
          url: 'https://example.com/api?empty=&name=value',
        })
        expect(request.getQueryParameters('empty')).toEqual([''])
      })
    })

    describe('Complex URL Handling', () => {
      it('should handle complex query strings', () => {
        const request = createTestRequest({
          url: 'https://example.com/api?filter=name%3Dtest&sort=-created&fields=id,name&page=1&limit=10',
        })
        expect(request.getQueryParameter('filter')).toBe('name=test')
        expect(request.getQueryParameter('sort')).toBe('-created')
        expect(request.getQueryParameter('fields')).toBe('id,name')
        expect(request.getQueryParameter('page')).toBe('1')
        expect(request.getQueryParameter('limit')).toBe('10')
      })

      it('should handle plus signs in URLs', () => {
        const request = createTestRequest({
          url: 'https://example.com/api?query=hello+world',
        })
        expect(request.getQueryParameter('query')).toBe('hello world')
      })

      it('should handle special characters in parameter names', () => {
        const request = createTestRequest({
          url: 'https://example.com/api?special.param=value&special[param]=value2',
        })
        expect(request.getQueryParameter('special.param')).toBe('value')
        expect(request.getQueryParameter('special[param]')).toBe('value2')
      })
    })
  })
})

describe('HttpApiRequest trace context', () => {
  it('reads the W3C trace context from the request headers', () => {
    const request = createTestRequest({
      headers: {
        Traceparent: ['00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'],
        tracestate: ['congo=t61rcWkgMzE', 'rojo=00f067aa0ba902b7'],
      },
    })
    expect(request.traceContext).toEqual({
      traceId: '0af7651916cd43dd8448eb211c80319c',
      spanId: 'b7ad6b7169203331',
      traceFlags: 1,
      traceState: 'congo=t61rcWkgMzE,rojo=00f067aa0ba902b7',
    })
  })
})

describe('HttpApiRequest body', () => {
  const json = { 'Content-Type': ['application/json'] }

  it('parses the body once and returns the same object', () => {
    let calls = 0
    const bodyParsers = createBodyParserRegistry().register(['application/json'], (body) => {
      calls++
      return JSON.parse(body as string)
    })
    const request = createTestRequest({ headers: json, body: '{"a":1}' }, { bodyParsers })
    const body = request.body as { a: number }
    body.a = 2
    expect(request.body).toBe(body)
    expect(request.body).toEqual({ a: 2 })
    expect(calls).toBe(1)
  })

  it('parses again after a failure', () => {
    let calls = 0
    const bodyParsers = createBodyParserRegistry().register(['application/json'], () => {
      calls++
      throw new Error('bad')
    })
    const request = createTestRequest({ headers: json, body: '{' }, { bodyParsers })
    expect(() => request.body).toThrow(InvalidRequestBodyError)
    expect(() => request.body).toThrow(InvalidRequestBodyError)
    expect(calls).toBe(2)
  })

  it('defaults the maximum body size to 4.5 MB', () => {
    expect(DEFAULT_MAX_BODY_SIZE).toBe(4_500_000)
    const atLimit = `"${'a'.repeat(DEFAULT_MAX_BODY_SIZE - 2)}"`
    expect((createTestRequest({ headers: json, body: atLimit }).body as string).length).toBe(DEFAULT_MAX_BODY_SIZE - 2)
    const overLimit = `"${'a'.repeat(DEFAULT_MAX_BODY_SIZE - 1)}"`
    expect(() => createTestRequest({ headers: json, body: overLimit }).body).toThrow(ContentTooLargeError)
  })

  it('measures a string body in UTF-8 bytes', () => {
    // 'é' is 2 bytes, '€' is 3 bytes, '😀' (a surrogate pair) is 4 bytes
    for (const [body, bytes] of [
      ['"é"', 4],
      ['"€"', 5],
      ['"😀"', 6],
    ] as const) {
      expect(createTestRequest({ headers: json, body }, { maxBodySize: bytes }).body).toBeDefined()
      expect(() => createTestRequest({ headers: json, body }, { maxBodySize: bytes - 1 }).body).toThrow(
        'Request body is larger than the maximum of',
      )
    }
  })

  it('measures a binary body in bytes', () => {
    const bodyParsers = createBodyParserRegistry().register(['application/octet-stream'], (body) => body)
    const headers = { 'Content-Type': ['application/octet-stream'] }
    const body = new Uint8Array(10)
    expect(createTestRequest({ headers, body }, { bodyParsers, maxBodySize: 10 }).body).toBe(body)
    const error = (() => {
      try {
        return createTestRequest({ headers, body }, { bodyParsers, maxBodySize: 9 }).body
      } catch (e) {
        return e
      }
    })()
    expect(error).toBeInstanceOf(ContentTooLargeError)
    expect(error).toMatchObject({ statusCode: 413, maxBodySize: 9, name: 'ContentTooLargeError' })
  })

  it('has no limit with Infinity', () => {
    const body = `"${'a'.repeat(DEFAULT_MAX_BODY_SIZE)}"`
    expect(createTestRequest({ headers: json, body }, { maxBodySize: Infinity }).body).toBeDefined()
  })
})
