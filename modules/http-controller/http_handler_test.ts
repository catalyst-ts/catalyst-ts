import { activeEventScope, activeSignal } from '@catalyst-ts/async-context'
import { createFilterChain } from '@catalyst-ts/filters'
import { type HttpApiRequest, HttpApiResponse } from '@catalyst-ts/http-api'
import { TraceContextAPI } from '@catalyst-ts/trace-context'
import { describe, expect, it } from 'vitest'
import { createHttpDispatcher } from './dispatcher.ts'
import { createErrorFilter } from './error_filter.ts'
import { createHttpHandler } from './http_handler.ts'

type Request = HttpApiRequest<unknown, { user: string }>

function application(seen: unknown[]) {
  const dispatcher = createHttpDispatcher<{ user: string }>().route('GET', '/orders/{id}', async (request) => ({
    statusCode: 200,
    headers: {},
    body: { id: request.pathParameters.id, user: request.principal?.user },
  }))
  const chain = createFilterChain<Request, HttpApiResponse, string>()
    .use<Request, HttpApiResponse>(async (request, context, next) => {
      seen.push(context)
      return await next(request)
    })
    .use<Request, HttpApiResponse>(createErrorFilter())
    .to(async (request) => await dispatcher.dispatch(request))
  return {
    chain,
    matchRoute: dispatcher.matchRoute,
    parsePrincipal: (headers: Record<string, string[]>) => ({ user: headers.Authorization?.[0] ?? 'anonymous' }),
  }
}

describe('createHttpHandler', () => {
  it('gives the signal of the raw request to the event scope', async () => {
    const controller = new AbortController()
    let seen: AbortSignal | undefined
    const chain = createFilterChain<Request, HttpApiResponse, undefined>().to(async () => {
      seen = activeSignal()
      return HttpApiResponse.of({ statusCode: 204, headers: {} })
    })
    const handler = createHttpHandler<undefined, { user: string }>({ chain })
    await handler(
      { method: 'GET', url: 'https://api.example.com/x', headers: {}, signal: controller.signal },
      undefined,
    )
    expect(seen).toBe(controller.signal)
  })

  it('runs the chain with the route, the principal and the runtime context', async () => {
    const seen: unknown[] = []
    const handler = createHttpHandler<string, { user: string }>(application(seen))
    const response = await handler(
      { method: 'GET', url: 'https://api.example.com/orders/o-1', headers: { authorization: ['ann'] } },
      'lambda-context',
    )
    expect(response.statusCode).toBe(200)
    expect(JSON.parse(response.rawBody as string)).toEqual({ id: 'o-1', user: 'ann' })
    expect(seen).toEqual(['lambda-context'])
  })

  it('gives the runtime context to parsePrincipal, for an identity that a gateway verified', async () => {
    const seen: unknown[] = []
    const app = application(seen)
    const handler = createHttpHandler<string, { user: string }>({
      ...app,
      parsePrincipal: (_headers, context) => ({ user: `from ${context}` }),
    })
    const response = await handler(
      { method: 'GET', url: 'https://api.example.com/orders/o-1', headers: {} },
      'gateway-context',
    )
    expect(JSON.parse(response.rawBody as string)).toEqual({ id: 'o-1', user: 'from gateway-context' })
  })

  it('awaits an async parsePrincipal in the event scope of the request, before the chain', async () => {
    const seen: unknown[] = []
    let scope: string | undefined
    const handler = createHttpHandler<string, { user: string }>({
      ...application(seen),
      parsePrincipal: async () => {
        scope = activeEventScope()?.eventId
        await Promise.resolve()
        return { user: `directory:${scope}` }
      },
    })
    const response = await handler(
      { method: 'GET', url: 'https://api.example.com/orders/o-1', headers: { 'x-request-id': ['r-1'] } },
      'c',
    )
    expect(scope).toBe('r-1')
    expect(JSON.parse(response.rawBody as string)).toEqual({ id: 'o-1', user: 'directory:r-1' })
  })

  it('builds the application once, and again after a failure', async () => {
    let builds = 0
    const seen: unknown[] = []
    const handler = createHttpHandler<string, { user: string }>(async () => {
      builds++
      if (builds === 1) {
        throw new Error('no database')
      }
      return application(seen)
    })
    const raw = { method: 'GET', url: 'https://api.example.com/orders/o-1', headers: {} }
    await expect(handler(raw, 'c')).rejects.toThrow('no database')
    expect((await handler(raw, 'c')).statusCode).toBe(200)
    expect((await handler(raw, 'c')).statusCode).toBe(200)
    expect(builds).toBe(2)
  })

  it('runs the chain in the event scope of the request, with the trace context of the caller', async () => {
    const handler = createHttpHandler<string>({
      chain: {
        execute: async () => {
          await new Promise((resolve) => setTimeout(resolve, 1))
          return HttpApiResponse.of({
            statusCode: 200,
            headers: {},
            body: { scope: activeEventScope(), trace: TraceContextAPI.active()?.traceId },
          })
        },
      },
    })
    const response = await handler(
      {
        method: 'GET',
        url: 'https://api.example.com/orders',
        headers: {
          'x-request-id': ['r-1'],
          'x-correlation-id': ['c-1'],
          traceparent: ['00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'],
        },
      },
      'c',
    )
    expect(JSON.parse(response.rawBody as string)).toEqual({
      scope: { eventId: 'r-1', trigger: 'http', correlationId: 'c-1' },
      trace: '0af7651916cd43dd8448eb211c80319c',
    })
    expect(activeEventScope()).toBeUndefined()
  })
})
