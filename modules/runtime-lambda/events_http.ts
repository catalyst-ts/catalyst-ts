import { STATUS_CODES } from 'node:http'
import {
  type HttpResponseBytes,
  type RawHttpRequest,
  type RawHttpResponse,
  readResponseBody,
} from '@catalyst-ts/http-api'
import type {
  ALBEvent,
  ALBResult,
  APIGatewayProxyEvent,
  APIGatewayProxyEventV2,
  APIGatewayProxyResult,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda'

/**
 * The largest response that a buffered Lambda function can return is 6 MB for the whole result. A body is limited to
 * a little less, so that the headers fit, and base64 makes binary data a third larger.
 */
export const MAX_BUFFERED_RESPONSE_BYTES = 6_000_000

/**
 * Options of the functions that map a raw response to a Lambda result.
 */
export interface ToResultOptions {
  /**
   * The largest stream body to read into the result. The default is {@link MAX_BUFFERED_RESPONSE_BYTES}. Use
   * response streaming for larger bodies.
   */
  readonly maxBodyBytes?: number
}

function decodeBody(body: string | null | undefined, isBase64Encoded: boolean): string | Uint8Array | undefined {
  if (body === null || body === undefined || body === '') {
    return undefined
  }
  return isBase64Encoded ? new Uint8Array(Buffer.from(body, 'base64')) : body
}

function encodeBody(body: HttpResponseBytes | undefined): { body: string; isBase64Encoded: boolean } {
  if (body === undefined) {
    return { body: '', isBase64Encoded: false }
  }
  if (typeof body === 'string') {
    return { body, isBase64Encoded: false }
  }
  return { body: Buffer.from(body.buffer, body.byteOffset, body.byteLength).toString('base64'), isBase64Encoded: true }
}

/** Joins single and multi-value maps: the multi-value map wins, as in the Lambda event. */
function multiValues(
  single: Record<string, string | undefined> | null | undefined,
  multi: Record<string, string[] | undefined> | null | undefined,
): Record<string, string[]> {
  const result: Record<string, string[]> = {}
  for (const [name, value] of Object.entries(single ?? {})) {
    if (value !== undefined) {
      result[name] = [value]
    }
  }
  for (const [name, values] of Object.entries(multi ?? {})) {
    if (values !== undefined) {
      result[name] = values
    }
  }
  return result
}

function headerValue(headers: Record<string, string[]>, name: string): string | undefined {
  const lower = name.toLowerCase()
  for (const [key, values] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) {
      return values[0]
    }
  }
  return undefined
}

function buildUrl(headers: Record<string, string[]>, fallbackHost: string | undefined, path: string, query: string) {
  const protocol = headerValue(headers, 'x-forwarded-proto')?.split(',')[0]?.trim() === 'http' ? 'http' : 'https'
  const host = headerValue(headers, 'host') ?? fallbackHost ?? 'localhost'
  const url = new URL(`${protocol}://${host}`)
  url.pathname = path
  url.search = query
  return url.href
}

/**
 * Returns true for an API Gateway REST API event (payload format 1.0).
 */
export function isApiGatewayV1Event(event: unknown): event is APIGatewayProxyEvent {
  const e = event as Partial<APIGatewayProxyEvent> | null
  return (
    typeof e?.httpMethod === 'string' &&
    typeof e.requestContext === 'object' &&
    typeof (e.requestContext as { elb?: unknown }).elb !== 'object' &&
    typeof e.requestContext.requestId === 'string'
  )
}

/**
 * Returns true for an API Gateway HTTP API or a Lambda Function URL event (payload format 2.0).
 */
export function isApiGatewayV2Event(event: unknown): event is APIGatewayProxyEventV2 {
  const e = event as Partial<APIGatewayProxyEventV2> | null
  return e?.version === '2.0' && typeof e.rawPath === 'string' && typeof e.requestContext?.http === 'object'
}

/**
 * Returns true for an Application Load Balancer event.
 */
export function isAlbEvent(event: unknown): event is ALBEvent {
  const e = event as Partial<ALBEvent> | null
  return typeof e?.httpMethod === 'string' && typeof e.requestContext?.elb === 'object'
}

/**
 * Maps an API Gateway REST API event (payload format 1.0) to a raw request. API Gateway decodes the query
 * parameters, so they are encoded again. The request id is the API Gateway request id.
 */
export function fromApiGatewayV1Event(event: APIGatewayProxyEvent): RawHttpRequest {
  const headers = multiValues(event.headers, event.multiValueHeaders)
  const query = new URLSearchParams()
  for (const [name, values] of Object.entries(
    multiValues(event.queryStringParameters, event.multiValueQueryStringParameters),
  )) {
    for (const value of values) {
      query.append(name, value)
    }
  }
  return {
    method: event.httpMethod,
    url: buildUrl(headers, event.requestContext.domainName, event.path, query.toString()),
    headers,
    body: decodeBody(event.body, event.isBase64Encoded),
    requestId: event.requestContext.requestId,
  }
}

/**
 * Maps an API Gateway HTTP API or Function URL event (payload format 2.0) to a raw request. The cookies go back into
 * the `Cookie` header.
 */
export function fromApiGatewayV2Event(event: APIGatewayProxyEventV2): RawHttpRequest {
  const headers = multiValues(event.headers, undefined)
  if (event.cookies !== undefined && event.cookies.length > 0) {
    headers.cookie = [event.cookies.join('; ')]
  }
  return {
    method: event.requestContext.http.method,
    url: buildUrl(headers, event.requestContext.domainName, event.rawPath, event.rawQueryString),
    headers,
    body: decodeBody(event.body, event.isBase64Encoded),
    requestId: event.requestContext.requestId,
  }
}

/**
 * Maps an Application Load Balancer event to a raw request, with or without multi-value headers. The load balancer
 * does not decode the query parameters, so they are used as they are.
 */
export function fromAlbEvent(event: ALBEvent): RawHttpRequest {
  const headers = multiValues(event.headers, event.multiValueHeaders)
  const parts: string[] = []
  for (const [name, values] of Object.entries(
    multiValues(event.queryStringParameters, event.multiValueQueryStringParameters),
  )) {
    for (const value of values) {
      parts.push(value === '' ? name : `${name}=${value}`)
    }
  }
  return {
    method: event.httpMethod,
    url: buildUrl(headers, undefined, event.path, parts.join('&')),
    headers,
    body: decodeBody(event.body, event.isBase64Encoded),
  }
}

/**
 * Maps a raw response to an API Gateway REST API result. All headers are multi-value headers, so several
 * `Set-Cookie` headers are kept. A binary body is base64-encoded; the API must accept binary media types.
 */
export async function toApiGatewayV1Result(
  response: RawHttpResponse,
  options: ToResultOptions = {},
): Promise<APIGatewayProxyResult> {
  const body = await readBody(response, options)
  return { statusCode: response.statusCode, multiValueHeaders: response.headers, ...encodeBody(body) }
}

/**
 * Maps a raw response to an HTTP API or Function URL result. `Set-Cookie` headers become `cookies`, and other headers
 * with several values are joined with commas, because payload format 2.0 has no multi-value headers.
 */
export async function toApiGatewayV2Result(
  response: RawHttpResponse,
  options: ToResultOptions = {},
): Promise<APIGatewayProxyStructuredResultV2> {
  const body = await readBody(response, options)
  const headers: Record<string, string> = {}
  let cookies: string[] | undefined
  for (const [name, values] of Object.entries(response.headers)) {
    if (name.toLowerCase() === 'set-cookie') {
      cookies = [...(cookies ?? []), ...values]
    } else {
      headers[name] = values.join(', ')
    }
  }
  return {
    statusCode: response.statusCode,
    headers,
    ...(cookies === undefined ? {} : { cookies }),
    ...encodeBody(body),
  }
}

/**
 * Maps a raw response to an Application Load Balancer result. Give `multiValueHeaders: true` when the target group
 * has multi-value headers on (the event then has `multiValueHeaders`): the load balancer needs the same form in
 * the result. Without it, headers with several values are joined with commas, and only the last `Set-Cookie` is kept.
 */
export async function toAlbResult(
  response: RawHttpResponse,
  options: ToResultOptions & { readonly multiValueHeaders?: boolean } = {},
): Promise<ALBResult> {
  const body = await readBody(response, options)
  const status = { statusCode: response.statusCode, statusDescription: statusDescription(response.statusCode) }
  if (options.multiValueHeaders === true) {
    return { ...status, multiValueHeaders: response.headers, ...encodeBody(body) }
  }
  const headers: Record<string, string> = {}
  for (const [name, values] of Object.entries(response.headers)) {
    headers[name] = name.toLowerCase() === 'set-cookie' ? (values.at(-1) ?? '') : values.join(', ')
  }
  return { ...status, headers, ...encodeBody(body) }
}

function statusDescription(statusCode: number): string {
  return `${statusCode} ${STATUS_CODES[statusCode] ?? 'Unknown'}`
}

async function readBody(response: RawHttpResponse, options: ToResultOptions): Promise<HttpResponseBytes | undefined> {
  return response.rawBody === undefined
    ? undefined
    : await readResponseBody(response.rawBody, options.maxBodyBytes ?? MAX_BUFFERED_RESPONSE_BYTES)
}
