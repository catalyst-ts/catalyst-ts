import { activeEventScope } from '@catalyst-ts/async-context'
import { DefaultFilterChainBuilder } from '@catalyst-ts/filters'
import type { HttpApiRequest, HttpApiResponse } from '@catalyst-ts/http-api'
import { TraceContextAPI } from '@catalyst-ts/trace-context'
import { describe, expect, it } from 'vitest'
import { HttpDispatcher } from './dispatcher.ts'
import { ErrorFilter } from './error_filter.ts'
import { httpHandler } from './http_handler.ts'

type Request = HttpApiRequest<unknown, { user: string }>

function application(seen: unknown[]) {
  const dispatcher = new HttpDispatcher<{ user: string }>().route('GET', '/orders/{id}', async (request) => ({
    statusCode: 200,
    headers: {},
    body: { id: request.pathParameters.id, user: request.principal?.user },
  }))
  const chain = new DefaultFilterChainBuilder<Request, HttpApiResponse, string>()
    .addFilter<Request, HttpApiResponse>(async (request, context, next) => {
      seen.push(context)
      return await next(request)
    })
    .addFilter<Request, HttpApiResponse>(new ErrorFilter())
    .setTarget(async (request) => await dispatcher.dispatch(request))
    .build()
  return {
    chain,
    matchRoute: dispatcher.matchRoute,
    parsePrincipal: (headers: Record<string, string[]>) => ({ user: headers.Authorization?.[0] ?? 'anonymous' }),
  }
}

describe('httpHandler', () => {
  it('runs the chain with the route, the principal and the runtime context', async () => {
    const seen: unknown[] = []
    const handler = httpHandler<string, { user: string }>(application(seen))
    const response = await handler(
      { method: 'GET', url: 'https://api.example.com/orders/o-1', headers: { authorization: ['ann'] } },
      'lambda-context',
    )
    expect(response.statusCode).toBe(200)
    expect(JSON.parse(response.rawBody as string)).toEqual({ id: 'o-1', user: 'ann' })
    expect(seen).toEqual(['lambda-context'])
  })

  it('builds the application once, and again after a failure', async () => {
    let builds = 0
    const seen: unknown[] = []
    const handler = httpHandler<string, { user: string }>(async () => {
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
    const handler = httpHandler<string>({
      chain: {
        execute: async () => {
          await new Promise((resolve) => setTimeout(resolve, 1))
          return {
            statusCode: 200,
            headers: {},
            body: undefined,
            rawBody: JSON.stringify({ scope: activeEventScope(), trace: TraceContextAPI.active()?.traceId }),
          } as unknown as HttpApiResponse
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
