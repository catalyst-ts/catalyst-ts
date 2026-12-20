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
 * The parts of an HTTP application that {@link httpHandler} connects to a runtime.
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
   * Parses the principal from the request headers, for example from a verified token.
   */
  readonly parsePrincipal?: (headers: Record<string, string[]>) => Principal | undefined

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
 * An error that the chain does not handle goes to the runtime adapter, which answers `500`. Put an `ErrorFilter`
 * in the chain to answer with problem details.
 *
 * @example
 * ```ts
 * export const handler = httpHandler(startup(async () => {
 *   const dispatcher = new HttpDispatcher().route('GET', '/hello', async () => ({ statusCode: 200, headers: {}, body: 'hi' }))
 *   const chain = new DefaultFilterChainBuilder().addFilter(new ErrorFilter()).setTarget((r) => dispatcher.dispatch(r)).build()
 *   return { chain, matchRoute: dispatcher.matchRoute }
 * }))
 * ```
 */
export function httpHandler<Context = unknown, Principal = SecurityPrincipal>(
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
    const request = new HttpApiRequest<unknown, Principal>(
      { raw, matchRoute: app.matchRoute, parsePrincipal: app.parsePrincipal },
      app.requestOptions,
    )
    const scope = { eventId: request.requestId, trigger: 'http', correlationId: request.correlationId }
    const response = await runInEventScope(scope, () =>
      TraceContextAPI.with(request.traceContext, () => app.chain.execute(request, context)),
    )
    return { statusCode: response.statusCode, headers: response.headers, rawBody: response.rawBody }
  }
}
