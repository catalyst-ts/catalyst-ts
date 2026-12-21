import { runInEventScope } from '@catalyst-ts/async-context'
import { AuditableError, auditDetailOf } from '@catalyst-ts/audit'
import { createFilterChain, type Filter, SchemaValidationError } from '@catalyst-ts/filters'
import {
  ContentTooLargeError,
  HttpApiRequest,
  type HttpApiResponse,
  InvalidRequestBodyError,
  NotAcceptableError,
  UnsupportedMediaTypeError,
} from '@catalyst-ts/http-api'
import type { SecurityPrincipal } from '@catalyst-ts/principal-api'
import { createRegistry, Scope } from '@catalyst-ts/registry'
import {
  catalogRoutes,
  createComponentCatalog,
  defineComponent,
  defineMapping,
  mappedRoutes,
  registerComponents,
  Stereotype,
} from '@catalyst-ts/stereotypes'
import { TraceContextAPI } from '@catalyst-ts/trace-context'
import { describe, expect, it, vi } from 'vitest'

import { createCorsFilter } from './cors_filter.ts'
import { createHttpDispatcher } from './dispatcher.ts'
import { createHealthFilter, createMetadataFilter } from './endpoint_filters.ts'
import { createErrorFilter } from './error_filter.ts'
import { HttpError, PROBLEM_JSON, problemResponse, statusTitle } from './problem.ts'

type Request = HttpApiRequest<unknown, SecurityPrincipal>

function request(method: string, path: string, headers: Record<string, string[]> = {}, body?: string): Request {
  return new HttpApiRequest({
    raw: { method, url: `https://api.example.com${path}`, headers, body, requestId: 'req-1' },
  })
}

const json = (response: HttpApiResponse) => JSON.parse(response.rawBody as string)

const ok = (body: unknown) => async () => ({ statusCode: 200, headers: {}, body })

describe('HttpError and problem details', () => {
  it('gives each audience its own part', () => {
    const error = new HttpError(409, {
      message: 'Order o-1 of customer c-7 is paid',
      detail: 'The order is already paid',
      type: 'https://example.com/problems/paid',
      extensions: { orderId: 'o-1' },
      auditDetail: { customer: 'c-7' },
    })
    expect(error.message).toBe('Order o-1 of customer c-7 is paid')
    expect(error.toProblem()).toEqual({
      orderId: 'o-1',
      type: 'https://example.com/problems/paid',
      title: 'Conflict',
      status: 409,
      detail: 'The order is already paid',
    })
    expect(error.getAuditDetail()).toEqual({ customer: 'c-7' })
    expect(JSON.stringify(error.toProblem())).not.toContain('c-7')
  })

  it('has helpers and checks the status', () => {
    expect(HttpError.notFound('No order').toProblem()).toEqual({ title: 'Not Found', status: 404, detail: 'No order' })
    expect(HttpError.methodNotAllowed(['GET', 'POST']).headers).toEqual({ Allow: 'GET, POST' })
    expect(HttpError.tooManyRequests(30).headers).toEqual({ 'Retry-After': '30' })
    expect(HttpError.badRequest().message).toBe('Bad Request')
    expect(HttpError.unauthorized().status).toBe(401)
    expect(HttpError.forbidden().status).toBe(403)
    expect(HttpError.conflict().status).toBe(409)
    expect(HttpError.unprocessable().title).toBe('Unprocessable Content')
    expect(statusTitle(499)).toBe('Error')
    expect(() => new HttpError(200)).toThrow("Invalid HTTP error status: '200'")
  })

  it('makes an application/problem+json response', () => {
    const response = problemResponse({ title: 'Gone', status: 410 }, { 'retry-after': '5' })
    expect(response.statusCode).toBe(410)
    expect(response.headers['Content-Type']).toEqual([PROBLEM_JSON])
    expect(response.headers['Retry-After']).toEqual(['5'])
    expect(json(response)).toEqual({ title: 'Gone', status: 410 })
  })
})

describe('HttpDispatcher', () => {
  const dispatcher = () =>
    createHttpDispatcher()
      .route('GET', '/orders', ok(['o-1']))
      .route('POST', '/orders', async () => ({ statusCode: 201, headers: {}, body: { id: 'o-2' } }))
      .route('GET', '/orders/{id}', async (r) => ({ statusCode: 200, headers: {}, body: { id: r.pathParameters.id } }))
      .route('GET', '/files/{path+}', async (r) => ({ statusCode: 200, headers: {}, body: r.pathParameters }))

  it('routes by path and method, with path parameters', async () => {
    const d = dispatcher()
    expect(json(await d.dispatch(request('GET', '/orders/o-9')))).toEqual({ id: 'o-9' })
    expect((await d.dispatch(request('POST', '/orders'))).statusCode).toBe(201)
    expect(json(await d.dispatch(request('GET', '/files/a/b.txt')))).toEqual({ path: 'a/b.txt' })
  })

  it('uses a route matched at parse time', async () => {
    const d = dispatcher()
    const parsed = new HttpApiRequest<unknown, SecurityPrincipal>({
      raw: { method: 'GET', url: 'https://x/orders/o-3', headers: {} },
      matchRoute: d.matchRoute,
    })
    expect(parsed.route).toBe('/orders/{id}')
    expect(json(await d.dispatch(parsed))).toEqual({ id: 'o-3' })
  })

  it('gives 404, and 405 with Allow', async () => {
    const d = dispatcher()
    await expect(d.dispatch(request('GET', '/nothing'))).rejects.toMatchObject({ status: 404 })
    await expect(d.dispatch(request('DELETE', '/orders'))).rejects.toMatchObject({
      status: 405,
      headers: { Allow: 'GET, HEAD, OPTIONS, POST' },
    })
  })

  it('answers HEAD with the GET headers and no body, and OPTIONS with Allow', async () => {
    const d = dispatcher()
    const head = await d.dispatch(request('HEAD', '/orders'))
    expect(head.statusCode).toBe(200)
    expect(head.rawBody).toBeUndefined()
    expect(head.headers['Content-Type']).toEqual(['application/json'])
    const options = await d.dispatch(request('OPTIONS', '/orders/1'))
    expect(options.statusCode).toBe(204)
    expect(options.headers.Allow).toEqual(['GET, HEAD, OPTIONS'])
  })

  it('cancels a stream body for HEAD', async () => {
    let canceled = false
    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        canceled = true
      },
    })
    const d = createHttpDispatcher().route('GET', '/events', async () => ({
      statusCode: 200,
      headers: {},
      body: stream,
    }))
    const head = await d.dispatch(request('HEAD', '/events'))
    expect(head.rawBody).toBeUndefined()
    expect(head.headers['Content-Type']).toEqual(['application/octet-stream'])
    expect(canceled).toBe(true)
  })

  it('negotiates the content type with the Accept header', async () => {
    const d = dispatcher()
    await expect(d.dispatch(request('GET', '/orders', { Accept: ['text/csv'] }))).rejects.toBeInstanceOf(
      NotAcceptableError,
    )
  })

  it('rejects duplicate routes and versions without a version header', () => {
    expect(() => dispatcher().route('GET', '/orders', ok(1))).toThrow("Route already has a handler: 'GET /orders'")
    expect(() => createHttpDispatcher().route('GET', '/a', ok(1), { version: '1' })).toThrow(
      "Route 'GET /a' has a version, but the dispatcher has no version header",
    )
  })

  it('selects the version with a header', async () => {
    const d = createHttpDispatcher({ versionHeader: 'Api-Version' })
      .route('GET', '/orders', ok('v1'), { version: '1' })
      .route('GET', '/orders', ok('v2'), { version: '2' })
      .route('GET', '/orders', ok('v10'), { version: '10' })
    const v2 = await d.dispatch(request('GET', '/orders', { 'Api-Version': ['2'] }))
    expect(json(v2)).toBe('v2')
    expect(v2.headers['api-version']).toEqual(['2'])
    expect(v2.headers.Vary).toEqual(['Api-Version'])
    expect(json(await d.dispatch(request('GET', '/orders')))).toBe('v10')
    await expect(d.dispatch(request('GET', '/orders', { 'Api-Version': ['3'] }))).rejects.toMatchObject({
      status: 400,
      extensions: { supportedVersions: ['1', '2', '10'] },
    })

    const pinned = createHttpDispatcher({ versionHeader: 'Api-Version', defaultVersion: '1' })
      .route('GET', '/a', ok('v1'), { version: '1' })
      .route('GET', '/a', ok('v2'), { version: '2' })
    expect(json(await pinned.dispatch(request('GET', '/a')))).toBe('v1')
  })

  it('adds the mapped methods of a controller', async () => {
    class OrderController {
      readonly prefix = 'order'
      async get(r: Request) {
        return { statusCode: 200, headers: {}, body: `${this.prefix} ${r.pathParameters.id}` }
      }
      async change(r: Request) {
        return { statusCode: 200, headers: {}, body: `${r.method} ${r.pathParameters.id}` }
      }
    }
    const catalog = createComponentCatalog()
    defineComponent(OrderController, { stereotype: Stereotype.Controller, metadata: { path: 'v1' }, catalog })
    defineMapping(OrderController, 'get', 'orders/{id}', { method: 'GET' })
    defineMapping(OrderController, 'change', 'orders/{id}', { method: ['PUT', 'PATCH'] })

    const d = createHttpDispatcher().addRoutes(mappedRoutes(OrderController, () => new OrderController()))
    expect(json(await d.dispatch(request('GET', '/v1/orders/7')))).toBe('order 7')
    expect(json(await d.dispatch(request('PATCH', '/v1/orders/7')))).toBe('PATCH 7')
    expect(d.routes().map((r) => `${r.method} ${r.pattern} ${String(r.metadata.handler)}`)).toEqual([
      'GET /v1/orders/{id} get',
      'PUT /v1/orders/{id} change',
      'PATCH /v1/orders/{id} change',
    ])

    class NoMethod {
      async run() {
        return { statusCode: 204, headers: {} }
      }
    }
    defineMapping(NoMethod, 'run', 'run')
    expect(() => createHttpDispatcher().addRoutes(mappedRoutes(NoMethod, () => new NoMethod()))).toThrow(
      "Mapping 'run' of 'NoMethod' has no HTTP method",
    )
    expect(() =>
      createHttpDispatcher().addRoutes([{ pattern: 'x', metadata: {}, handler: async () => ({ statusCode: 204 }) }]),
    ).toThrow("Route 'x' has no HTTP method")
  })

  it('adds route definitions with a path prefix', async () => {
    const d = createHttpDispatcher().addRoutes(
      [
        {
          pattern: 'ping',
          metadata: { method: 'GET', path: 'v1' },
          handler: async () => ({ statusCode: 200, body: 'pong' }),
        },
      ],
      { path: 'v2' },
    )
    expect(d.routes().map((r) => `${r.method} ${r.pattern}`)).toEqual(['GET /v2/ping'])
  })

  it('adds the controllers of a catalog from the registry, one instance per request', async () => {
    const created = vi.fn()
    class PingController {
      constructor() {
        created()
      }
      async ping() {
        return { statusCode: 200, headers: {}, body: 'pong' }
      }
    }
    const catalog = createComponentCatalog()
    defineComponent(PingController, { stereotype: Stereotype.Controller, name: 'ping', scope: Scope.Event, catalog })
    defineMapping(PingController, 'ping', 'ping', { method: 'GET' })
    const registry = createRegistry()
    registerComponents(registry, { catalog })

    // The default: the registry uses the active event scope, which the runtime adapters open for each request
    const d = createHttpDispatcher().addRoutes(catalogRoutes(registry, { catalog }))
    const inScope = async (eventId: string) =>
      await runInEventScope({ eventId, trigger: 'http' }, async () => await d.dispatch(request('GET', '/ping')))
    expect(json(await inScope('r1'))).toBe('pong')
    await inScope('r2')
    expect(created).toHaveBeenCalledTimes(2)

    // An explicit registry event for each request
    const explicit = createHttpDispatcher().addRoutes(
      catalogRoutes(registry, { catalog, event: (r: Request) => ({ eventId: r.requestId }) }),
    )
    await explicit.dispatch(
      new HttpApiRequest({ raw: { method: 'GET', url: 'https://x/ping', headers: {}, requestId: 'r3' } }),
    )
    expect(created).toHaveBeenCalledTimes(3)
  })
})

describe('HttpFilter', () => {
  it('is a filter of @catalyst-ts/filters', () => {
    // A type test: this package declares the shape itself, and these assignments check that it still fits
    const filters: Filter<HttpApiRequest<unknown, SecurityPrincipal>, HttpApiResponse, undefined>[] = [
      createErrorFilter<SecurityPrincipal, undefined>(),
      createCorsFilter<SecurityPrincipal, undefined>({ origins: ['https://a.example'] }),
      createHealthFilter<SecurityPrincipal, undefined>({ check: async () => ({ status: 'OK' }) }),
      createMetadataFilter<SecurityPrincipal, undefined>({ document: async () => ({}) }),
    ]
    expect(filters).toHaveLength(4)
  })
})

describe('createErrorFilter', () => {
  const chain = (error: unknown, mapError?: (error: unknown) => HttpError | undefined) =>
    createFilterChain<Request, HttpApiResponse, undefined>()
      .use<Request, HttpApiResponse>(createErrorFilter({ mapError }))
      .to(async () => {
        throw error
      })

  it('sends an HttpError as problem details, with its headers and audit detail', async () => {
    const error = HttpError.methodNotAllowed(['GET'], { auditDetail: { tried: 'DELETE' } })
    const response = await chain(error).execute(request('DELETE', '/x'), undefined)
    expect(response.statusCode).toBe(405)
    expect(response.headers.Allow).toEqual(['GET'])
    expect(json(response)).toEqual({ title: 'Method Not Allowed', status: 405, requestId: 'req-1' })
    expect(response.getAuditDetail()).toEqual({ tried: 'DELETE' })
  })

  it('adds the trace id of the active span, or of the request, to the problem details', async () => {
    const traceId = '0af7651916cd43dd8448eb211c80319c'
    TraceContextAPI.setGlobalProvider({ active: () => ({ traceId, spanId: 'b7ad6b7169203331', traceFlags: 1 }) })
    try {
      const response = await chain(new Error('x')).execute(request('GET', '/x'), undefined)
      expect(json(response)).toEqual({ title: 'Internal Server Error', status: 500, requestId: 'req-1', traceId })
    } finally {
      TraceContextAPI.disable()
    }

    const traced = request('GET', '/x', { traceparent: ['00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'] })
    const response = await chain(new Error('x')).execute(traced, undefined)
    expect(json(response)).toMatchObject({ traceId: '4bf92f3577b34da6a3ce929d0e0e4736' })
  })

  it('sends a SchemaValidationError as 422, with one error for each issue', async () => {
    const error = new SchemaValidationError([
      { message: 'Expected a string', path: ['item'] },
      { message: 'Too small', path: ['lines', 0, { key: 'quantity' }] },
    ])
    const response = await chain(error).execute(request('POST', '/x'), undefined)
    expect(response.statusCode).toBe(422)
    expect(json(response)).toEqual({
      title: 'Unprocessable Content',
      status: 422,
      detail: 'The request is not valid.',
      errors: [
        { detail: 'Expected a string', pointer: '#/item' },
        { detail: 'Too small', pointer: '#/lines/0/quantity' },
      ],
      requestId: 'req-1',
    })
  })

  it('shares the audit detail with @catalyst-ts/audit by shape, in both directions', async () => {
    // The audit filter reads the detail of an HttpError, which does not extend AuditableError
    const httpError = HttpError.conflict('paid', { auditDetail: { order: 'o-1' } })
    expect(httpError).not.toBeInstanceOf(AuditableError)
    expect(auditDetailOf(httpError)).toEqual({ order: 'o-1' })

    // The error filter copies the detail of an AuditableError to the response
    const response = await chain(new AuditableError('refused', { auditDetail: { account: 'a-1' } })).execute(
      request('GET', '/x'),
      undefined,
    )
    expect(response.getAuditDetail()).toEqual({ account: 'a-1' })
  })

  it('hides the details of an unknown error', async () => {
    const response = await chain(new Error('password=secret')).execute(request('GET', '/x'), undefined)
    expect(response.statusCode).toBe(500)
    expect(response.rawBody).not.toContain('secret')
    expect(json(response)).toEqual({ title: 'Internal Server Error', status: 500, requestId: 'req-1' })
  })

  it('maps http-api errors and errors of your own', async () => {
    const status = async (error: Error) => (await chain(error).execute(request('GET', '/x'), undefined)).statusCode
    expect(await status(new InvalidRequestBodyError('application/json', { cause: new SyntaxError('x') }))).toBe(400)
    expect(await status(new NotAcceptableError(['application/json']))).toBe(406)
    expect(await status(new ContentTooLargeError(10))).toBe(413)
    expect(await status(new UnsupportedMediaTypeError('text/csv'))).toBe(415)
    const notAcceptable = await chain(new NotAcceptableError(['application/json'])).execute(
      request('GET', '/x'),
      undefined,
    )
    expect(json(notAcceptable)).toMatchObject({ status: 406, supported: ['application/json'] })

    // Known by the name and the status, not by the class, so a second copy of http-api works
    const copy = Object.assign(new Error('The media type is not supported'), {
      name: 'UnsupportedMediaTypeError',
      statusCode: 415,
    })
    expect(await status(copy)).toBe(415)
    // A name with another status is not a request error
    expect(await status(Object.assign(new Error('x'), { name: 'ContentTooLargeError', statusCode: 500 }))).toBe(500)
    class Missing extends Error {}
    const mapped = await chain(new Missing('m'), (e) =>
      e instanceof Missing ? HttpError.notFound() : undefined,
    ).execute(request('GET', '/x'), undefined)
    expect(mapped.statusCode).toBe(404)
  })
})

describe('createCorsFilter', () => {
  const build = (filter: Filter<Request, HttpApiResponse, undefined>, target = vi.fn(ok('data'))) => ({
    target,
    chain: createFilterChain<Request, HttpApiResponse, undefined>()
      .use<Request, HttpApiResponse>(filter)
      .use<Request, HttpApiResponse>(createErrorFilter())
      .to(async (r) => await createHttpDispatcher().route('GET', '/data', target).dispatch(r)),
  })
  const preflight = (origin: string) =>
    request('OPTIONS', '/data', { Origin: [origin], 'Access-Control-Request-Method': ['GET'] })

  it('answers a preflight before the other filters and the target', async () => {
    const { chain, target } = build(createCorsFilter({ origins: ['https://app.example.com'], credentials: true }))
    const response = await chain.execute(preflight('https://app.example.com'), undefined)
    expect(response.statusCode).toBe(204)
    expect(response.headers).toMatchObject({
      'Access-Control-Allow-Origin': ['https://app.example.com'],
      'Access-Control-Allow-Credentials': ['true'],
      'Access-Control-Allow-Methods': ['GET, HEAD, POST, PUT, PATCH, DELETE'],
      'Access-Control-Allow-Headers': ['Authorization, Content-Type, Accept'],
      'Access-Control-Max-Age': ['600'],
      Vary: ['Origin'],
    })
    expect(target).not.toHaveBeenCalled()

    const refused = await chain.execute(preflight('https://evil.example.com'), undefined)
    expect(refused.statusCode).toBe(204)
    expect(refused.headers['Access-Control-Allow-Origin']).toBeUndefined()
  })

  it('adds the headers to normal and error responses', async () => {
    const { chain } = build(
      createCorsFilter({ origins: (o) => o.endsWith('.example.com'), exposeHeaders: ['X-Total'] }),
    )
    const response = await chain.execute(request('GET', '/data', { Origin: ['https://a.example.com'] }), undefined)
    expect(response.headers['Access-Control-Allow-Origin']).toEqual(['https://a.example.com'])
    expect(response.headers['Access-Control-Expose-Headers']).toEqual(['X-Total'])
    expect(response.headers.Vary).toEqual(['Origin'])

    const missing = await chain.execute(request('GET', '/none', { Origin: ['https://a.example.com'] }), undefined)
    expect(missing.statusCode).toBe(404)
    expect(missing.headers['Access-Control-Allow-Origin']).toEqual(['https://a.example.com'])

    const any = build(createCorsFilter({ origins: '*' }))
    const star = await any.chain.execute(request('GET', '/data', { Origin: ['https://x.org'] }), undefined)
    expect(star.headers['Access-Control-Allow-Origin']).toEqual(['*'])
    expect(() => createCorsFilter({ origins: '*', credentials: true })).toThrow(
      "CORS credentials need a list of origins, not '*'",
    )
  })
})

describe('createHealthFilter and createMetadataFilter', () => {
  const chain = (filter: Filter<Request, HttpApiResponse, undefined>) =>
    createFilterChain<Request, HttpApiResponse, undefined>()
      .use<Request, HttpApiResponse>(filter)
      .to(async () => await createHttpDispatcher().route('GET', '/x', ok('target')).dispatch(request('GET', '/x')))

  it('answers the health endpoint with 200 or 503', async () => {
    let status: 'OK' | 'ERROR' = 'OK'
    const c = chain(createHealthFilter({ check: async () => ({ status, dependencies: [{ key: 'db' }] }) }))
    const healthy = await c.execute(request('GET', '/health'), undefined)
    expect(healthy.statusCode).toBe(200)
    expect(healthy.headers['Cache-Control']).toEqual(['no-store'])
    expect(json(healthy)).toEqual({ status: 'OK', dependencies: [{ key: 'db' }] })
    status = 'ERROR'
    expect((await c.execute(request('GET', '/health'), undefined)).statusCode).toBe(503)
    expect(json(await c.execute(request('GET', '/x'), undefined))).toBe('target')

    const broken = chain(
      createHealthFilter({
        path: '/ready',
        statusOnly: true,
        check: async () => {
          throw new Error('x')
        },
      }),
    )
    const response = await broken.execute(request('GET', '/ready'), undefined)
    expect(response.statusCode).toBe(503)
    expect(json(response)).toEqual({ status: 'ERROR' })
  })

  it('serves the API description with the deployed version, loaded once', async () => {
    const document = vi.fn(async () => ({ openapi: '3.1.0', info: { title: 'Orders', version: '0.0.0' } }))
    const c = chain(createMetadataFilter({ document, version: '1.4.2' }))
    const response = await c.execute(request('GET', '/openapi.json'), undefined)
    expect(json(response)).toEqual({ openapi: '3.1.0', info: { title: 'Orders', version: '1.4.2' } })
    await c.execute(request('GET', '/openapi.json'), undefined)
    expect(document).toHaveBeenCalledTimes(1)
  })
})
