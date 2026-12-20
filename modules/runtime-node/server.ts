import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import type { TLSSocket } from 'node:tls'
import {
  ContentTooLargeError,
  DEFAULT_MAX_BODY_SIZE,
  isResponseStream,
  type RawHttpHandler,
  type RawHttpRequest,
  type RawHttpResponse,
} from '@catalyst-ts/http-api'
import { getLibraryLogger } from '@catalyst-ts/logger-api'

const logger = getLibraryLogger('@catalyst-ts/runtime-node')

/**
 * What the Node.js server gives the handler with each request. Code that must also run on other runtimes does not
 * use it.
 */
export interface NodeHttpContext {
  readonly request: IncomingMessage
  readonly response: ServerResponse
}

/**
 * Options of {@link toRawHttpRequest}.
 */
export interface ToRawHttpRequestOptions {
  /**
   * Take the protocol and the host from the `X-Forwarded-Proto` and `X-Forwarded-Host` headers. Turn it on only
   * behind a proxy that sets them, because a client can send them too. The default is false.
   */
  readonly trustProxy?: boolean
}

/**
 * Options of {@link serve}.
 */
export interface ServeOptions extends ToRawHttpRequestOptions {
  /** The port. The default is 3000. Use 0 for a free port, see {@link NodeHttpServer.ready}. */
  readonly port?: number

  /** The host name or address to listen on. The default is all addresses. */
  readonly host?: string

  /**
   * The largest request body to read, in bytes. A larger body gets `413 Content Too Large`, and the server stops
   * reading it. The default is `DEFAULT_MAX_BODY_SIZE` (4.5 MB), the limit of the common function platforms.
   */
  readonly maxBodySize?: number

  /**
   * How long {@link NodeHttpServer.close} waits for open requests, in milliseconds, before it closes their
   * connections. The default is 10 seconds.
   */
  readonly shutdownTimeout?: number

  /**
   * The process signals that start a graceful shutdown. The default is `SIGTERM` and `SIGINT`. Use `[]` to handle
   * the signals yourself.
   */
  readonly signals?: readonly NodeJS.Signals[]

  /**
   * Runs after the server stopped and the open requests ended: close connection pools, stop a scheduler.
   */
  readonly onShutdown?: () => Promise<void> | void
}

/**
 * A running server. See {@link serve}.
 */
export interface NodeHttpServer {
  /** The `node:http` server. */
  readonly server: Server

  /** Resolves when the server listens, with its address. */
  readonly ready: Promise<{ readonly port: number; readonly host: string; readonly url: string }>

  /**
   * Stops the server gracefully: it takes no new connections, waits for the open requests up to the shutdown timeout,
   * then runs `onShutdown`. Calling it again gives the same promise.
   */
  close(): Promise<void>
}

/**
 * Reads the body of a request, up to a maximum size. It fails early on a `Content-Length` that is too large, and
 * stops reading when the body becomes too large.
 *
 * @returns the body, or undefined when it is empty
 * @throws {ContentTooLargeError} when the body is larger than `maxBodySize`
 */
export async function readRequestBody(
  request: IncomingMessage,
  maxBodySize = DEFAULT_MAX_BODY_SIZE,
): Promise<Uint8Array | undefined> {
  const declared = Number(request.headers['content-length'])
  if (Number.isFinite(declared) && declared > maxBodySize) {
    throw new ContentTooLargeError(maxBodySize)
  }
  // Events, not `for await`: leaving that loop early destroys the socket, and then no 413 response can be sent
  return await new Promise<Uint8Array | undefined>((resolve, reject) => {
    const chunks: Buffer[] = []
    let length = 0
    const onData = (chunk: Buffer): void => {
      length += chunk.length
      if (length > maxBodySize) {
        cleanup()
        request.pause()
        reject(new ContentTooLargeError(maxBodySize))
        return
      }
      chunks.push(chunk)
    }
    const onEnd = (): void => {
      cleanup()
      resolve(length === 0 ? undefined : Buffer.concat(chunks, length))
    }
    const onError = (error: Error): void => {
      cleanup()
      reject(error)
    }
    const onClose = (): void => onError(new Error('The client closed the connection before the end of the body'))
    const cleanup = (): void => {
      request.off('data', onData)
      request.off('end', onEnd)
      request.off('error', onError)
      request.off('close', onClose)
    }
    request.on('data', onData)
    request.once('end', onEnd)
    request.once('error', onError)
    request.once('close', onClose)
  })
}

// A host name, an IPv4 address or an IPv6 address in brackets, and an optional port
const HOST = /^(?:[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?$/

const firstListValue = (value: string | string[] | undefined): string | undefined =>
  (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim() || undefined

/**
 * Maps a Node.js request and its body to a raw request.
 *
 * @throws {TypeError} when the method or the URL is not valid
 */
export function toRawHttpRequest(
  request: IncomingMessage,
  body: Uint8Array | undefined,
  options: ToRawHttpRequestOptions = {},
): RawHttpRequest {
  // rawHeaders, not headersDistinct: Bun does not have headersDistinct. Each header line is one value, as there.
  const headers: Record<string, string[]> = {}
  for (let index = 0; index + 1 < request.rawHeaders.length; index += 2) {
    const name = request.rawHeaders[index].toLowerCase()
    const value = request.rawHeaders[index + 1]
    const values = headers[name]
    if (values === undefined) {
      headers[name] = [value]
    } else {
      values.push(value)
    }
  }

  const forwardedProtocol =
    options.trustProxy === true ? firstListValue(request.headers['x-forwarded-proto']) : undefined
  const protocol =
    forwardedProtocol === 'http' || forwardedProtocol === 'https'
      ? forwardedProtocol
      : (request.socket as Partial<TLSSocket>).encrypted === true
        ? 'https'
        : 'http'
  const host =
    (options.trustProxy === true ? firstListValue(request.headers['x-forwarded-host']) : undefined) ??
    request.headers.host ??
    'localhost'

  if (request.method === undefined || request.url === undefined || !request.url.startsWith('/')) {
    throw new TypeError('The request has no method or no path')
  }
  if (!HOST.test(host)) {
    throw new TypeError(`Invalid host '${host}'`)
  }
  return { method: request.method, url: new URL(`${protocol}://${host}${request.url}`).href, headers, body }
}

/**
 * Writes a raw response to a Node.js response. A stream body is sent as it comes, with backpressure.
 */
export async function writeRawHttpResponse(target: ServerResponse, response: RawHttpResponse): Promise<void> {
  target.statusCode = response.statusCode
  for (const [name, values] of Object.entries(response.headers)) {
    target.setHeader(name, values.length === 1 ? values[0] : values)
  }
  const body = response.rawBody
  if (body === undefined) {
    target.end()
  } else if (isResponseStream(body)) {
    // Send the headers now: a client of a stream (server-sent events) waits for them before the first chunk
    target.flushHeaders()
    await pipeline(Readable.fromWeb(body as NodeReadableStream<Uint8Array>), target)
  } else {
    target.end(body)
  }
}

function problem(target: ServerResponse, statusCode: number, title: string): void {
  if (target.headersSent) {
    target.destroy()
    return
  }
  const body = JSON.stringify({ title, status: statusCode })
  target.writeHead(statusCode, {
    'Content-Type': 'application/problem+json',
    'Content-Length': Buffer.byteLength(body),
    // The rest of the request body is not read, so the connection cannot be used again
    ...(statusCode === 413 ? { Connection: 'close' } : {}),
  })
  if (statusCode === 413) {
    // Close it after the response: Bun keeps the connection open in spite of the header, and would read the rest of
    // the body as the next request. Keep the socket now: on Bun, the response has none after 'finish'.
    const socket = target.socket
    target.once('finish', () => socket?.end())
  }
  target.end(body)
}

/**
 * Runs an HTTP handler on a `node:http` server: for local development, and for a container or a virtual machine.
 *
 * - Each request is mapped straight to a `RawHttpRequest`, and the response is written back. A stream body is sent as
 *   it comes.
 * - The body is limited while it is read (`maxBodySize`).
 * - The request has a signal that aborts when the client goes before the response is complete, so
 *   `activeSignal()` of `@catalyst-ts/async-context` stops the calls of the handler. Bun 1.3 gives no event for it.
 * - On `SIGTERM` or `SIGINT`, the server stops gracefully, see {@link NodeHttpServer.close}.
 *
 * @example
 * ```ts
 * const server = serve(handler, { port: 3000, onShutdown: () => scheduler.stop() })
 * console.log(`Listening on ${(await server.ready).url}`)
 * ```
 */
export function serve(handler: RawHttpHandler<NodeHttpContext>, options: ServeOptions = {}): NodeHttpServer {
  const maxBodySize = options.maxBodySize ?? DEFAULT_MAX_BODY_SIZE
  const shutdownTimeout = options.shutdownTimeout ?? 10_000
  const signals = options.signals ?? ['SIGTERM', 'SIGINT']
  let closing: Promise<void> | undefined

  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    if (closing !== undefined) {
      // Tell a keep-alive client to open a new connection, to another instance
      response.setHeader('Connection', 'close')
    }
    // Aborts when the client goes before the response is complete; activeSignal() gives it to the handler. Bun 1.3
    // gives no event when the client goes after the body was read, so there the signal does not abort.
    const aborted = new AbortController()
    response.once('close', () => {
      if (!response.writableFinished) {
        aborted.abort(new Error('The client closed the connection'))
      }
    })
    let raw: RawHttpRequest
    try {
      raw = {
        ...toRawHttpRequest(request, await readRequestBody(request, maxBodySize), options),
        signal: aborted.signal,
      }
    } catch (error) {
      if (error instanceof ContentTooLargeError) {
        problem(response, 413, 'Content Too Large')
      } else {
        problem(response, 400, 'Bad Request')
      }
      return
    }

    let result: RawHttpResponse
    try {
      result = await handler(raw, { request, response })
    } catch (error) {
      logger.error('The HTTP handler failed', { method: raw.method, url: raw.url, error })
      problem(response, 500, 'Internal Server Error')
      return
    }

    try {
      await writeRawHttpResponse(response, result)
    } catch (error) {
      // The client went away, or the stream body failed after the headers were sent
      if (!response.destroyed) {
        logger.error('Failed to write the HTTP response', { method: raw.method, url: raw.url, error })
      }
      response.destroy()
    }
  }

  const server = createServer((request, response) => {
    // handle() answers each error itself; this only logs a bug in it
    handle(request, response).catch((error: unknown) => {
      logger.error('The HTTP server failed to handle a request', { error })
      response.destroy()
    })
  })

  // The open connections. On Bun, closeAllConnections() does not close a connection with an open request, so the
  // shutdown timeout destroys them itself.
  const sockets = new Set<Socket>()
  server.on('connection', (socket: Socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })

  const ready = new Promise<{ port: number; host: string; url: string }>((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port ?? 3000, options.host, () => {
      server.off('error', reject)
      const address = server.address() as AddressInfo
      const host = address.family === 'IPv6' ? `[${address.address}]` : address.address
      const local = address.address === '::' || address.address === '0.0.0.0' ? 'localhost' : host
      resolve({ port: address.port, host: address.address, url: `http://${local}:${address.port}` })
    })
  })

  const onSignal = (signal: NodeJS.Signals): void => {
    logger.info('Stopping the HTTP server', { signal })
    void close()
  }

  const close = (): Promise<void> => {
    closing ??= (async () => {
      for (const signal of signals) {
        process.off(signal, onSignal)
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          logger.warn('Closing the connections of requests that did not end in time', { shutdownTimeout })
          server.closeAllConnections()
          for (const socket of sockets) {
            socket.destroy()
          }
        }, shutdownTimeout)
        timer.unref()
        server.close(() => {
          clearTimeout(timer)
          resolve()
        })
        server.closeIdleConnections()
      })
      await options.onShutdown?.()
    })()
    return closing
  }

  for (const signal of signals) {
    process.once(signal, onSignal)
  }

  return { server, ready, close }
}
