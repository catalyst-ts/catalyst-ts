# @catalyst-ts/async-context

Values for one chain of async work, with the shape of the TC39 `AsyncContext.Variable`, and the scope of each event
(request, message or scheduled run). It uses `AsyncContext` when the runtime has it, and `AsyncLocalStorage`
otherwise (Node.js, Bun, and Cloudflare Workers with `nodejs_compat`). It has no dependencies. See
[docs/RUNTIMES.md](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/RUNTIMES.md) for the cost on each
runtime.

The runtime entry points of catalyst (`createHttpHandler`, `processBatch` and the scheduled handlers) run each event in an
event scope. Logs, audit records, the trace context and event-scoped components read it, so a handler does not pass
these facts down by hand.

## Purpose

- **Owns:** values for one chain of async work (`ContextVariable`), and the scope of each event: its id, trigger,
  correlation id and signal, and the callbacks at its end.
- **Follows:** the TC39 `AsyncContext` proposal and the support for it in the runtimes. The package gets smaller when
  the runtimes have `AsyncContext` natively.
- **Not here:** what the values mean: the trace context (`trace-context`), the log attributes (`logger-api`) and the
  audit record (`audit`).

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

## The signal of the event

`activeSignal()` gives the abort signal of the current event. It aborts when the event must stop:

| Runtime               | The signal aborts                                                                |
| --------------------- | -------------------------------------------------------------------------------- |
| Lambda (all handlers) | 500 ms before the Lambda timeout (the `deadlineMarginMs` option of the handlers) |
| Node.js (`serve`)     | when the client goes before the response is complete (not on Bun 1.3)            |
| Workers (`fetch`)     | when the client goes, with the compatibility flag `enable_request_signal`        |

Give it to calls that can take long, so they stop in time for the handler to log, audit and answer:

```ts
import { activeSignal } from '@catalyst-ts/async-context'

async function priceOf(item: string): Promise<unknown> {
  const response = await fetch(`https://prices.example.com/${item}`, { signal: activeSignal() })
  return await response.json()
}
```

Outside an event, or when the runtime gives no signal, it is undefined, which `fetch` accepts.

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
