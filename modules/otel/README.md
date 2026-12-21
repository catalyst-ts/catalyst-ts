# @catalyst-ts/otel

An optional bridge from catalyst to the official OpenTelemetry API. The core packages have no OpenTelemetry
dependency: this package connects them.

- `registerOtel()`: the active span becomes the active trace context of the core (log records, outgoing messages,
  audit records and error responses), outgoing messages carry the fields of the global propagator (with `baggage`),
  and the log records of the catalyst loggers go to the OpenTelemetry Logs API.
- `createOtelHttpFilter()`: an `around` filter. With a server span from auto-instrumentation, it names that span with the
  route (`GET /orders/{id}`) and adds `http.route`. Without one (Cloudflare Workers, or Lambda without
  instrumentation), it starts a server span with the parent from the request headers, and records the status, the
  error and `http.server.request.duration`.
- `createOtelReceiver()`: wraps a message receiver. Each message gets a consumer span (`process <channel>`) with the sender
  as the parent, so the trace goes on across the channel. A Fault or an Error marks the span as failed, and
  `messaging.process.duration` records the result.
- `observeHealth()`: the health of the service as the `catalyst.health.status` metric.

It works next to auto-instrumentation (`@opentelemetry/auto-instrumentations-node`), not in place of it. Your
application sets up the OpenTelemetry SDK; this package only uses the API.

## Purpose

- **Owns:** the bridge from the catalyst APIs to the official OpenTelemetry API: the trace context provider, the log
  bridge, the HTTP filter, the receiver wrapper and the health metric.
- **Follows:** the OpenTelemetry API and its semantic conventions.
- **Not here:** the setup of the OpenTelemetry SDK and its exporters (the application does it). The other packages do
  not depend on OpenTelemetry.

## Install

```sh
npm install @catalyst-ts/otel @opentelemetry/api
```

`@opentelemetry/api` (1.10 or later, which has the Logs API) is a peer dependency, so your application has one copy of
the API, the same as your SDK and instrumentations.

## Example

```ts
import { createFilterChain } from '@catalyst-ts/filters'
import type { HttpApiRequest, HttpApiResponse } from '@catalyst-ts/http-api'
import { createHttpDispatcher, createHttpHandler } from '@catalyst-ts/http-controller'
import { MessageResult } from '@catalyst-ts/messages-api'
import { createOtelHttpFilter, createOtelReceiver, registerOtel } from '@catalyst-ts/otel'
import { trace } from '@opentelemetry/api'
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'

// Your OpenTelemetry SDK setup: here a tracer provider that keeps the spans in memory
const spans = new InMemorySpanExporter()
trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: spans })] }))
registerOtel()

const dispatcher = createHttpDispatcher().route('GET', '/orders/{id}', async (request) => ({
  statusCode: 200,
  headers: {},
  body: { id: request.pathParameters.id },
}))
const chain = createFilterChain<HttpApiRequest, HttpApiResponse, unknown>()
  .use<HttpApiRequest, HttpApiResponse>(createOtelHttpFilter())
  .to(async (request) => await dispatcher.dispatch(request))
const handler = createHttpHandler({ chain, matchRoute: dispatcher.matchRoute })

const receiver = createOtelReceiver(async () => MessageResult.success(), { system: 'aws_sqs' })

await handler({ method: 'GET', url: 'https://api.example.com/orders/o-1', headers: {} }, undefined)
await receiver.onMessage({
  messageId: 'm-1',
  channel: 'order-commands',
  principal: undefined,
  sentAt: new Date().toISOString(),
  body: {},
})
console.log(spans.getFinishedSpans().map((span) => span.name)) // [ 'GET /orders/{id}', 'process order-commands' ]
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
