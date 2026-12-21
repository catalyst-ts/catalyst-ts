import type { ALBEvent, APIGatewayProxyEvent, APIGatewayProxyEventV2 } from 'aws-lambda'
import { describe, expect, it } from 'vitest'
import { awsEventSource } from './event_source.ts'
import {
  fromAlbEvent,
  fromApiGatewayV1Event,
  fromApiGatewayV2Event,
  toAlbResult,
  toApiGatewayV1Result,
  toApiGatewayV2Result,
} from './events_http.ts'

const v1Event = (overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent => ({
  resource: '/orders/{id}',
  path: '/orders/o 1',
  httpMethod: 'POST',
  headers: { Host: 'api.example.com', 'Content-Type': 'application/json' },
  multiValueHeaders: { Host: ['api.example.com'], 'Content-Type': ['application/json'], Accept: ['a', 'b'] },
  queryStringParameters: { q: 'a&b' },
  multiValueQueryStringParameters: { q: ['a&b', 'c'] },
  pathParameters: { id: 'o 1' },
  stageVariables: null,
  body: '{"item":"book"}',
  isBase64Encoded: false,
  requestContext: {
    requestId: 'req-v1',
    domainName: 'api.example.com',
  } as APIGatewayProxyEvent['requestContext'],
  ...overrides,
})

const v2Event = (overrides: Partial<APIGatewayProxyEventV2> = {}): APIGatewayProxyEventV2 => ({
  version: '2.0',
  routeKey: '$default',
  rawPath: '/orders/o%201',
  rawQueryString: 'q=a%26b&q=c',
  cookies: ['a=1', 'b=2'],
  headers: { host: 'abc.lambda-url.us-east-1.on.aws', 'content-type': 'application/octet-stream' },
  body: Buffer.from([1, 2, 3]).toString('base64'),
  isBase64Encoded: true,
  requestContext: {
    requestId: 'req-v2',
    domainName: 'abc.lambda-url.us-east-1.on.aws',
    http: { method: 'PUT', path: '/orders/o 1', protocol: 'HTTP/1.1', sourceIp: '1.2.3.4', userAgent: 'x' },
  } as APIGatewayProxyEventV2['requestContext'],
  ...overrides,
})

const albEvent = (overrides: Partial<ALBEvent> = {}): ALBEvent => ({
  requestContext: { elb: { targetGroupArn: 'arn:aws:elasticloadbalancing:us-east-1:1:targetgroup/orders/1' } },
  httpMethod: 'GET',
  path: '/orders',
  queryStringParameters: { q: 'a%26b', flag: '' },
  headers: { host: 'orders.internal', 'x-forwarded-proto': 'http' },
  body: '',
  isBase64Encoded: false,
  ...overrides,
})

describe('HTTP events to raw requests', () => {
  it('maps an API Gateway REST API event, and encodes the decoded query again', () => {
    const raw = fromApiGatewayV1Event(v1Event())
    expect(raw).toEqual({
      method: 'POST',
      url: 'https://api.example.com/orders/o%201?q=a%26b&q=c',
      headers: { Host: ['api.example.com'], 'Content-Type': ['application/json'], Accept: ['a', 'b'] },
      body: '{"item":"book"}',
      requestId: 'req-v1',
    })
  })

  it('maps an HTTP API or Function URL event, with cookies and a binary body', () => {
    const raw = fromApiGatewayV2Event(v2Event())
    expect(raw.method).toBe('PUT')
    expect(raw.url).toBe('https://abc.lambda-url.us-east-1.on.aws/orders/o%201?q=a%26b&q=c')
    expect(raw.headers.cookie).toEqual(['a=1; b=2'])
    expect([...(raw.body as Uint8Array)]).toEqual([1, 2, 3])
    expect(raw.requestId).toBe('req-v2')
  })

  it('maps an ALB event, without decoding the query, with the forwarded protocol', () => {
    const raw = fromAlbEvent(albEvent())
    expect(raw.url).toBe('http://orders.internal/orders?q=a%26b&flag')
    expect(raw.body).toBeUndefined()
    const multi = fromAlbEvent(
      albEvent({
        headers: undefined,
        multiValueHeaders: { host: ['orders.internal'], accept: ['a', 'b'] },
        queryStringParameters: undefined,
        multiValueQueryStringParameters: { id: ['1', '2'] },
      }),
    )
    expect(multi.headers.accept).toEqual(['a', 'b'])
    expect(multi.url).toBe('https://orders.internal/orders?id=1&id=2')
  })

  it('finds the source of an event', () => {
    expect(awsEventSource(v1Event())).toBe('apigateway-v1')
    expect(awsEventSource(v2Event())).toBe('apigateway-v2')
    expect(awsEventSource(albEvent())).toBe('alb')
    expect(awsEventSource({ any: 'thing' })).toBeUndefined()
    expect(awsEventSource(null)).toBeUndefined()
  })
})

describe('raw responses to Lambda results', () => {
  const response = {
    statusCode: 201,
    headers: { 'Content-Type': ['application/json'], 'Set-Cookie': ['a=1', 'b=2'], Vary: ['Accept', 'Origin'] },
    rawBody: '{"id":"o-1"}',
  }

  it('gives a REST API result with multi-value headers', async () => {
    expect(await toApiGatewayV1Result(response)).toEqual({
      statusCode: 201,
      multiValueHeaders: response.headers,
      body: '{"id":"o-1"}',
      isBase64Encoded: false,
    })
  })

  it('gives an HTTP API result with cookies, joined headers and a base64 binary body', async () => {
    const result = await toApiGatewayV2Result({ ...response, rawBody: new Uint8Array([255, 0]) })
    expect(result).toEqual({
      statusCode: 201,
      headers: { 'Content-Type': 'application/json', Vary: 'Accept, Origin' },
      cookies: ['a=1', 'b=2'],
      body: Buffer.from([255, 0]).toString('base64'),
      isBase64Encoded: true,
    })
  })

  it('gives an ALB result with a status description, in the header form of the target group', async () => {
    const single = await toAlbResult(response)
    expect(single.statusDescription).toBe('201 Created')
    expect(single.headers).toEqual({ 'Content-Type': 'application/json', 'Set-Cookie': 'b=2', Vary: 'Accept, Origin' })
    const multi = await toAlbResult(
      { statusCode: 204, headers: { 'Set-Cookie': ['a=1', 'b=2'] } },
      { multiValueHeaders: true },
    )
    expect(multi).toEqual({
      statusCode: 204,
      statusDescription: '204 No Content',
      multiValueHeaders: { 'Set-Cookie': ['a=1', 'b=2'] },
      body: '',
      isBase64Encoded: false,
    })
  })

  it('reads a stream body, up to a limit', async () => {
    const stream = () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('hello'))
          controller.close()
        },
      })
    const result = await toApiGatewayV1Result({ statusCode: 200, headers: {}, rawBody: stream() })
    expect(Buffer.from(result.body, 'base64').toString()).toBe('hello')
    await expect(
      toApiGatewayV1Result({ statusCode: 200, headers: {}, rawBody: stream() }, { maxBodyBytes: 3 }),
    ).rejects.toThrow(RangeError)
  })
})
