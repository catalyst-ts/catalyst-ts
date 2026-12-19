# @catalyst-ts/runtime-cloudflare

Run catalyst applications as Cloudflare Workers:

- HTTP with `workerFetchHandler`: each Web `Request` is mapped straight to a `RawHttpRequest`, and the response back to
  a Web `Response`. A stream body (server-sent events, downloads) is sent as it comes. The body size is limited
  (`maxBodySize`, 4.5 MB by default), and the request id is the `cf-ray` header.
- Cron Triggers with `workerScheduledHandler`: the event has the scheduled time and the cron expression.
- Queues with `workerQueueHandler`, through a message receiver of `@catalyst-ts/messages-api`: only the failed
  messages are delivered again, and a Fault with `retryAfter` is delivered again after that delay.
- The handlers give the application the bindings (`env`) and the execution context (`ctx.waitUntil()`).

The same HTTP handler and receivers run on Node.js (`@catalyst-ts/runtime-node`) and on AWS Lambda
(`@catalyst-ts/runtime-lambda`).

## Install

```sh
npm install @catalyst-ts/runtime-cloudflare
```

The Worker needs the `nodejs_compat` compatibility flag in its Wrangler configuration. The package has its own small
types for the Workers runtime, so it needs no Cloudflare package: the types of `wrangler types` and of
`@cloudflare/workers-types` both fit them.

## Dead letters

A message with an Error result, or a body that `parseBody` rejects, cannot succeed on another delivery. The
`deadLetters` option says what to do with it:

| `deadLetters`         | What happens                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| `'retry'` (default)   | Delivered again. After `max_retries`, Cloudflare moves it to the dead letter queue of the consumer.          |
| `'ack'`               | Removed. The log has the only record.                                                                        |
| `(env) => env.MY_DLQ` | Sent to that queue binding at once, then removed: no retries are wasted. When the send fails, it is retried. |

## Example

```ts
import { HttpDispatcher, httpHandler } from '@catalyst-ts/http-controller'
import { MessageResult } from '@catalyst-ts/messages-api'
import {
  type WorkerQueueProducer,
  workerFetchHandler,
  workerQueueHandler,
  workerScheduledHandler,
} from '@catalyst-ts/runtime-cloudflare'

interface Env {
  readonly ORDERS_DLQ: WorkerQueueProducer
}

const dispatcher = new HttpDispatcher().route('GET', '/orders/{id}', async (request) => ({
  statusCode: 200,
  headers: {},
  body: { id: request.pathParameters.id },
}))

const worker = {
  fetch: workerFetchHandler<Env>(
    httpHandler({ chain: { execute: (request) => dispatcher.dispatch(request) }, matchRoute: dispatcher.matchRoute }),
  ),
  scheduled: workerScheduledHandler<Env>(async (event) => {
    console.log('cleanup at', event.scheduledTime.toISOString(), event.cron)
  }),
  queue: workerQueueHandler<Env, { orderId: string }>(
    async (message) => {
      console.log('placing', message.body.orderId)
      return MessageResult.success()
    },
    { deadLetters: (env) => env.ORDERS_DLQ },
  ),
}
export default worker

// What the Workers runtime does: here with a test request and bindings
const env: Env = { ORDERS_DLQ: { send: async () => undefined } }
const ctx = { waitUntil: () => undefined }
const response = await worker.fetch(new Request('https://api.example.com/orders/o-1'), env, ctx)
console.log(response.status, await response.json())
await worker.scheduled({ scheduledTime: Date.now(), cron: '0 3 * * *' }, env, ctx)
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
