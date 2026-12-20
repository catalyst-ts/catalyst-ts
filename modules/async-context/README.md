# @catalyst-ts/async-context

Values for one chain of async work, with the shape of the TC39 `AsyncContext.Variable`, and the scope of each event
(request, message or scheduled run). It uses `AsyncContext` when the runtime has it, and `AsyncLocalStorage`
otherwise (Node.js, Bun, and Cloudflare Workers with `nodejs_compat`). It has no dependencies. See
[docs/RUNTIMES.md](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/RUNTIMES.md) for the cost on each
runtime.

The runtime entry points of catalyst (`createHttpHandler`, `processBatch` and the scheduled handlers) run each event in an
event scope. Logs, audit records, the trace context and event-scoped components read it, so a handler does not pass
these facts down by hand.

## Install

```sh
npm install @catalyst-ts/async-context
```

## Example

```ts
import { activeEventScope, onEventScopeEnd, runInEventScope } from '@catalyst-ts/async-context'

async function service(): Promise<void> {
  // Deep in the handler: no arguments needed
  console.log('event', activeEventScope()?.eventId)
}

await runInEventScope({ eventId: 'r-1', trigger: 'http', correlationId: 'c-1' }, async () => {
  onEventScopeEnd(() => console.log('event ended'))
  await service()
})
```

## Rules

- Use it for observability and scoping (ids, the trace context, an open audit record), not for inputs that decide
  business behavior. The principal, the tenant and the configuration stay explicit.
- A value is set with `run()` by an entry point or an `around` filter. Other code only reads it.
- Without an async context in the runtime (`asyncContextSupported` is false), `run()` only calls the function and
  `get()` gives undefined.

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[design note](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/design/async-context.md). MIT License.
