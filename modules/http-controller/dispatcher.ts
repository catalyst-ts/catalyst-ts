import {
  createTrieRouteMatcher,
  type HttpApiRequest,
  HttpApiResponse,
  type HttpApiResponseInput,
  isResponseStream,
  normalizePath,
  normalizeResponseHeader,
  type RouteMatcher,
  type RouteMatchResult,
} from '@catalyst-ts/http-api'
import type { SecurityPrincipal } from '@catalyst-ts/security-principal'

import { HttpError } from './problem.ts'

/**
 * Handles the requests of one route. It returns a response, or the input of `HttpApiResponse.of()`: then the
 * dispatcher makes the response with the Accept header of the request.
 */
export type HttpHandler<Principal = SecurityPrincipal> = (
  request: HttpApiRequest<unknown, Principal>,
) => Promise<HttpApiResponse | HttpApiResponseInput>

/**
 * A route of an {@link HttpDispatcher}.
 */
export interface HttpRouteInfo {
  readonly method: string
  readonly pattern: string
  readonly version?: string
  readonly metadata: Readonly<Record<string | number | symbol, unknown>>
}

/**
 * Options for a route.
 */
export interface HttpRouteOptions {
  /** The API version of the route, when the dispatcher uses header versioning. */
  readonly version?: string
  /** Facts about the route, for example for API documentation. */
  readonly metadata?: Readonly<Record<string | number | symbol, unknown>>
}

/**
 * Options for {@link HttpDispatcher}.
 */
export interface HttpDispatcherOptions {
  /** Makes the route matcher from the route patterns. The default is `createTrieRouteMatcher`. */
  readonly matcher?: (patterns: string[]) => RouteMatcher
  /**
   * Header versioning: the request header that selects the API version of a route, for example `Api-Version`.
   * Without it, a method and pattern have one handler; put the version in the path (`v1/orders`) instead.
   */
  readonly versionHeader?: string
  /** The version for a request without the version header. The default is the highest version of the route. */
  readonly defaultVersion?: string
}

/**
 * A route for {@link HttpDispatcher.addRoutes}, for example from `mappedRoutes` or `catalogRoutes` of
 * `@catalyst-ts/stereotypes`. The shape is the contract, so this package does not depend on that package.
 *
 * @template Principal - The principal type of the requests
 */
export interface HttpRouteDefinition<Principal = SecurityPrincipal> {
  /** The path pattern, for example `orders/{id}`. */
  readonly pattern: string
  /**
   * The metadata of the route. The dispatcher reads `method` (an HTTP method, or a list), `version` and `path` (a
   * prefix for the pattern), and keeps all of it as the route metadata.
   */
  readonly metadata: Readonly<Record<string, unknown>>
  /** Handles the requests. It returns a response, or the input of `HttpApiResponse.of()`. */
  readonly handler: (request: HttpApiRequest<unknown, Principal>) => Promise<unknown>
}

/**
 * Options for {@link HttpDispatcher.addRoutes}.
 */
export interface AddRoutesOptions {
  /** The path prefix of the routes. The default is the `path` in the metadata of each route. */
  readonly path?: string
}

interface RouteEntry<Principal> extends HttpRouteInfo {
  readonly handler: HttpHandler<Principal>
}

function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  if (x.some(Number.isNaN) || y.some(Number.isNaN)) {
    return a.localeCompare(b)
  }
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

function joinPath(prefix: string | undefined, pattern: string): string {
  const parts = [prefix, pattern].filter((part): part is string => part !== undefined && part !== '' && part !== '/')
  return normalizePath(parts.map((part) => part.replace(/^\/+|\/+$/g, '')).join('/'))
}

/**
 * Sends each HTTP request to the handler of its route and method, from {@link createHttpDispatcher}.
 *
 * @template Principal - The principal type of the requests
 */
export interface HttpDispatcher<Principal = SecurityPrincipal> {
  /**
   * Adds a route.
   *
   * @param method - The HTTP method, for example `GET`
   * @param pattern - The path pattern, for example `/orders/{id}` or `/files/{path+}`
   * @param handler - The handler
   * @param options - The version and metadata
   */
  route(method: string, pattern: string, handler: HttpHandler<Principal>, options?: HttpRouteOptions): this
  /**
   * Adds routes from their definitions, for example the routes of controller classes from `mappedRoutes` or
   * `catalogRoutes` of `@catalyst-ts/stereotypes`.
   *
   * @param routes - The route definitions
   * @param options - The path prefix
   * @throws {Error} A route has no HTTP method in its metadata
   */
  addRoutes(routes: Iterable<HttpRouteDefinition<Principal>>, options?: AddRoutesOptions): this
  /** The routes, for example for API documentation. */
  routes(): HttpRouteInfo[]
  /**
   * Matches a path to a route pattern. Give it to `parseRawHttpRequest` as `matchRoute`, so the request has its
   * route and path parameters from the start.
   */
  readonly matchRoute: (path: string) => RouteMatchResult | undefined
  /**
   * Sends the request to its handler and returns the response.
   *
   * @throws {HttpError} 404, 405 or 400 (unknown version)
   */
  dispatch(request: HttpApiRequest<unknown, Principal>): Promise<HttpApiResponse>
}

/**
 * Sends each HTTP request to the handler of its route and method.
 *
 * - A path with no route gives 404 Not Found.
 * - A route without the method gives 405 Method Not Allowed, with an `Allow` header.
 * - `HEAD` uses the `GET` handler and removes the body. `OPTIONS` without a handler gives 204 with `Allow`.
 * - With header versioning, the version header selects the handler; an unknown version gives 400.
 *
 * The errors are {@link HttpError}s: put the error filter in front of the dispatcher to send them as problem
 * details.
 *
 * Routes come from `route()`, or from route definitions with `addRoutes()`. With `mappedRoutes` of
 * `@catalyst-ts/stereotypes`, each method of a controller class with a mapping (`@mapping('orders/{id}', { method:
 * 'GET' })` or `defineMapping`) is a route. The controller metadata can give a `path` prefix and a `version`, and the
 * mapping metadata can give the `method` (or a list) and a `version`.
 *
 * @example
 * ```typescript
 * const dispatcher = createHttpDispatcher()
 *   .route('GET', '/orders/{id}', async (request) => ({ statusCode: 200, body: await orders.get(request.pathParameters.id) }))
 *   .addRoutes(mappedRoutes(InvoiceController, () => new InvoiceController()))
 * const handler = createFilterChain().use(createErrorFilter()).to((request) => dispatcher.dispatch(request))
 * ```
 */
export function createHttpDispatcher<Principal = SecurityPrincipal>(
  options: HttpDispatcherOptions = {},
): HttpDispatcher<Principal> {
  return new Dispatcher<Principal>(options)
}

class Dispatcher<Principal = SecurityPrincipal> implements HttpDispatcher<Principal> {
  readonly #options: HttpDispatcherOptions
  readonly #routes = new Map<string, Map<string, RouteEntry<Principal>[]>>()
  #matcher: RouteMatcher | undefined

  constructor(options: HttpDispatcherOptions = {}) {
    this.#options = options
  }

  /**
   * Adds a route.
   *
   * @param method - The HTTP method, for example `GET`
   * @param pattern - The path pattern, for example `/orders/{id}` or `/files/{path+}`
   * @param handler - The handler
   * @param options - The version and metadata
   */
  route(method: string, pattern: string, handler: HttpHandler<Principal>, options: HttpRouteOptions = {}): this {
    const normalized = normalizePath(pattern)
    const upper = method.toUpperCase()
    if (options.version !== undefined && this.#options.versionHeader === undefined) {
      throw new Error(`Route '${upper} ${normalized}' has a version, but the dispatcher has no version header`)
    }
    let methods = this.#routes.get(normalized)
    if (methods === undefined) {
      methods = new Map()
      this.#routes.set(normalized, methods)
    }
    const entries = methods.get(upper) ?? []
    if (entries.some((entry) => entry.version === options.version)) {
      const version = options.version === undefined ? '' : ` (version '${options.version}')`
      throw new Error(`Route already has a handler: '${upper} ${normalized}'${version}`)
    }
    entries.push({
      method: upper,
      pattern: normalized,
      version: options.version,
      metadata: options.metadata ?? {},
      handler,
    })
    methods.set(upper, entries)
    this.#matcher = undefined
    return this
  }

  addRoutes(routes: Iterable<HttpRouteDefinition<Principal>>, options: AddRoutesOptions = {}): this {
    for (const definition of routes) {
      const { metadata } = definition
      const methods = metadata.method
      const list = typeof methods === 'string' ? [methods] : Array.isArray(methods) ? (methods as string[]) : []
      if (list.length === 0) {
        const { handler, controller } = metadata
        const name =
          typeof handler === 'string' && typeof controller === 'string'
            ? `Mapping '${handler}' of '${controller}'`
            : `Route '${definition.pattern}'`
        throw new Error(`${name} has no HTTP method`)
      }
      const prefix = options.path ?? (metadata.path as string | undefined)
      const handler = definition.handler as HttpHandler<Principal>
      for (const method of list) {
        this.route(method, joinPath(prefix, definition.pattern), handler, {
          version: metadata.version as string | undefined,
          metadata,
        })
      }
    }
    return this
  }

  /** The routes, for example for API documentation. */
  routes(): HttpRouteInfo[] {
    return [...this.#routes.values()].flatMap((methods) =>
      [...methods.values()].flat().map(({ handler: _, ...info }) => info),
    )
  }

  /**
   * Matches a path to a route pattern. Give it to `parseRawHttpRequest` as `matchRoute`, so the request has its
   * route and path parameters from the start.
   */
  readonly matchRoute = (path: string): RouteMatchResult | undefined => {
    if (this.#matcher === undefined) {
      const patterns = [...this.#routes.keys()]
      this.#matcher = this.#options.matcher?.(patterns) ?? createTrieRouteMatcher(patterns)
    }
    return this.#matcher.match(path)
  }

  /**
   * Sends the request to its handler and returns the response.
   *
   * @throws {HttpError} 404, 405 or 400 (unknown version)
   */
  async dispatch(request: HttpApiRequest<unknown, Principal>): Promise<HttpApiResponse> {
    let routed = request
    if (request.route === undefined || !this.#routes.has(request.route)) {
      const match = this.matchRoute(request.path)
      if (match === undefined) {
        throw HttpError.notFound(undefined, { message: `No route for path: '${request.path}'` })
      }
      routed = request.withRoute(match)
    }
    const methods = this.#routes.get(routed.route as string) as Map<string, RouteEntry<Principal>[]>
    const isHead = routed.method === 'HEAD'
    const entries = methods.get(routed.method) ?? (isHead ? methods.get('GET') : undefined)
    if (entries === undefined) {
      const allow = new Set(methods.keys())
      if (allow.has('GET')) allow.add('HEAD')
      allow.add('OPTIONS')
      const sorted = [...allow].sort()
      if (routed.method === 'OPTIONS') {
        return new HttpApiResponse({ response: { statusCode: 204, headers: { Allow: [sorted.join(', ')] } } })
      }
      throw HttpError.methodNotAllowed(sorted, {
        message: `Method '${routed.method}' not allowed for '${routed.route}'`,
      })
    }

    const entry = this.#select(routed, entries)
    const value = await entry.handler(routed)
    let response = value instanceof HttpApiResponse ? value : HttpApiResponse.of({ accept: routed.accept, ...value })
    if (isHead && response.rawBody !== undefined) {
      if (isResponseStream(response.rawBody)) {
        // Nothing reads the body of a HEAD response, so free the stream
        await response.rawBody.cancel().catch(() => undefined)
      }
      const head = new HttpApiResponse({ response: { statusCode: response.statusCode, headers: response.headers } })
      const detail = response.getAuditDetail()
      if (detail !== undefined) head.addAuditDetail(detail)
      response = head
    }
    if (this.#options.versionHeader !== undefined && entry.version !== undefined) {
      response.headers[normalizeResponseHeader(this.#options.versionHeader)] = [entry.version]
      const vary = normalizeResponseHeader('Vary')
      response.headers[vary] = [...(response.headers[vary] ?? []), this.#options.versionHeader]
    }
    return response
  }

  #select(request: HttpApiRequest<unknown, Principal>, entries: RouteEntry<Principal>[]): RouteEntry<Principal> {
    const header = this.#options.versionHeader
    if (header === undefined || (entries.length === 1 && entries[0].version === undefined)) {
      return entries[0]
    }
    const versions = entries
      .map((entry) => entry.version)
      .filter((version): version is string => version !== undefined)
      .sort(compareVersions)
    const requested = request.getHeader(header) ?? this.#options.defaultVersion ?? versions.at(-1)
    const entry =
      entries.find((candidate) => candidate.version === requested) ??
      entries.find((candidate) => candidate.version === undefined)
    if (entry === undefined) {
      throw HttpError.badRequest(`Unsupported API version: '${requested}'`, {
        title: 'Unsupported API version',
        extensions: { supportedVersions: versions },
      })
    }
    return entry
  }
}
