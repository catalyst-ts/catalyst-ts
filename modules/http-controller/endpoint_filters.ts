import type { Filter, NextFn } from '@catalyst-ts/filters'
import { type HttpApiRequest, HttpApiResponse } from '@catalyst-ts/http-api'
import { getLibraryLogger } from '@catalyst-ts/logger-api'

const logger = getLibraryLogger('@catalyst-ts/http-controller')

/**
 * The result of a health check: a status, and other fields for the response body. `aggregateHealth()` of
 * `@catalyst-ts/repository` gives this shape.
 */
export interface HealthReport {
  readonly status: 'OK' | 'DEGRADED' | 'ERROR' | 'UNKNOWN'
}

/**
 * Options for {@link createHealthFilter}.
 */
export interface HealthFilterOptions {
  /** Checks the health, for example `() => aggregateHealth(registry)`. */
  readonly check: () => Promise<HealthReport>
  /** The path of the health endpoint. The default is `/health`. */
  readonly path?: string
  /** Send only the status, not the dependencies. The default is false. */
  readonly statusOnly?: boolean
}

function isEndpoint(request: HttpApiRequest<unknown, unknown>, path: string): boolean {
  return (request.method === 'GET' || request.method === 'HEAD') && request.path === path
}

/**
 * Answers `GET /health` before authentication, with 200 for OK and DEGRADED, and 503 for ERROR and UNKNOWN, so a
 * load balancer can use it. Put it after the CORS filter and before the authentication filter. Other requests go on.
 */
export function createHealthFilter<Principal, Context>(
  options: HealthFilterOptions,
): Filter<HttpApiRequest<unknown, Principal>, HttpApiResponse, Context> {
  return new HealthFilterImpl<Principal, Context>(options)
}

class HealthFilterImpl<Principal, Context>
  implements Filter<HttpApiRequest<unknown, Principal>, HttpApiResponse, Context>
{
  readonly #options: HealthFilterOptions
  readonly #path: string

  constructor(options: HealthFilterOptions) {
    this.#options = options
    this.#path = options.path ?? '/health'
  }

  async around(
    request: HttpApiRequest<unknown, Principal>,
    _context: Context,
    next: NextFn<HttpApiRequest<unknown, Principal>, HttpApiResponse>,
  ): Promise<HttpApiResponse> {
    if (!isEndpoint(request, this.#path)) {
      return await next(request)
    }
    let report: HealthReport
    try {
      report = await this.#options.check()
    } catch (error: unknown) {
      logger.error('Health check failed', { error })
      report = { status: 'ERROR' }
    }
    const healthy = report.status === 'OK' || report.status === 'DEGRADED'
    return HttpApiResponse.of({
      statusCode: healthy ? 200 : 503,
      headers: { 'Cache-Control': ['no-store'] },
      body: this.#options.statusOnly === true ? { status: report.status } : report,
    })
  }
}

/**
 * Options for {@link createMetadataFilter}.
 */
export interface MetadataFilterOptions {
  /** Gives the API description, for example an OpenAPI document. It is loaded once. */
  readonly document: () => Promise<Readonly<Record<string, unknown>>>
  /** The path of the metadata endpoint. The default is `/openapi.json`. */
  readonly path?: string
  /** The deployed version, written to `info.version` of the document. */
  readonly version?: string
}

/**
 * Answers `GET /openapi.json` with the API description, before authentication. The document is loaded on the first
 * request, and `info.version` gets the deployed version, so the description and the code do not disagree.
 */
export function createMetadataFilter<Principal, Context>(
  options: MetadataFilterOptions,
): Filter<HttpApiRequest<unknown, Principal>, HttpApiResponse, Context> {
  return new MetadataFilterImpl<Principal, Context>(options)
}

class MetadataFilterImpl<Principal, Context>
  implements Filter<HttpApiRequest<unknown, Principal>, HttpApiResponse, Context>
{
  readonly #options: MetadataFilterOptions
  readonly #path: string
  #document: Promise<Readonly<Record<string, unknown>>> | undefined

  constructor(options: MetadataFilterOptions) {
    this.#options = options
    this.#path = options.path ?? '/openapi.json'
  }

  async around(
    request: HttpApiRequest<unknown, Principal>,
    _context: Context,
    next: NextFn<HttpApiRequest<unknown, Principal>, HttpApiResponse>,
  ): Promise<HttpApiResponse> {
    if (!isEndpoint(request, this.#path)) {
      return await next(request)
    }
    this.#document ??= this.#load().catch((error: unknown) => {
      this.#document = undefined
      throw error
    })
    return HttpApiResponse.of({ statusCode: 200, headers: {}, accept: request.accept, body: await this.#document })
  }

  async #load(): Promise<Readonly<Record<string, unknown>>> {
    const document = await this.#options.document()
    if (this.#options.version === undefined) {
      return document
    }
    const info = (document.info ?? {}) as Record<string, unknown>
    return { ...document, info: { ...info, version: this.#options.version } }
  }
}
