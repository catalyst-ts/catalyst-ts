import type { Filter, NextFn } from '@catalyst-ts/filters'
import { type HttpApiRequest, HttpApiResponse, normalizeResponseHeader } from '@catalyst-ts/http-api'

/**
 * Options for {@link createCorsFilter}.
 */
export interface CorsOptions {
  /** The allowed origins: `*`, a list such as `['https://app.example.com']`, or a function. */
  readonly origins: '*' | readonly string[] | ((origin: string) => boolean)
  /** The allowed methods. The default is GET, HEAD, POST, PUT, PATCH and DELETE. */
  readonly methods?: readonly string[]
  /** The allowed request headers. The default is Authorization, Content-Type and Accept. */
  readonly headers?: readonly string[]
  /** The response headers that a script can read. */
  readonly exposeHeaders?: readonly string[]
  /** Allow cookies and credentials. It needs a list or a function for `origins`, not `*`. */
  readonly credentials?: boolean
  /** How long a browser keeps the preflight result, in seconds. The default is 600. */
  readonly maxAgeSeconds?: number
}

/**
 * Cross-origin resource sharing (CORS). Put it first in the chain, before the authentication filter: it answers a
 * preflight `OPTIONS` request at once with 204, because a browser sends a preflight without credentials. For an
 * origin that is not allowed, the preflight gets no CORS headers, so the browser blocks the request.
 *
 * For other requests, it adds the CORS headers to the response, also to an error response from the error filter.
 */
export function createCorsFilter<Principal, Context>(
  options: CorsOptions,
): Filter<HttpApiRequest<unknown, Principal>, HttpApiResponse, Context> {
  return new CorsFilterImpl<Principal, Context>(options)
}

class CorsFilterImpl<Principal, Context>
  implements Filter<HttpApiRequest<unknown, Principal>, HttpApiResponse, Context>
{
  readonly #options: CorsOptions
  readonly #allow: (origin: string) => boolean

  constructor(options: CorsOptions) {
    if (options.credentials === true && options.origins === '*') {
      throw new Error("CORS credentials need a list of origins, not '*'")
    }
    const origins = options.origins
    this.#options = options
    this.#allow =
      origins === '*' ? () => true : typeof origins === 'function' ? origins : (origin) => origins.includes(origin)
  }

  async around(
    request: HttpApiRequest<unknown, Principal>,
    _context: Context,
    next: NextFn<HttpApiRequest<unknown, Principal>, HttpApiResponse>,
  ): Promise<HttpApiResponse> {
    const origin = request.getHeader('Origin')
    if (
      request.method === 'OPTIONS' &&
      origin !== undefined &&
      request.getHeader('Access-Control-Request-Method') !== undefined
    ) {
      return this.#preflight(origin)
    }
    return this.#addHeaders(request, await next(request))
  }

  #preflight(origin: string): HttpApiResponse {
    const headers: Record<string, string[]> = { Vary: ['Origin'] }
    if (this.#allow(origin)) {
      this.#addOriginHeaders(headers, origin)
      headers['Access-Control-Allow-Methods'] = [
        (this.#options.methods ?? ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']).join(', '),
      ]
      headers['Access-Control-Allow-Headers'] = [
        (this.#options.headers ?? ['Authorization', 'Content-Type', 'Accept']).join(', '),
      ]
      headers['Access-Control-Max-Age'] = [String(this.#options.maxAgeSeconds ?? 600)]
    }
    return new HttpApiResponse({ response: { statusCode: 204, headers } })
  }

  #addHeaders(request: HttpApiRequest<unknown, Principal>, response: HttpApiResponse): HttpApiResponse {
    const origin = request.getHeader('Origin')
    if (origin !== undefined && this.#allow(origin)) {
      const headers: Record<string, string[]> = {}
      this.#addOriginHeaders(headers, origin)
      if (this.#options.exposeHeaders !== undefined && this.#options.exposeHeaders.length > 0) {
        headers['Access-Control-Expose-Headers'] = [this.#options.exposeHeaders.join(', ')]
      }
      for (const [name, value] of Object.entries(headers)) {
        response.headers[normalizeResponseHeader(name)] = value
      }
    }
    if (origin !== undefined && this.#options.origins !== '*') {
      const vary = normalizeResponseHeader('Vary')
      const current = response.headers[vary] ?? []
      if (!current.includes('Origin')) response.headers[vary] = [...current, 'Origin']
    }
    return response
  }

  #addOriginHeaders(headers: Record<string, string[]>, origin: string): void {
    headers['Access-Control-Allow-Origin'] = [this.#options.origins === '*' ? '*' : origin]
    if (this.#options.credentials === true) {
      headers['Access-Control-Allow-Credentials'] = ['true']
    }
  }
}
