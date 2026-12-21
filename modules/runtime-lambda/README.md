# @catalyst-ts/runtime-lambda

Lambda handlers for catalyst applications:

- HTTP from API Gateway REST APIs (payload 1.0), HTTP APIs and Function URLs (payload 2.0), and Application Load
  Balancers, with `createLambdaHttpHandler`. The handler finds the source from each event. `createLambdaStreamingHttpHandler`
  streams the response of a Function URL.
- SQS with partial batch failures (`createLambdaSqsHandler`, in order for a FIFO queue), SNS (`createLambdaSnsHandler`) and
  EventBridge (`createLambdaEventBridgeHandler`), through a message receiver of `@catalyst-ts/messages-api`.
- Scheduled tasks from EventBridge rules and EventBridge Scheduler (`createLambdaScheduleHandler`).
- `createLambdaHandler` serves a function with several triggers.
- The event mappers that the handlers use, for example `fromSqsEvent` and `toApiGatewayV2Result`, and event builders
  for tests in `@catalyst-ts/runtime-lambda/testing`.

The same HTTP handler and receivers run on Node.js (`@catalyst-ts/runtime-node`) and on Cloudflare Workers.

## Purpose

- **Owns:** the AWS Lambda adapter: handlers and event mappers for HTTP, SQS, SNS, EventBridge and scheduled events, and
  the deadline of an event.
- **Follows:** the AWS Lambda event formats and the Lambda runtime.
- **Not here:** application code: the same HTTP handler and receivers run on the other runtime adapters.

## Install

```sh
npm install @catalyst-ts/runtime-lambda
```

For the event types in TypeScript, also install `@types/aws-lambda` (8.10.92 or later). It is an optional peer
dependency: the package runs without it.

## Example

```ts
import { apiGatewayV2Event, sqsEvent } from '@catalyst-ts/runtime-lambda/testing'
import { createHttpDispatcher, createHttpHandler } from '@catalyst-ts/http-controller'
import { MessageResult } from '@catalyst-ts/messages-api'
import { createLambdaHandler, createLambdaHttpHandler, createLambdaSqsHandler } from '@catalyst-ts/runtime-lambda'
import type { Context } from 'aws-lambda'

const dispatcher = createHttpDispatcher().route('GET', '/orders/{id}', async (request) => ({
  statusCode: 200,
  headers: {},
  body: { id: request.pathParameters.id },
}))

// One function for HTTP and for an SQS queue
export const handler = createLambdaHandler({
  http: createLambdaHttpHandler(
    createHttpHandler({
      chain: { execute: (request) => dispatcher.dispatch(request) },
      matchRoute: dispatcher.matchRoute,
    }),
  ),
  sqs: createLambdaSqsHandler<{ orderId: string }>(async (message) => {
    console.log('placing', message.body.orderId)
    return MessageResult.success()
  }),
})

// What Lambda does: here with test events
const context = {} as Context
console.log(await handler(apiGatewayV2Event({ path: '/orders/o-1' }), context))
console.log(await handler(sqsEvent('order-commands', [{ body: { orderId: 'o-1' } }]), context))
```

## The principal

`parseLambdaPrincipal(event)` gives the principal that API Gateway or a Function URL verified: the claims of a JWT or
Cognito authorizer, a Lambda authorizer, an IAM caller (SigV4), or a client certificate (mutual TLS). It does no check
of its own. The login is the `sub` of the token, the IAM ARN or the certificate subject DN; select other ids with the
`login`, `subjectId` and `authenticationId` options. Give it to `createHttpHandler` as `parsePrincipal`, which gets the
Lambda event in its context:

```ts
import { createHttpDispatcher, createHttpHandler } from '@catalyst-ts/http-controller'
import {
  createLambdaHttpHandler,
  type LambdaHttpEvent,
  type LambdaInvocation,
  parseLambdaPrincipal,
} from '@catalyst-ts/runtime-lambda'

const dispatcher = createHttpDispatcher().route('GET', '/me', async (request) => ({
  statusCode: 200,
  headers: {},
  body: { subject: request.principal?.subject.id, method: request.principal?.authentication.method },
}))

export const handler = createLambdaHttpHandler(
  createHttpHandler<LambdaInvocation<LambdaHttpEvent>>({
    chain: { execute: (request) => dispatcher.dispatch(request) },
    matchRoute: dispatcher.matchRoute,
    parsePrincipal: (_headers, { event }) => parseLambdaPrincipal(event),
  }),
)
```

`parsePrincipal` can be async, for example to map the login to your own id with `enrichPrincipal`. For the message
handlers (SQS, SNS, EventBridge), the `principal` option gives the principal of each message; the `resolvePrincipal`
option can then change it, async, before the receiver gets the message.

## The deadline of an event

Each handler gives the event an abort signal that aborts `deadlineMarginMs` (default 500 ms) before the Lambda
timeout: `activeSignal()` of `@catalyst-ts/async-context` returns it. Give it to calls that can take long, so the
handler has time to log, audit and answer. In a batch, the messages that have not started when it aborts are not
processed but retried.

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
