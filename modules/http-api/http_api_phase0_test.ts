import { describe, expect, it } from 'vitest'

import { HttpApiRequest } from './request.ts'
import { createRegexRouteMatcher, createTrieRouteMatcher } from './request_routes.ts'
import { HttpApiResponse } from './response.ts'

describe('TrieRouteMatcher specificity and backtracking', () => {
  const matcher = createTrieRouteMatcher([
    '/users/me/settings',
    '/users/{id}/orders',
    '/users/{id}',
    '/files/{path+}',
    '/files/readme',
    '/{proxy+}',
  ])

  it('prefers a literal segment, and goes back to the parameter when the literal branch fails', () => {
    expect(matcher.match('/users/me/settings')?.route).toBe('/users/me/settings')
    expect(matcher.match('/users/me/orders')).toEqual({
      route: '/users/{id}/orders',
      path: '/users/me/orders',
      parameters: { id: 'me' },
    })
    expect(matcher.match('/users/42')?.parameters).toEqual({ id: '42' })
  })

  it('matches one or more segments with a greedy parameter, after the more specific routes', () => {
    expect(matcher.match('/files/readme')?.route).toBe('/files/readme')
    expect(matcher.match('/files/docs/a/b.txt')).toEqual({
      route: '/files/{path+}',
      path: '/files/docs/a/b.txt',
      parameters: { path: 'docs/a/b.txt' },
    })
    expect(matcher.match('/users/42/orders/7')).toEqual({
      route: '/{proxy+}',
      path: '/users/42/orders/7',
      parameters: { proxy: 'users/42/orders/7' },
    })
  })

  it('does not match a greedy parameter with zero segments', () => {
    expect(createTrieRouteMatcher(['/files/{path+}']).match('/files')).toBeUndefined()
    expect(matcher.match('/')).toBeUndefined()
  })

  it('keeps the parameters of the branch that matched', () => {
    const m = createTrieRouteMatcher(['/a/{x}/b/{y}', '/a/{z}/{rest+}'])
    expect(m.match('/a/1/b/2')?.parameters).toEqual({ x: '1', y: '2' })
    expect(m.match('/a/1/c/2')?.parameters).toEqual({ z: '1', rest: 'c/2' })
  })

  it('rejects invalid and duplicate greedy routes', () => {
    expect(() => createTrieRouteMatcher(['/a/{p+}/b'])).toThrow(
      "Invalid route '/a/{p+}/b': greedy placeholder '{p+}' must be the last segment",
    )
    expect(() => createTrieRouteMatcher(['/a/x{p+}'])).toThrow(
      "Invalid route '/a/x{p+}': greedy placeholder '{p+}' must be a whole segment",
    )
    expect(() => createTrieRouteMatcher(['/a/{p+}', '/a/{q+}'])).toThrow(
      "Duplicate route: '/a/{q+}' matches the same paths as '/a/{p+}'",
    )
    expect(() => createTrieRouteMatcher(['/a/{+}'])).toThrow("'' is not a valid parameter name")
  })
})

describe('RegexRouteMatcher greedy parameter', () => {
  it('matches the rest of the path', () => {
    const matcher = createRegexRouteMatcher(['/files/readme', '/files/{path+}'])
    expect(matcher.match('/files/readme')?.route).toBe('/files/readme')
    expect(matcher.match('/files/a/b')?.parameters).toEqual({ path: 'a/b' })
    expect(() => createRegexRouteMatcher(['/a/{p+}', '/a/{q+}'])).toThrow('Duplicate route')
  })
})

describe('HttpApiRequest ids', () => {
  const raw = (headers: Record<string, string[]> = {}, requestId?: string) => ({
    method: 'GET',
    url: 'https://example.com/a',
    headers,
    requestId,
  })

  it('uses the platform request id first, then the header, then a new id', () => {
    expect(new HttpApiRequest({ raw: raw({ 'X-Request-Id': ['from-header'] }, 'from-platform') }).requestId).toBe(
      'from-platform',
    )
    expect(new HttpApiRequest({ raw: raw({ 'X-Request-Id': ['from-header'] }) }).requestId).toBe('from-header')
    expect(new HttpApiRequest({ raw: raw(), generateId: () => 'generated' }).requestId).toBe('generated')
    expect(new HttpApiRequest({ raw: raw() }).requestId).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('uses the correlation header, or the request id', () => {
    const request = new HttpApiRequest({ raw: raw({ 'X-Correlation-Id': ['flow-1'] }, 'r1') })
    expect(request.correlationId).toBe('flow-1')
    expect(new HttpApiRequest({ raw: raw({}, 'r2') }).correlationId).toBe('r2')
  })

  it('ignores header ids with an unsafe form', () => {
    const request = new HttpApiRequest({
      raw: raw({ 'X-Request-Id': ['bad id\nINFO forged'], 'X-Correlation-Id': ['a', 'b'] }),
      generateId: () => 'safe',
    })
    expect(request.requestId).toBe('safe')
    expect(request.correlationId).toBe('safe')
    expect(
      new HttpApiRequest({ raw: raw({ 'X-Request-Id': ['x'.repeat(129)] }), generateId: () => 'g' }).requestId,
    ).toBe('g')
  })
})

describe('HttpApiResponse audit detail', () => {
  it('keeps the audit detail out of the enumerable fields, the headers and the body', () => {
    const response = HttpApiResponse.of({
      statusCode: 403,
      headers: {},
      body: { message: 'Forbidden' },
      auditDetail: { reason: 'missing role admin' },
    })
    expect(response.getAuditDetail()).toEqual({ reason: 'missing role admin' })
    expect(Object.isFrozen(response.getAuditDetail())).toBe(true)
    expect(JSON.stringify(response)).not.toContain('missing role')
    expect(Object.keys(response)).not.toContain('auditDetail')

    response.addAuditDetail({ user: 'alice', reason: 'replaced' })
    expect(response.getAuditDetail()).toEqual({ reason: 'replaced', user: 'alice' })
  })

  it('has no audit detail by default', () => {
    expect(HttpApiResponse.of({ statusCode: 204, headers: {} }).getAuditDetail()).toBeUndefined()
  })
})

describe('HttpApiRequest.withRoute', () => {
  it('copies the request with the route, and keeps the parsed body', () => {
    const request = new HttpApiRequest<{ a: number }>({
      raw: {
        method: 'POST',
        url: 'https://x/orders/7',
        headers: { 'Content-Type': ['application/json'] },
        body: '{"a":1}',
      },
    })
    const body = request.body
    const routed = request.withRoute({ route: '/orders/{id}', path: '/orders/7', parameters: { id: '7' } })
    expect(routed.route).toBe('/orders/{id}')
    expect(routed.getPathParameter('id')).toBe('7')
    expect(routed.requestId).toBe(request.requestId)
    expect(routed.body).toBe(body)
    expect(request.route).toBeUndefined()
  })
})

describe('HttpApiRequest.withPrincipal', () => {
  it('copies the request with the principal, and keeps the route, the ids and the parsed body', () => {
    const request = new HttpApiRequest<{ a: number }, { user: string }>({
      raw: {
        method: 'POST',
        url: 'https://x/orders/7',
        headers: { 'Content-Type': ['application/json'] },
        body: '{"a":1}',
      },
    }).withRoute({ route: '/orders/{id}', path: '/orders/7', parameters: { id: '7' } })
    const body = request.body
    const signed = request.withPrincipal({ user: 'ann' })
    expect(signed.principal).toEqual({ user: 'ann' })
    expect(signed.route).toBe('/orders/{id}')
    expect(signed.getPathParameter('id')).toBe('7')
    expect(signed.requestId).toBe(request.requestId)
    expect(signed.body).toBe(body)
    expect(request.principal).toBeUndefined()
    expect(signed.withPrincipal(undefined).principal).toBeUndefined()
  })
})
