import type { RawHttpRequest } from './request.ts'
import type { RawHttpResponse } from './response.ts'

/**
 * The function that a runtime adapter calls for each HTTP request: a raw request in, a raw response out. The same
 * function runs on each runtime, so an application exports one, and each adapter maps its own request form to it.
 *
 * @typeParam Context - What the runtime gives with each request, for example the Lambda context or the Worker `env`.
 * Code that must run on each runtime does not depend on it.
 */
export type RawHttpHandler<Context = unknown> = (request: RawHttpRequest, context: Context) => Promise<RawHttpResponse>
