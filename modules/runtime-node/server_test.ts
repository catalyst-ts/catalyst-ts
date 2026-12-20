import { request as httpRequest } from 'node:http'
import { connect } from 'node:net'
import type { RawHttpHandler, RawHttpRequest } from '@catalyst-ts/http-api'
import { afterEach, describe, expect, it } from 'vitest'
import { type NodeHttpContext, type NodeHttpServer, type ServeOptions, serve } from './server.ts'

const servers: NodeHttpServer[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()))
})

async function start(handler: RawHttpHandler<NodeHttpContext>, options: ServeOptions = {}) {
  const server = serve(handler, { port: 0, host: '127.0.0.1', signals: [], ...options })
  servers.push(server)
  const { url } = await server.ready
  return { server, url }
}

const echo: RawHttpHandler<NodeHttpContext> = async (request) => ({
  statusCode: 200,
  headers: { 'Content-Type': ['application/json'] },
  rawBody: JSON.stringify({
    method: request.method,
    url: request.url,
    headers: request.headers,
    body: request.body === undefined ? null : new TextDecoder().decode(request.body as Uint8Array),
  }),
})

/** Sends raw bytes and returns the raw response text, for requests that fetch cannot send. */
function rawExchange(url: string, text: string): Promise<string> {
  const { port } = new URL(url)
  return new Promise((resolve, reject) => {
    const socket = connect(Number(port), '127.0.0.1', () => socket.end(text))
    let data = ''
    socket.on('data', (chunk) => {
      data += chunk
    })
    socket.on('end', () => resolve(data))
    socket.on('error', reject)
  })
}

// Bun runs node:http with its own HTTP parser and its own fetch client
const isBun = 'bun' in process.versions

describe('serve', () => {
  it('maps the request and writes the response', async () => {
    const { url } = await start(echo)
    const response = await fetch(`${url}/orders/o-1?x=1&x=2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Tag': 'a' },
      body: '{"item":"book"}',
    })
    expect(response.status).toBe(200)
    const seen = (await response.json()) as {
      method: string
      url: string
      headers: Record<string, string[]>
      body: string
    }
    expect(seen.method).toBe('POST')
    expect(seen.url).toBe(`${url.replace('localhost', '127.0.0.1')}/orders/o-1?x=1&x=2`)
    expect(seen.headers['x-tag']).toEqual(['a'])
    expect(seen.body).toBe('{"item":"book"}')
  })

  // Bun 1.3 gives no event when the client goes after the body was read
  it.skipIf(isBun)('aborts the signal of the request when the client goes before the response', async () => {
    let started: () => void = () => {}
    const handlerStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    let aborted: (value: boolean) => void = () => {}
    const result = new Promise<boolean>((resolve) => {
      aborted = resolve
    })
    const { url } = await start(async (request: RawHttpRequest) => {
      started()
      const timer = setTimeout(() => aborted(false), 2000)
      request.signal?.addEventListener('abort', () => {
        clearTimeout(timer)
        aborted(true)
      })
      await result
      return { statusCode: 204, headers: {} }
    })

    const client = httpRequest(url)
    client.on('error', () => {})
    client.end()
    await handlerStarted
    client.destroy()
    expect(await result).toBe(true)
  })

  it('does not abort the signal of a request that was answered', async () => {
    let signal: AbortSignal | undefined
    const { url } = await start(async (request: RawHttpRequest) => {
      signal = request.signal
      return { statusCode: 204, headers: {} }
    })
    expect((await fetch(url)).status).toBe(204)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(signal?.aborted).toBe(false)
  })

  it('gives no body for a request without one, and passes the Node.js request in the context', async () => {
    let context: NodeHttpContext | undefined
    let raw: RawHttpRequest | undefined
    const { url } = await start(async (request, ctx) => {
      raw = request
      context = ctx
      return { statusCode: 204, headers: {} }
    })
    expect((await fetch(url)).status).toBe(204)
    expect(raw?.body).toBeUndefined()
    expect(context?.request.method).toBe('GET')
  })

  it('writes several values of a header, and binary bodies', async () => {
    const { url } = await start(async () => ({
      statusCode: 200,
      headers: { 'Set-Cookie': ['a=1', 'b=2'], 'Content-Type': ['application/octet-stream'] },
      rawBody: new Uint8Array([0, 1, 255]),
    }))
    const response = await fetch(url)
    expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2'])
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([0, 1, 255])
  })

  it('streams a stream body as it comes', async () => {
    let push: (text: string | null) => void = () => undefined
    const { url } = await start(async () => ({
      statusCode: 200,
      headers: { 'Content-Type': ['text/event-stream'] },
      rawBody: new ReadableStream<Uint8Array>({
        start(controller) {
          push = (text) => (text === null ? controller.close() : controller.enqueue(new TextEncoder().encode(text)))
        },
      }),
    }))
    const response = await fetch(url)
    expect(response.headers.get('content-length')).toBeNull()
    const reader = (response.body as ReadableStream<Uint8Array>).getReader()
    push('data: 1\n\n')
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('data: 1\n\n')
    push('data: 2\n\n')
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('data: 2\n\n')
    push(null)
    expect((await reader.read()).done).toBe(true)
  })

  it('refuses a body that is too large, by Content-Length and while it reads', async () => {
    let calls = 0
    const { url } = await start(
      async () => {
        calls++
        return { statusCode: 200, headers: {} }
      },
      { maxBodySize: 10 },
    )
    const declared = await fetch(url, { method: 'POST', body: 'x'.repeat(11) })
    expect(declared.status).toBe(413)
    expect(await declared.json()).toEqual({ title: 'Content Too Large', status: 413 })

    // A chunked body has no Content-Length: the server counts while it reads
    const chunked = await new Promise<number | undefined>((resolve, reject) => {
      const request = httpRequest(url, { method: 'POST' }, (response) => {
        response.resume()
        resolve(response.statusCode)
      })
      request.on('error', reject)
      request.write('x'.repeat(8))
      request.write('x'.repeat(8))
      request.end()
    })
    expect(chunked).toBe(413)
    expect((await fetch(url, { method: 'POST', body: 'x'.repeat(10) })).status).toBe(200)
    expect(calls).toBe(1)
  })

  it('closes the connection after a 413, so the rest of the body is not read as a request', async () => {
    const { url } = await start(async () => ({ statusCode: 200, headers: {} }), { maxBodySize: 10 })
    const { port } = new URL(url)
    const result = await new Promise<string>((resolve, reject) => {
      // The client keeps its side open, as a keep-alive client does
      const socket = connect(Number(port), '127.0.0.1', () =>
        socket.write('POST / HTTP/1.1\r\nHost: localhost\r\nContent-Length: 11\r\n\r\nxxxxxxxxxxx'),
      )
      let data = ''
      socket.on('data', (chunk) => {
        data += chunk
      })
      socket.on('end', () => resolve(data))
      socket.on('error', reject)
    })
    expect(result).toMatch(/^HTTP\/1\.1 413/)
  })

  it('answers 400 for an invalid host, and 500 when the handler fails', async () => {
    const { url } = await start(async (request) => {
      if (request.url.endsWith('/fail')) {
        throw new Error('boom')
      }
      return { statusCode: 200, headers: {} }
    })
    const badHost = await rawExchange(url, 'GET / HTTP/1.1\r\nHost: a/b@evil\r\nConnection: close\r\n\r\n')
    if (isBun) {
      // Bun's parser refuses the request before the handler: it closes the connection with no answer
      expect(badHost === '' || badHost.startsWith('HTTP/1.1 400')).toBe(true)
    } else {
      expect(badHost).toMatch(/^HTTP\/1\.1 400/)
    }
    const failed = await fetch(`${url}/fail`)
    expect(failed.status).toBe(500)
    expect(await failed.json()).toEqual({ title: 'Internal Server Error', status: 500 })
  })

  it('takes the protocol and the host from X-Forwarded headers only when it trusts the proxy', async () => {
    const headers = { 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'api.example.com' }
    const direct = await start(echo)
    expect(((await (await fetch(direct.url, { headers })).json()) as { url: string }).url).toMatch(
      /^http:\/\/127\.0\.0\.1/,
    )
    const proxied = await start(echo, { trustProxy: true })
    expect(((await (await fetch(proxied.url, { headers })).json()) as { url: string }).url).toBe(
      'https://api.example.com/',
    )
  })

  it('waits for open requests when it closes, then runs onShutdown', async () => {
    const events: string[] = []
    let release: () => void = () => undefined
    const { server, url } = await start(
      async () => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        events.push('request ended')
        return { statusCode: 200, headers: {}, rawBody: 'done' }
      },
      { onShutdown: () => void events.push('shutdown') },
    )
    const pending = fetch(url)
    await new Promise((resolve) => setTimeout(resolve, 20))
    const closed = server.close()
    expect(server.close()).toBe(closed)
    release()
    expect(await (await pending).text()).toBe('done')
    await closed
    expect(events).toEqual(['request ended', 'shutdown'])
    // A new connection is refused. A raw socket, because Bun's fetch can wait on its old keep-alive connection.
    await expect(rawExchange(url, 'GET / HTTP/1.1\r\nHost: localhost\r\n\r\n')).rejects.toThrow()
  })

  it('closes the connections of requests that do not end before the shutdown timeout', async () => {
    const { server, url } = await start(() => new Promise(() => undefined), { shutdownTimeout: 50 })
    const pending = fetch(url).catch((error: unknown) => error)
    await new Promise((resolve) => setTimeout(resolve, 20))
    await server.close()
    expect(await pending).toBeInstanceOf(Error)
  })

  it('stops on a signal', async () => {
    let stopped = false
    const { server } = await start(async () => ({ statusCode: 200, headers: {} }), {
      signals: ['SIGUSR2'],
      onShutdown: () => {
        stopped = true
      },
    })
    process.emit('SIGUSR2', 'SIGUSR2')
    await server.close()
    expect(stopped).toBe(true)
    expect(process.listenerCount('SIGUSR2')).toBe(0)
  })
})
