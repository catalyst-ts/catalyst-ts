/**
 * The application: an HTTP handler with no runtime package and no platform API. `node.ts`, `lambda.ts` and `worker.ts`
 * run it on each runtime.
 */
import { createFilterChain } from '@catalyst-ts/filters'
import type { HttpApiRequest, HttpApiResponse, RawHttpHandler } from '@catalyst-ts/http-api'
import { createErrorFilter, createHttpDispatcher, createHttpHandler, HttpError } from '@catalyst-ts/http-controller'
import { getLibraryLogger } from '@catalyst-ts/logger-api'

const logger = getLibraryLogger('hello')

export interface AppOptions {
  /** The name of the runtime, for the answer of `GET /health`. */
  readonly runtime: string
}

/** Makes the HTTP handler of the application. */
export function createApp(options: AppOptions): RawHttpHandler {
  const dispatcher = createHttpDispatcher()
    .route('GET', '/health', async () => ({
      statusCode: 200,
      headers: {},
      body: { status: 'ok', runtime: options.runtime },
    }))
    .route('GET', '/hello/{name}', async (request) => {
      const name = request.pathParameters.name ?? ''
      if (name.length > 64) {
        throw HttpError.badRequest('The name is longer than 64 characters')
      }
      logger.info('Said hello', { name })
      return { statusCode: 200, headers: {}, body: { hello: name, runtime: options.runtime } }
    })
    // A JSON body that is not valid gives 400, and a body that is not JSON gives 415
    .route('POST', '/echo', async (request) => ({ statusCode: 200, headers: {}, body: { echo: request.body } }))

  const chain = createFilterChain<HttpApiRequest, HttpApiResponse, unknown>()
    .use(createErrorFilter())
    .to(async (request) => await dispatcher.dispatch(request))
  return createHttpHandler({ chain, matchRoute: dispatcher.matchRoute })
}
