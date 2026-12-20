import type { RawHttpHandler, RawHttpRequest } from '@catalyst-ts/http-api'
import { describe, expect, it } from 'vitest'
import { createWorkerFetchHandler, toRawHttpRequest, toResponse, type WorkerInvocation } from './fetch.ts'

interface Env {
  readonly NAME: string
}

const env: Env = { NAME: 'orders' }
const waited: Promise<unknown>[] = []
const ctx = { waitUntil: (promise: Promise<unknown>) => void waited.push(promise) }

const echo: RawHttpHandler<WorkerInvocation<Env>> = async (request, invocation) => {
  invocation.ctx.waitUntil(Promise.resolve())
  return {
    statusCode: 200,
    headers: { 'Content-Type': ['application/json'], 'Set-Cookie': ['a=1', 'b=2'] },
    rawBody: JSON.stringify({
      method: request.method,
      url: request.url,
      requestId: request.requestId,
      body: request.body === undefined ? null : new TextDecoder().decode(request.body as Uint8Array),
      name: invocation.env.NAME,
    }),
  }
}

function streamOf(...parts: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const part of parts) {
        controller.enqueue(encoder.encode(part))
      }
      controller.close()
    },
  })
}

describe('createWorkerFetchHandler', () => {
  const fetch = createWorkerFetchHandler(echo)

  it('maps the request, and gives env and ctx', async () => {
    const response = await fetch(
      new Request('https://api.example.com/orders?x=1', {
        method: 'POST',
        headers: { 'cf-ray': '8f1c2b3a4d5e6f70-IAD', 'content-type': 'text/plain' },
        body: 'hello',
      }),
      env,
      ctx,
    )
    expect(response.status).toBe(200)
    expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2'])
    expect(await response.json()).toEqual({
      method: 'POST',
      url: 'https://api.example.com/orders?x=1',
      requestId: '8f1c2b3a4d5e6f70-IAD',
      body: 'hello',
      name: 'orders',
    })
    expect(waited).toHaveLength(1)
  })

  it('answers 413 for a body that is too large, with or without Content-Length', async () => {
    const small = createWorkerFetchHandler(echo, { maxBodySize: 4 })
    const declared = await small(new Request('https://x.test/', { method: 'POST', body: 'hello' }), env, ctx)
    expect(declared.status).toBe(413)
    expect(declared.headers.get('content-type')).toBe('application/problem+json')
    const streamed = await small(
      new Request('https://x.test/', { method: 'POST', body: streamOf('he', 'llo'), duplex: 'half' } as RequestInit),
      env,
      ctx,
    )
    expect(streamed.status).toBe(413)
  })

  it('answers 500 with problem details when the handler fails', async () => {
    const failing = createWorkerFetchHandler(async () => {
      throw new Error('boom')
    })
    const response = await failing(new Request('https://x.test/'), env, ctx)
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ title: 'Internal Server Error', status: 500 })
  })

  it('sends a stream body as it comes', async () => {
    const streaming = createWorkerFetchHandler(async () => ({
      statusCode: 200,
      headers: { 'Content-Type': ['text/event-stream'] },
      rawBody: streamOf('data: 1\n\n', 'data: 2\n\n'),
    }))
    const response = await streaming(new Request('https://x.test/events'), env, ctx)
    expect(response.headers.get('content-type')).toBe('text/event-stream')
    expect(await response.text()).toBe('data: 1\n\ndata: 2\n\n')
  })
})

describe('toRawHttpRequest', () => {
  it('has no body for GET or an empty body, and no request id without cf-ray', async () => {
    const request = new Request('https://x.test/a', { headers: { 'X-A': '1' } })
    const raw: RawHttpRequest = await toRawHttpRequest(request)
    expect(raw).toEqual({ method: 'GET', url: 'https://x.test/a', headers: { 'x-a': ['1'] }, signal: request.signal })
    const empty = await toRawHttpRequest(new Request('https://x.test/a', { method: 'POST', body: '' }))
    expect(empty.body).toBeUndefined()
  })
})

describe('toResponse', () => {
  it('drops the body of HEAD and of a status without a body, and cancels a stream', async () => {
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true
      },
    })
    const head = toResponse({ statusCode: 200, headers: { 'Content-Length': ['5'] }, rawBody: stream }, 'HEAD')
    expect(head.body).toBeNull()
    expect(cancelled).toBe(true)
    const noContent = toResponse({ statusCode: 204, headers: {}, rawBody: 'ignored' })
    expect(noContent.status).toBe(204)
    expect(noContent.body).toBeNull()
  })

  it('keeps binary bodies', async () => {
    const response = toResponse({ statusCode: 200, headers: {}, rawBody: new Uint8Array([1, 2, 3]) })
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
  })
})
