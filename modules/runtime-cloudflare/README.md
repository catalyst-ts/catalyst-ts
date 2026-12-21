# @catalyst-ts/runtime-cloudflare

Run catalyst applications as Cloudflare Workers:

- HTTP with `createWorkerFetchHandler`: each Web `Request` is mapped straight to a `RawHttpRequest`, and the response back to
  a Web `Response`. A stream body (server-sent events, downloads) is sent as it comes. The body size is limited
  (`maxBodySize`, 4.5 MB by default), and the request id is the `cf-ray` header.
- Cron Triggers with `createWorkerScheduledHandler`: the event has the scheduled time and the cron expression.
- Queues with `createWorkerQueueHandler`, through a message receiver of `@catalyst-ts/messages-api`: only the failed
  messages are delivered again, and a Fault with `retryAfter` is delivered again after that delay.
- `createWorkerQueueSender`, a `MessageSender` for a queue binding. Its envelope keeps the attributes and the trace context
  of each message, which a Queues message cannot carry.
- `fromEnv`: make a handler or a receiver from the bindings (`env`), so the application needs no Workers imports.

The same HTTP handler and receivers run on Node.js (`@catalyst-ts/runtime-node`) and on AWS Lambda
(`@catalyst-ts/runtime-lambda`).

## Purpose

- **Owns:** the Cloudflare Workers adapter: the fetch, scheduled and queue handlers, a queue sender, and handlers from
  the bindings.
- **Follows:** the Cloudflare Workers runtime APIs.
- **Not here:** application code: the same HTTP handler and receivers run on the other runtime adapters.

## Install

```sh
npm install @catalyst-ts/runtime-cloudflare
```

The Worker needs the `nodejs_compat` compatibility flag in its Wrangler configuration. The package has its own small
types for the Workers runtime, so it needs no Cloudflare package: the types of `wrangler types` and of
`@cloudflare/workers-types` both fit them.

## Bindings

Give the application its ports (repositories, senders, settings) as arguments, and make them from the bindings in the
entry file of the Worker with `fromEnv`, as in the [example](#example). The factory runs once for each `env` object.
The same application runs on Node.js and on Lambda, with ports made from their own configuration. The HTTP and
scheduled handlers also get `env` and `ctx` in their context.

## Sending messages

A Queues message has a body only, with no attributes or headers. So `createWorkerQueueSender` sends each message in an
envelope:

```json
{ "$catalyst": 1, "messageId": "…", "sentAt": "…", "attributes": {}, "propagation": { "traceparent": "…" }, "body": {} }
```

`createWorkerQueueHandler` unwraps it: the receiver gets the id, the time, the attributes (for example `correlationId` and
`returnAddress` of a reply) and the `propagation` carrier of the sender, so the trace continues. A body without the
`$catalyst` field, from another producer, is used as it is. For a consumer that does not use catalyst, send with
`envelope: false`; to read each body as it is, give `envelope: false` to the handler.

The principal is not in the envelope, because any Worker with a binding to the queue can write one: the receiver gets
the queue as the principal. Queues have no message groups and no deduplication, so the sender throws for `groupId` and
`deduplicationId`. It sends a batch with `sendBatch`, at most 100 messages in each call.

## Dead letters

A message with an Error result, or a body that `parseBody` rejects, cannot succeed on another delivery. The
`deadLetters` option says what to do with it:

| `deadLetters`         | What happens                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| `'retry'` (default)   | Delivered again. After `max_retries`, Cloudflare moves it to the dead letter queue of the consumer.          |
| `'ack'`               | Removed. The log has the only record.                                                                        |
| `(env) => env.MY_DLQ` | Sent to that queue binding at once, then removed: no retries are wasted. When the send fails, it is retried. |

## The principal

`parseWorkerPrincipal(request)` gives the principal of a client certificate that Cloudflare verified (mutual TLS,
from `request.cf.tlsClientAuth`). Give it to `createHttpHandler` as `parsePrincipal`, which gets the request in its
context: `parsePrincipal: (_headers, { request }) => parseWorkerPrincipal(request)`. The login is the subject DN of the
certificate; select other ids with the second argument, for example `{ subjectId: 'fingerprintSHA256' }`.

`parseAccessPrincipal(claims)` builds the principal of a Cloudflare Access token, a user or a service token. Verify
the `Cf-Access-Jwt-Assertion` header first, with the keys of your Access team domain: a request can reach a Worker
without Access, for example on `workers.dev`.

`parsePrincipal` can be async, for example to map the login to your own id with `enrichPrincipal`. For the `queue`
handler, the `resolvePrincipal` option can change the principal of each message, async, before the receiver gets it.

## Example

```ts
import { createHttpDispatcher, createHttpHandler } from '@catalyst-ts/http-controller'
import { type BasicMessage, type MessageSender, MessageResult } from '@catalyst-ts/messages-api'
import {
  fromEnv,
  type WorkerQueueProducer,
  createWorkerQueueSender,
  createWorkerFetchHandler,
  createWorkerQueueHandler,
} from '@catalyst-ts/runtime-cloudflare'

type OrderMessage = BasicMessage<{ orderId: string }>

// The application: no Workers imports, only its ports
function createApp(orders: MessageSender<OrderMessage>) {
  const dispatcher = createHttpDispatcher().route('POST', '/orders/{id}', async (request) => {
    await orders.sendMessage({ body: { orderId: request.pathParameters.id }, attributes: { source: 'api' } })
    return { statusCode: 202, headers: {} }
  })
  return {
    http: createHttpHandler({
      chain: { execute: (request) => dispatcher.dispatch(request) },
      matchRoute: dispatcher.matchRoute,
    }),
    receiver: async (message: OrderMessage) => {
      console.log('placing', message.body.orderId, 'from', message.attributes?.source)
      return MessageResult.success()
    },
  }
}

// The entry file of the Worker: the only place that knows the bindings
interface Env {
  readonly ORDERS: WorkerQueueProducer
  readonly ORDERS_DLQ: WorkerQueueProducer
}
const appOf = (env: Env) => createApp(createWorkerQueueSender<OrderMessage>(env.ORDERS, { queue: 'orders' }))

const worker = {
  fetch: createWorkerFetchHandler(fromEnv((env: Env) => appOf(env).http)),
  queue: createWorkerQueueHandler<Env, OrderMessage['body']>(
    fromEnv((env: Env) => appOf(env).receiver),
    { deadLetters: (env) => env.ORDERS_DLQ },
  ),
}
export default worker

// What the Workers runtime does: here with a queue in memory
const bodies: unknown[] = []
const env: Env = {
  ORDERS: { send: async (body) => void bodies.push(body) },
  ORDERS_DLQ: { send: async () => undefined },
}
const ctx = { waitUntil: () => undefined }
const response = await worker.fetch(new Request('https://api.example.com/orders/o-1', { method: 'POST' }), env, ctx)
console.log(response.status)
await worker.queue(
  {
    queue: 'orders',
    messages: bodies.map((body, i) => ({
      id: `q-${i}`,
      timestamp: new Date(),
      body,
      attempts: 1,
      ack: () => console.log('acknowledged'),
      retry: () => console.log('retried'),
    })),
  },
  env,
  ctx,
)
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
