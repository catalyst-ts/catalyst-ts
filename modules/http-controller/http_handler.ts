import { runInEventScope } from '@catalyst-ts/async-context'
import {
  HttpApiRequest,
  type HttpApiRequestOptions,
  type HttpApiResponse,
  type RawHttpHandler,
  type RouteMatchResult,
} from '@catalyst-ts/http-api'
import type { SecurityPrincipal } from '@catalyst-ts/security-principal'
import { TraceContextAPI } from '@catalyst-ts/trace-context'

/**
 * The parts of an HTTP application that {@link createHttpHandler} connects to a runtime.
 */
export interface HttpApplication<Context = unknown, Principal = SecurityPrincipal> {
  /**
   * The filter chain, with the dispatcher as its target. It gets each request, and the runtime context as its context.
   */
  readonly chain: {
    execute(request: HttpApiRequest<unknown, Principal>, context: Context): Promise<HttpApiResponse>
  }

  /**
   * Matches a path to a route, so each request has its `route` and `pathParameters`: usually
   * `dispatcher.matchRoute` of the `HttpDispatcher`.
   */
  readonly matchRoute?: (path: string) => RouteMatchResult | undefined

  /**
   * Gives the principal of a request: from the headers (for example a verified token), or from the runtime context,
   * where a gateway put the identity that it verified (for example `parseLambdaPrincipal(context.event)` of
   * `@catalyst-ts/runtime-lambda`, or `parseWorkerPrincipal(context.request)` of `@catalyst-ts/runtime-cloudflare`).
   *
   * It can be async, for example to map the login to your own id with a directory (`enrichPrincipal` of
   * `@catalyst-ts/security-principal`). It runs once for each request, in the event scope of the request and before
   * the filter chain, so each filter sees the final principal. Return `undefined` when there is no valid credential,
   * and let a login policy filter answer `401`: an error that it throws goes to the runtime adapter, which answers
   * `500`.
   */
  readonly parsePrincipal?: (
    headers: Record<string, string[]>,
    context: Context,
  ) => Principal | undefined | PromiseLike<Principal | undefined>

  /**
   * The options of each request: the body parsers and the largest body to parse.
   */
  readonly requestOptions?: HttpApiRequestOptions
}

/**
 * Makes the {@link RawHttpHandler} that a runtime adapter calls: it builds an `HttpApiRequest` from the raw request,
 * runs the filter chain, and returns the status, the headers and the raw body of the response.
 *
 * The chain runs in the event scope of the request (its request id and correlation id, see
 * `@catalyst-ts/async-context`), with the `traceparent` of the request as the active trace context when no tracing
 * library gives one. So logs, audit records and outgoing messages get these facts with no code in the handler.
 *
 * Give a function to build the application on the first request (at cold start), for example a `startup()` of
 * `@catalyst-ts/runtime`. It runs once.
 *
 * An error that the chain does not handle goes to the runtime adapter, which answers `500`. Put the filter from
 * `createErrorFilter` in the chain to answer with problem details.
 *
 * @example
 * ```ts
 * export const handler = createHttpHandler(startup(async () => {
 *   const dispatcher = createHttpDispatcher().route('GET', '/hello', async () => ({ statusCode: 200, headers: {}, body: 'hi' }))
 *   const chain = createFilterChain().use(createErrorFilter()).to((r) => dispatcher.dispatch(r))
 *   return { chain, matchRoute: dispatcher.matchRoute }
 * }))
 * ```
 */
export function createHttpHandler<Context = unknown, Principal = SecurityPrincipal>(
  application: HttpApplication<Context, Principal> | (() => Promise<HttpApplication<Context, Principal>>),
): RawHttpHandler<Context> {
  let built: Promise<HttpApplication<Context, Principal>> | undefined
  const load = async (): Promise<HttpApplication<Context, Principal>> => {
    if (typeof application !== 'function') {
      return application
    }
    built ??= application().catch((error: unknown) => {
      // Try again on the next request
      built = undefined
      throw error
    })
    return await built
  }

  return async (raw, context) => {
    const app = await load()
    const request = new HttpApiRequest<unknown, Principal>({ raw, matchRoute: app.matchRoute }, app.requestOptions)
    const scope = {
      eventId: request.requestId,
      trigger: 'http',
      correlationId: request.correlationId,
      ...(raw.signal === undefined ? {} : { signal: raw.signal }),
    }
    const response = await runInEventScope(scope, () =>
      TraceContextAPI.run(request.traceContext, async () => {
        const parse = app.parsePrincipal
        const final = parse === undefined ? request : request.withPrincipal(await parse(request.headers, context))
        return await app.chain.execute(final, context)
      }),
    )
    return { statusCode: response.statusCode, headers: response.headers, rawBody: response.rawBody }
  }
}
