import { Readable, type Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { isResponseStream, type RawHttpHandler, type RawHttpRequest, type RawHttpResponse } from '@catalyst-ts/http-api'
import { getLibraryLogger } from '@catalyst-ts/logger-api'
import type {
  ALBEvent,
  ALBResult,
  APIGatewayProxyEvent,
  APIGatewayProxyEventV2,
  APIGatewayProxyResult,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda'
import { type DeadlineOptions, deadlineSignal } from './deadline.ts'
import {
  fromAlbEvent,
  fromApiGatewayV1Event,
  fromApiGatewayV2Event,
  isAlbEvent,
  isApiGatewayV1Event,
  isApiGatewayV2Event,
  type ToResultOptions,
  toAlbResult,
  toApiGatewayV1Result,
  toApiGatewayV2Result,
} from './events_http.ts'

const logger = getLibraryLogger('@catalyst-ts/runtime-lambda')

/**
 * What a Lambda handler gives the application with each event: the event as Lambda sent it, and the Lambda context.
 * Code that must also run on other runtimes does not use it.
 */
export interface LambdaInvocation<Event = unknown> {
  readonly event: Event
  readonly context: Context
}

/** The HTTP events that {@link createLambdaHttpHandler} accepts. */
export type LambdaHttpEvent = APIGatewayProxyEvent | APIGatewayProxyEventV2 | ALBEvent

/** The result of {@link createLambdaHttpHandler}, in the form of the event source. */
export type LambdaHttpResult = APIGatewayProxyResult | APIGatewayProxyStructuredResultV2 | ALBResult

/**
 * Options of {@link createLambdaHttpHandler}.
 */
export type LambdaHttpOptions = ToResultOptions & DeadlineOptions

const problem = (statusCode: number, title: string): RawHttpResponse => ({
  statusCode,
  headers: { 'Content-Type': ['application/problem+json'] },
  rawBody: JSON.stringify({ title, status: statusCode }),
})

function toRaw(event: LambdaHttpEvent): RawHttpRequest {
  if (isApiGatewayV2Event(event)) return fromApiGatewayV2Event(event)
  if (isAlbEvent(event)) return fromAlbEvent(event)
  if (isApiGatewayV1Event(event)) return fromApiGatewayV1Event(event)
  throw new TypeError('The event is not an API Gateway, Function URL or ALB event')
}

async function respond(
  handler: RawHttpHandler<LambdaInvocation<LambdaHttpEvent>>,
  event: LambdaHttpEvent,
  context: Context,
  options: DeadlineOptions,
): Promise<RawHttpResponse> {
  let raw: RawHttpRequest
  try {
    const signal = deadlineSignal(context, options.deadlineMarginMs)
    raw = signal === undefined ? toRaw(event) : { ...toRaw(event), signal }
  } catch (error) {
    logger.warn('The HTTP event cannot be mapped to a request', { error })
    return problem(400, 'Bad Request')
  }
  try {
    return await handler(raw, { event, context })
  } catch (error) {
    logger.error('The HTTP handler failed', { method: raw.method, url: raw.url, error })
    return problem(500, 'Internal Server Error')
  }
}

/**
 * Makes a Lambda handler for HTTP events: API Gateway REST APIs (payload 1.0), HTTP APIs and Function URLs (payload
 * 2.0), and Application Load Balancers. It finds the source from each event, and answers in the form of that source.
 *
 * A stream body is read into the result (up to `maxBodyBytes`). For Function URLs with response streaming, use
 * {@link createLambdaStreamingHttpHandler}. An error of the handler gives `500` with problem details.
 */
export function createLambdaHttpHandler(
  handler: RawHttpHandler<LambdaInvocation<LambdaHttpEvent>>,
  options: LambdaHttpOptions = {},
): (event: LambdaHttpEvent, context: Context) => Promise<LambdaHttpResult> {
  return async (event, context) => {
    const response = await respond(handler, event, context, options)
    try {
      return await toResult(event, response, options)
    } catch (error) {
      // For example a stream body that is larger than maxBodyBytes
      logger.error('The HTTP response cannot be sent', { error })
      return await toResult(event, problem(500, 'Internal Server Error'), options)
    }
  }
}

async function toResult(
  event: LambdaHttpEvent,
  response: RawHttpResponse,
  options: LambdaHttpOptions,
): Promise<LambdaHttpResult> {
  if (isApiGatewayV2Event(event)) return await toApiGatewayV2Result(response, options)
  if (isAlbEvent(event)) {
    return await toAlbResult(response, { ...options, multiValueHeaders: event.multiValueHeaders !== undefined })
  }
  return await toApiGatewayV1Result(response, options)
}

/**
 * The part of the `awslambda` global of the Node.js Lambda runtime that response streaming uses.
 */
export interface AwsLambdaStreaming {
  streamifyResponse(
    handler: (event: APIGatewayProxyEventV2, responseStream: Writable, context: Context) => Promise<void>,
  ): unknown
  readonly HttpResponseStream: {
    from(
      responseStream: Writable,
      metadata: { statusCode: number; headers?: Record<string, string>; cookies?: string[] },
    ): Writable
  }
}

/**
 * Makes a Lambda handler for a Function URL with response streaming (invoke mode `RESPONSE_STREAM`). The status and
 * the headers are sent first, then the body as it comes: a stream body is not read into memory, and it can be larger
 * than 6 MB.
 *
 * Export the result as the handler. It uses the `awslambda` global of the Lambda runtime; give `awslambda` in a test.
 */
export function createLambdaStreamingHttpHandler(
  handler: RawHttpHandler<LambdaInvocation<LambdaHttpEvent>>,
  options: DeadlineOptions & { readonly awslambda?: AwsLambdaStreaming } = {},
): unknown {
  const runtime = options.awslambda ?? (globalThis as { awslambda?: AwsLambdaStreaming }).awslambda
  if (runtime === undefined) {
    throw new Error('Response streaming needs the awslambda global of the Lambda Node.js runtime')
  }
  return runtime.streamifyResponse(async (event, responseStream, context) => {
    const response = await respond(handler, event, context, options)
    const headers: Record<string, string> = {}
    const cookies: string[] = []
    for (const [name, values] of Object.entries(response.headers)) {
      if (name.toLowerCase() === 'set-cookie') {
        cookies.push(...values)
      } else {
        headers[name] = values.join(', ')
      }
    }
    const stream = runtime.HttpResponseStream.from(responseStream, {
      statusCode: response.statusCode,
      headers,
      ...(cookies.length === 0 ? {} : { cookies }),
    })
    const body = response.rawBody
    if (body !== undefined && isResponseStream(body)) {
      await pipeline(Readable.fromWeb(body as NodeReadableStream<Uint8Array>), stream)
    } else {
      // Lambda needs at least one write before the end, or the metadata is not sent
      stream.write(body ?? '')
      stream.end()
    }
  })
}
