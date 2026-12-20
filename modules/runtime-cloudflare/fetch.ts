import {
  ContentTooLargeError,
  DEFAULT_MAX_BODY_SIZE,
  isResponseStream,
  type RawHttpHandler,
  type RawHttpRequest,
  type RawHttpResponse,
} from '@catalyst-ts/http-api'
import { getLibraryLogger } from '@catalyst-ts/logger-api'
import { type FromEnv, resolveFromEnv } from './env.ts'
import type { WorkerExecutionContext } from './types.ts'

const logger = getLibraryLogger('@catalyst-ts/runtime-cloudflare')

/**
 * What a Worker handler gives the application with each request: the Web request, the bindings (`env`) and the
 * execution context (`ctx.waitUntil()` for work after the response). Code that must also run on other runtimes does
 * not use it.
 */
export interface WorkerInvocation<Env = unknown> {
  readonly request: Request
  readonly env: Env
  readonly ctx: WorkerExecutionContext
}

/**
 * Options of {@link createWorkerFetchHandler}.
 */
export interface WorkerFetchOptions {
  /**
   * The largest request body to accept, in bytes. A larger body gives `413 Content Too Large` without calling the
   * handler. The default is `DEFAULT_MAX_BODY_SIZE` (4.5 MB), the limit of the common function platforms.
   */
  readonly maxBodySize?: number
}

async function readBody(request: Request, maxBodySize: number): Promise<Uint8Array | undefined> {
  if (request.body === null || request.method === 'GET' || request.method === 'HEAD') {
    return undefined
  }
  const declared = Number(request.headers.get('content-length') ?? Number.NaN)
  if (declared > maxBodySize) {
    await request.body.cancel()
    throw new ContentTooLargeError(maxBodySize)
  }
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }
    length += value.byteLength
    if (length > maxBodySize) {
      await reader.cancel()
      throw new ContentTooLargeError(maxBodySize)
    }
    chunks.push(value)
  }
  if (length === 0) {
    return undefined
  }
  const body = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

/**
 * Maps a Web request to a raw request. The body is read up to `maxBodySize`. The request id is the `cf-ray` header
 * of Cloudflare, when it is there.
 *
 * @throws {ContentTooLargeError} when the body is larger than `maxBodySize`
 */
export async function toRawHttpRequest(request: Request, options: WorkerFetchOptions = {}): Promise<RawHttpRequest> {
  const headers: Record<string, string[]> = {}
  for (const [name, value] of request.headers) {
    headers[name] = [value]
  }
  const body = await readBody(request, options.maxBodySize ?? DEFAULT_MAX_BODY_SIZE)
  const ray = request.headers.get('cf-ray')
  return {
    method: request.method,
    url: request.url,
    headers,
    ...(body === undefined ? {} : { body }),
    ...(ray === null ? {} : { requestId: ray }),
    // Aborts when the client goes, with the compatibility flag `enable_request_signal`
    ...(request.signal === undefined ? {} : { signal: request.signal }),
  }
}

/** The status codes whose response has no body. */
const NULL_BODY_STATUS = new Set([101, 103, 204, 205, 304])

/**
 * Maps a raw response to a Web response. A stream body is sent as it comes. A `HEAD` request, and a status without a
 * body (such as `204` and `304`), get no body.
 */
export function toResponse(response: RawHttpResponse, method = 'GET'): Response {
  const headers = new Headers()
  for (const [name, values] of Object.entries(response.headers)) {
    for (const value of values) {
      headers.append(name, value)
    }
  }
  let body = response.rawBody
  if (body !== undefined && (method === 'HEAD' || NULL_BODY_STATUS.has(response.statusCode))) {
    if (isResponseStream(body)) {
      body.cancel().catch(() => undefined)
    }
    body = undefined
  }
  return new Response((body ?? null) as ConstructorParameters<typeof Response>[0], {
    status: response.statusCode,
    headers,
  })
}

const problem = (status: number, title: string): Response =>
  new Response(JSON.stringify({ title, status }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  })

/**
 * Makes the `fetch` handler of a Worker. Each request is mapped straight to a `RawHttpRequest`, and the response back
 * to a Web `Response`; a stream body is sent as it comes. A body that is too large gives `413`, and an error of the
 * handler gives `500`, both with problem details. The handler can also be made from the bindings with
 * {@link fromEnv}.
 *
 * @example
 * ```ts
 * export default {
 *   fetch: createWorkerFetchHandler(createHttpHandler(app)),
 * }
 * ```
 */
export function createWorkerFetchHandler<Env = unknown>(
  handler: RawHttpHandler<WorkerInvocation<Env>> | FromEnv<Env, RawHttpHandler<WorkerInvocation<Env>>>,
  options: WorkerFetchOptions = {},
): (request: Request, env: Env, ctx: WorkerExecutionContext) => Promise<Response> {
  return async (request, env, ctx) => {
    let raw: RawHttpRequest
    try {
      raw = await toRawHttpRequest(request, options)
    } catch (error) {
      if (error instanceof ContentTooLargeError) {
        return problem(413, 'Content Too Large')
      }
      // The client sent a request that cannot be read, and gets 400
      logger.debug('The request cannot be read', { error })
      return problem(400, 'Bad Request')
    }
    try {
      return toResponse(await resolveFromEnv(handler, env)(raw, { request, env, ctx }), request.method)
    } catch (error) {
      logger.error('The HTTP handler failed', { method: raw.method, url: raw.url, error })
      return problem(500, 'Internal Server Error')
    }
  }
}
