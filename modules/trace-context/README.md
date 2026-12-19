# @catalyst-ts/trace-context

The W3C Trace Context of a span, `traceparent` and `tracestate` parse and format, and a global provider of the
active trace context. It has no dependencies: an OpenTelemetry adapter sets the provider, and the other catalyst
modules read it for logs, messages, audit records and error responses.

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
