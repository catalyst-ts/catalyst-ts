import type { HttpApiRequest, HttpApiResponse } from '@catalyst-ts/http-api'
import {
  type Attributes,
  context,
  type MeterProvider,
  metrics,
  propagation,
  SpanKind,
  SpanStatusCode,
  type TextMapGetter,
  type TracerProvider,
  trace,
} from '@opentelemetry/api'
import { INSTRUMENTATION_SCOPE } from './scope.ts'

/**
 * The filter of {@link createOtelHttpFilter}: a filter of `@catalyst-ts/filters` (give it to
 * `createFilterChain().use()`). This package declares the shape itself, so it does not depend on
 * `@catalyst-ts/filters`.
 */
export interface OtelHttpFilter<Event, Result, Context> {
  around(event: Event, context: Context, next: (event: Event) => Promise<Result>): Promise<Result>
}

/**
 * Options of {@link createOtelHttpFilter}.
 */
export interface OtelHttpFilterOptions {
  /** The tracer provider. The default is the global provider. */
  readonly tracerProvider?: TracerProvider
  /** The meter provider. The default is the global provider. */
  readonly meterProvider?: MeterProvider
  /**
   * When the filter starts its own server span:
   *
   * - `auto` (default): only when there is no active span. When auto-instrumentation (for example of `node:http` or
   *   of Lambda) made the server span, the filter names it with the route and adds `http.route`.
   * - `always`: always, as a child of the active span.
   */
  readonly startSpan?: 'auto' | 'always'
}

/** Reads a carrier field from request headers in any case. */
const headerGetter: TextMapGetter<Record<string, string[]>> = {
  keys: (headers) => Object.keys(headers).map((name) => name.toLowerCase()),
  get: (headers, key) => {
    for (const [name, values] of Object.entries(headers)) {
      if (name.toLowerCase() === key) {
        return values
      }
    }
    return undefined
  },
}

function errorType(error: unknown): string {
  return error instanceof Error ? error.name : '_OTHER'
}

/**
 * An `around` HTTP filter that traces each request with the semantic conventions of HTTP servers. The span name is
 * the method and the route template (`GET /orders/{id}`), so the names stay few.
 *
 * - With a server span from auto-instrumentation, it names that span, and adds `http.route`. The instrumentation
 *   records the status and the metrics.
 * - Without one (Cloudflare Workers, or Lambda without instrumentation), it starts a server span, with the parent from
 *   the request headers (the global propagator), and records the status, the error and the
 *   `http.server.request.duration` metric. A status of 500 or more is an error.
 *
 * Put it first in the chain, so the span covers the other filters.
 */
export function createOtelHttpFilter<Principal = unknown, Context = unknown>(
  options: OtelHttpFilterOptions = {},
): OtelHttpFilter<HttpApiRequest<unknown, Principal>, HttpApiResponse, Context> {
  const tracer = (options.tracerProvider ?? trace.getTracerProvider()).getTracer(INSTRUMENTATION_SCOPE)
  const duration = (options.meterProvider ?? metrics.getMeterProvider())
    .getMeter(INSTRUMENTATION_SCOPE)
    .createHistogram('http.server.request.duration', {
      unit: 's',
      description: 'Duration of HTTP server requests.',
    })

  return {
    async around(
      request: HttpApiRequest<unknown, Principal>,
      _context: Context,
      next: (event: HttpApiRequest<unknown, Principal>) => Promise<HttpApiResponse>,
    ): Promise<HttpApiResponse> {
      const route = request.route
      const name = route === undefined ? request.method : `${request.method} ${route}`
      const active = trace.getActiveSpan()
      if (options.startSpan !== 'always' && active?.isRecording() === true) {
        active.updateName(name)
        if (route !== undefined) {
          active.setAttribute('http.route', route)
        }
        return await next(request)
      }

      const parent =
        active === undefined ? propagation.extract(context.active(), request.headers, headerGetter) : context.active()
      const scheme = request.url.protocol.replace(':', '')
      const attributes: Attributes = {
        'http.request.method': request.method,
        'url.path': request.url.pathname,
        'url.scheme': scheme,
        'server.address': request.url.hostname,
        ...(route === undefined ? {} : { 'http.route': route }),
      }
      const span = tracer.startSpan(name, { kind: SpanKind.SERVER, attributes }, parent)
      const started = performance.now()
      const metric: Attributes = {
        'http.request.method': request.method,
        'url.scheme': scheme,
        ...(route === undefined ? {} : { 'http.route': route }),
      }
      try {
        const response = await context.with(trace.setSpan(parent, span), () => next(request))
        span.setAttribute('http.response.status_code', response.statusCode)
        metric['http.response.status_code'] = response.statusCode
        if (response.statusCode >= 500) {
          span.setStatus({ code: SpanStatusCode.ERROR })
          span.setAttribute('error.type', String(response.statusCode))
          metric['error.type'] = String(response.statusCode)
        }
        return response
      } catch (error) {
        span.recordException(error instanceof Error ? error : String(error))
        span.setStatus({ code: SpanStatusCode.ERROR, message: error instanceof Error ? error.message : undefined })
        span.setAttribute('error.type', errorType(error))
        metric['error.type'] = errorType(error)
        throw error
      } finally {
        span.end()
        duration.record((performance.now() - started) / 1000, metric)
      }
    },
  }
}
