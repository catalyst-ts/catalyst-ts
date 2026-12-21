# @catalyst-ts/trace-context

The W3C Trace Context of a span, `traceparent` and `tracestate` parse and format, and a global provider of the
active trace context. It needs no tracing library: an OpenTelemetry adapter sets the provider, and the other catalyst
modules read it for logs, messages, audit records and error responses. Without a provider, the trace context of the
caller of each event (from `traceparent`, or the propagation fields of a message) is active, so the trace id goes on
to logs and outgoing messages.

## Purpose

- **Owns:** the W3C Trace Context of a span, its header formats (`traceparent`, `tracestate`), and the provider of the
  active trace context.
- **Follows:** the W3C Trace Context standard, and OpenTelemetry, which gives the active span through the provider.
- **Not here:** spans, sampling and exporters (the OpenTelemetry SDK, through `otel`), and how a value is kept across
  async work (`async-context`).

## Install

```sh
npm install @catalyst-ts/trace-context
```

## Example

```ts
import { formatTraceparent, parseTraceContext, TraceContextAPI } from '@catalyst-ts/trace-context'

const parent = parseTraceContext({ traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' })
console.log(parent?.traceId)

// With OpenTelemetry, give the context of the active span instead
TraceContextAPI.setGlobalProvider({ active: () => parent })
const active = TraceContextAPI.active()
console.log(active && formatTraceparent(active))
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
