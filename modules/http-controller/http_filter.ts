import type { HttpApiRequest, HttpApiResponse } from '@catalyst-ts/http-api'

/**
 * A filter for HTTP requests, such as the error, CORS, health and metadata filters of this package. It is a filter of
 * `@catalyst-ts/filters` (give it to `createFilterChain().use()`). This package declares the shape itself, so it
 * does not depend on `@catalyst-ts/filters`.
 *
 * @template Principal - The principal of the request
 * @template Context - The context of the chain
 */
export interface HttpFilter<Principal, Context> {
  around(
    request: HttpApiRequest<unknown, Principal>,
    context: Context,
    next: (request: HttpApiRequest<unknown, Principal>) => Promise<HttpApiResponse>,
  ): Promise<HttpApiResponse>
}
