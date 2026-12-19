/**
 * Builders of Lambda events for tests: each gives a realistic event, and takes the fields to change.
 *
 * @module
 */
import type {
  ALBEvent,
  APIGatewayProxyEvent,
  APIGatewayProxyEventV2,
  EventBridgeEvent,
  SNSEvent,
  SNSMessage,
  SQSEvent,
  SQSRecord,
} from 'aws-lambda'

const REGION = 'us-east-1'
const ACCOUNT = '123456789012'

/** Encodes a request body for an event: text as it is, bytes as base64. */
function eventBody(body: string | Uint8Array | undefined): { body: string | null; isBase64Encoded: boolean } {
  if (body === undefined) {
    return { body: null, isBase64Encoded: false }
  }
  return typeof body === 'string'
    ? { body, isBase64Encoded: false }
    : { body: Buffer.from(body).toString('base64'), isBase64Encoded: true }
}

/** The parts of an HTTP request that the HTTP event builders take. */
export interface TestHttpRequest {
  readonly method?: string
  /** The path and the query, for example `/orders?status=open`. */
  readonly path?: string
  readonly headers?: Record<string, string>
  readonly body?: string | Uint8Array
}

function splitPath(path: string): { path: string; query: URLSearchParams; rawQuery: string } {
  const index = path.indexOf('?')
  const rawQuery = index === -1 ? '' : path.slice(index + 1)
  return { path: index === -1 ? path : path.slice(0, index), query: new URLSearchParams(rawQuery), rawQuery }
}

function grouped(query: URLSearchParams): Record<string, string[]> {
  const result: Record<string, string[]> = {}
  for (const [name, value] of query) {
    result[name] = [...(result[name] ?? []), value]
  }
  return result
}

/** An API Gateway REST API event (payload format 1.0). */
export function apiGatewayV1Event(request: TestHttpRequest = {}): APIGatewayProxyEvent {
  const { path, query } = splitPath(request.path ?? '/')
  const headers = { Host: 'api.example.com', ...request.headers }
  const multiQuery = grouped(query)
  const hasQuery = Object.keys(multiQuery).length > 0
  return {
    resource: '/{proxy+}',
    path: decodeURIComponent(path),
    httpMethod: request.method ?? 'GET',
    headers,
    multiValueHeaders: Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, [value]])),
    queryStringParameters: hasQuery
      ? Object.fromEntries(Object.entries(multiQuery).map(([name, values]) => [name, values.at(-1) as string]))
      : null,
    multiValueQueryStringParameters: hasQuery ? multiQuery : null,
    pathParameters: null,
    stageVariables: null,
    ...eventBody(request.body),
    requestContext: {
      accountId: ACCOUNT,
      apiId: 'api',
      domainName: headers.Host,
      httpMethod: request.method ?? 'GET',
      path: `/prod${path}`,
      protocol: 'HTTP/1.1',
      requestId: `req-${crypto.randomUUID()}`,
      requestTimeEpoch: Date.now(),
      resourceId: 'resource',
      resourcePath: '/{proxy+}',
      stage: 'prod',
      identity: { sourceIp: '192.0.2.1', userAgent: 'test' },
    } as APIGatewayProxyEvent['requestContext'],
  }
}

/** An API Gateway HTTP API or Lambda Function URL event (payload format 2.0). */
export function apiGatewayV2Event(request: TestHttpRequest = {}): APIGatewayProxyEventV2 {
  const { path, rawQuery } = splitPath(request.path ?? '/')
  const headers: Record<string, string> = { host: 'abc123.lambda-url.us-east-1.on.aws' }
  let cookies: string[] | undefined
  for (const [name, value] of Object.entries(request.headers ?? {})) {
    if (name.toLowerCase() === 'cookie') {
      cookies = value.split(/;\s*/)
    } else {
      headers[name.toLowerCase()] = value
    }
  }
  const method = request.method ?? 'GET'
  return {
    version: '2.0',
    routeKey: '$default',
    rawPath: path,
    rawQueryString: rawQuery,
    ...(cookies === undefined ? {} : { cookies }),
    headers,
    ...(request.body === undefined
      ? { isBase64Encoded: false }
      : (eventBody(request.body) as { body: string; isBase64Encoded: boolean })),
    requestContext: {
      accountId: ACCOUNT,
      apiId: 'abc123',
      domainName: headers.host,
      domainPrefix: 'abc123',
      http: { method, path: decodeURIComponent(path), protocol: 'HTTP/1.1', sourceIp: '192.0.2.1', userAgent: 'test' },
      requestId: `req-${crypto.randomUUID()}`,
      routeKey: '$default',
      stage: '$default',
      time: new Date().toUTCString(),
      timeEpoch: Date.now(),
    },
  }
}

/**
 * An Application Load Balancer event. Give `multiValueHeaders: true` for a target group with multi-value headers on.
 */
export function albEvent(request: TestHttpRequest & { readonly multiValueHeaders?: boolean } = {}): ALBEvent {
  const { path, rawQuery } = splitPath(request.path ?? '/')
  const headers: Record<string, string> = { host: 'orders.example.com', 'x-forwarded-proto': 'https' }
  for (const [name, value] of Object.entries(request.headers ?? {})) {
    headers[name.toLowerCase()] = value
  }
  // The load balancer passes the query parameters without decoding them
  const query: Record<string, string[]> = {}
  for (const part of rawQuery === '' ? [] : rawQuery.split('&')) {
    const [name, value = ''] = part.split('=')
    query[name] = [...(query[name] ?? []), value]
  }
  const base = {
    requestContext: { elb: { targetGroupArn: `arn:aws:elasticloadbalancing:${REGION}:${ACCOUNT}:targetgroup/test/1` } },
    httpMethod: request.method ?? 'GET',
    path,
    ...eventBody(request.body),
    body: eventBody(request.body).body ?? '',
  }
  return request.multiValueHeaders === true
    ? {
        ...base,
        multiValueHeaders: Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, [value]])),
        multiValueQueryStringParameters: query,
      }
    : {
        ...base,
        headers,
        queryStringParameters: Object.fromEntries(
          Object.entries(query).map(([name, values]) => [name, values.at(-1) as string]),
        ),
      }
}

/** A message for {@link sqsEvent} and {@link snsEvent}: the body as text, or a value to send as JSON. */
export interface TestMessage {
  readonly body: unknown
  readonly messageId?: string
  readonly attributes?: Record<string, string>
}

const text = (body: unknown): string => (typeof body === 'string' ? body : JSON.stringify(body))

/** An SQS event with one record for each message. */
export function sqsEvent(queue: string, messages: readonly TestMessage[]): SQSEvent {
  return {
    Records: messages.map(
      (message): SQSRecord => ({
        messageId: message.messageId ?? crypto.randomUUID(),
        receiptHandle: 'handle',
        body: text(message.body),
        attributes: {
          ApproximateReceiveCount: '1',
          SentTimestamp: String(Date.now()),
          SenderId: 'AIDATEST',
          ApproximateFirstReceiveTimestamp: String(Date.now()),
        },
        messageAttributes: Object.fromEntries(
          Object.entries(message.attributes ?? {}).map(([name, value]) => [
            name,
            { stringValue: value, dataType: 'String', stringListValues: [], binaryListValues: [] },
          ]),
        ),
        md5OfBody: 'md5',
        eventSource: 'aws:sqs',
        eventSourceARN: `arn:aws:sqs:${REGION}:${ACCOUNT}:${queue}`,
        awsRegion: REGION,
      }),
    ),
  }
}

/** An SNS event with one record for each message. */
export function snsEvent(topic: string, messages: readonly TestMessage[]): SNSEvent {
  const topicArn = `arn:aws:sns:${REGION}:${ACCOUNT}:${topic}`
  return {
    Records: messages.map((message) => ({
      EventVersion: '1.0',
      EventSubscriptionArn: `${topicArn}:subscription`,
      EventSource: 'aws:sns',
      Sns: {
        SignatureVersion: '1',
        Timestamp: new Date().toISOString(),
        Signature: 'signature',
        SigningCertUrl: 'https://sns.example.com/cert.pem',
        MessageId: message.messageId ?? crypto.randomUUID(),
        Message: text(message.body),
        MessageAttributes: Object.fromEntries(
          Object.entries(message.attributes ?? {}).map(([name, value]) => [name, { Type: 'String', Value: value }]),
        ),
        Type: 'Notification',
        UnsubscribeUrl: 'https://sns.example.com/unsubscribe',
        TopicArn: topicArn,
        Subject: '',
      } satisfies SNSMessage,
    })),
  }
}

/** An EventBridge event. */
export function eventBridgeEvent<Detail>(
  source: string,
  detailType: string,
  detail: Detail,
): EventBridgeEvent<string, Detail> {
  return {
    version: '0',
    id: crypto.randomUUID(),
    'detail-type': detailType,
    source,
    account: ACCOUNT,
    time: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    region: REGION,
    resources: [],
    detail,
  }
}

/** The event of an EventBridge scheduled rule. */
export function scheduledRuleEvent(rule: string, time = new Date()): EventBridgeEvent<'Scheduled Event', object> {
  return {
    ...eventBridgeEvent('aws.events', 'Scheduled Event' as const, {}),
    'detail-type': 'Scheduled Event',
    time: time.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    resources: [`arn:aws:events:${REGION}:${ACCOUNT}:rule/${rule}`],
  }
}
