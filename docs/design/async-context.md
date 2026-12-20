# Design note: async context

Status: proposal. Not implemented.

## Problem

Some facts belong to one event (one HTTP request, one message, one scheduled run), not to the process: the request id,
the correlation id, the open audit record, the active span. Code deep in a handler, and library code, needs these
facts. Today we give them to that code in three different ways:

| Fact                 | How code gets it today                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------- |
| Active span          | `TraceContextAPI.active()`, which asks a provider. Only the OpenTelemetry provider knows. |
| Open audit record    | Only the audit filter has it. A handler adds facts only with its result or its error.     |
| Request and corr. id | On the request object. Code that has no request object (a service, a sender) has nothing. |
| Registry event scope | The caller passes `event` to each `locate()` call.                                        |

The problems:

1. **The audit record is not active.** The audit filter is an `around` filter, but it does not make the record
   available to the code inside `next()`. A handler cannot add "changed o-1 and o-2" and then return a normal
   response. The detail timestamps (`TimedAuditDetail`) show that the record was made for details during the
   operation, but the filter can add only one detail, at the end.
2. **Without OpenTelemetry there is no trace context in the handler.** The runtime adapters read `traceparent` from
   the request or the message, but nothing makes it active. Log records, audit records and outgoing messages do not
   get the trace id unless the code passes it by hand (as the Phase 1 test app does).
3. **Correlation ids do not flow.** A sender does not know the correlation id of the event that it runs in. The code
   must copy it into the message attributes.
4. **Log records have only the trace ids.** A library log record (for example "failed to write audit records") has
   no request id or correlation id.

The OpenTelemetry filter showed the fix: an `around` filter that runs `next()` inside an async context
(`context.with(span, () => next(request))`). This note proposes one mechanism for all such facts.

## How async context works

`AsyncLocalStorage` (from `node:async_hooks`) keeps one value for each chain of async work. `run(value, fn)` sets the
value. All code that `fn` starts, directly or later through `await`, timers or promise callbacks, reads it with
`getStore()`. Concurrent events on the same thread do not see each other's values.

Each async continuation keeps the context that was active when it was created, and the runtime restores it when the
continuation runs. So the value follows the cause of the work, not the order of the event loop.

| Runtime            | Support                                                                                                                             |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Node (and Lambda)  | Stable. Node 24 and later use `AsyncContextFrame`, which is cheap. Node 22 uses promise hooks, which cost a little on each promise. |
| Cloudflare Workers | With `nodejs_compat` (on by default since compatibility date 2026-08-04) or `nodejs_als`. No `enterWith()` and no `disable()`.      |
| Deno, Bun          | Through `node:async_hooks`.                                                                                                         |
| Browsers           | No.                                                                                                                                 |

The standard form is the TC39 proposal `AsyncContext` (`AsyncContext.Variable` with `run()` and `get()`). It is at
stage 2. The model is the same as `AsyncLocalStorage`.

Pitfalls:

- A library that keeps callbacks and calls them later from another chain (its own pool or queue, old callback
  drivers) loses the context. `AsyncLocalStorage.bind(fn)` fixes it.
- `EventEmitter` listeners run in the context of `emit()`.
- Work that is not awaited (a timer, `waitUntil()`) keeps the context after the event ends.
- Two copies of one package have two storage objects. The writer and the reader must share one.

## Proposal

### 0. One pattern for shared state

The framework has two kinds of shared state, and both use one pattern:

- **Process state** (a global provider, the named registries): kept on `globalThis` under
  `Symbol.for('@catalyst-ts/<package>.<name>')`. `TraceContextAPI`, `LoggingAPI`, `RegistryAPI` and the error routes
  of the filters do this. With two copies of a package in one application (two versions, or an ESM and a CommonJS
  copy), both copies use the same state.
- **Event state** (this note): a context variable, also found by `Symbol.for`, so two copies share it too.

A package never keeps shared state in a plain module variable.

### 1. A small package: `@catalyst-ts/async-context`

It has no dependencies, and it has the shape of `AsyncContext.Variable`:

```ts
export interface ContextVariable<T> {
  /** Runs fn with the value. */
  run<R>(value: T, fn: () => R): R
  /** The value of the current context, or undefined. */
  get(): T | undefined
}

/** One variable for each name in the process. Two copies of a package get the same variable. */
export function contextVariable<T>(name: string): ContextVariable<T>

/** False when the runtime has no async context. Then get() always gives undefined. */
export const asyncContextSupported: boolean
```

Rules:

- The implementation uses `globalThis.AsyncContext.Variable` when the runtime has it, and `AsyncLocalStorage`
  otherwise. When neither is there, `run()` only calls `fn`, and `get()` gives undefined. It never uses a fallback
  that works only for synchronous code, because that gives wrong values to concurrent events.
- The variables are kept on `globalThis` under `Symbol.for(name)`, so two copies of a package share them.
- Only `run()`. No `enterWith()`: Workers does not have it, and it leaks values.
- Open question: import `node:async_hooks` statically (simple; the registry does this today), or get it with
  `process.getBuiltinModule('node:async_hooks')` (no load error on a runtime without it). The prototype must check
  `getBuiltinModule` on Workers, Deno and Bun.

The registry uses `AsyncLocalStorage` directly today for its resolution chain. It moves to this package, so only one
package touches `node:async_hooks`.

### 2. Who sets values, and who reads them

The rule: a value is set by an `around` filter (or by a runtime adapter) with `run(value, () => next(event))`. Other
code only reads.

| Variable               | Set by                                            | Read by                                                        |
| ---------------------- | ------------------------------------------------- | -------------------------------------------------------------- |
| Event scope            | The runtime adapters, for each event              | Logger (attributes), senders (correlation id), registry, audit |
| Incoming trace context | The runtime adapters, from the request or message | `TraceContextAPI` fallback provider                            |
| Audit record           | The audit filter                                  | `addAuditDetail()` anywhere in the handler                     |
| Log attributes         | `withLogAttributes(attributes, fn)`               | The library logger                                             |

The **event scope** is a small, frozen object:

```ts
interface EventScope {
  readonly eventId: string // the request id or the message delivery id
  readonly correlationId?: string
  readonly trigger: string // http, queue, schedule, ...
}
```

### 3. The changes in each module

**audit** (the reason for this note)

- The filter runs `next()` with the record active.
- `addAuditDetail(detail)` adds a detail to the active record. Without an active record it does nothing, or throws
  when the auditor is strict. A call after the record ended writes a warning to the log and does not throw, because
  the work is not part of the event any more.
- The result and `AuditableError` stay as ways to give details.

**logger-api**

- The library logger adds the event scope and the log attributes to each record, as it adds the trace context
  today (`withActiveTraceContext` becomes `withActiveContext`).
- `withLogAttributes({ orderId }, fn)` adds attributes for a part of the work. Nested calls merge.
- Separate fix: `LoggingAPI` keeps its provider in a module variable. With two copies of `logger-api`, the library
  logs of one copy go to the no-op logger. Keep it on `globalThis` with `Symbol.for`, as `TraceContextAPI` does.

**trace-context**

- Without OpenTelemetry, the runtime adapters make the incoming trace context active. A default provider gives it.
  So logs, audit records and outgoing messages keep the trace id of the caller.
- With OpenTelemetry, its provider replaces the default, as today.

**messages-api**

- `withMessageTraceContext` already fills the trace fields of an outgoing message from the active context. A
  sender also fills `correlationId` from the event scope when the message has none.

**registry**

- `locate()` without `event` uses the event scope, so a handler does not pass the event to each call. An explicit
  `event` still wins.

**runtime-lambda, runtime-cloudflare, runtime-node**

- Each adapter runs the handler inside the event scope and the incoming trace context. This covers every trigger
  (HTTP, queue, schedule), with no filter to configure.

### 4. What does not go in the async context

The async context is for observability and for scoping. It is not for inputs that decide business behavior, because
hidden inputs make code hard to test and to read.

- **The principal stays on the request.** An authorization decision must use a principal that the code can see. If a
  wrong context gave the wrong principal, the result is a security failure, not a missing log field. The event scope
  can hold a reference for logs and audit records (`User:ann`), never the principal object or a token.
- **The tenant, the configuration and the dependencies** stay explicit (arguments, the registry, `fromEnv`).

## Candidates for later

- **Deadline and cancellation.** An `AbortSignal` and the time left (Lambda `getRemainingTimeInMillis()`, the Workers
  CPU limit) in the event scope, so a repository or an HTTP client can stop in time.
- **Work after the response.** On Workers, a library could call `ctx.waitUntil()` (for example for an audit flush)
  without the execution context as an argument. Lambda has no equal, so this needs a neutral interface first.

## Options

- **A. No async context.** Keep the facts explicit. Document that audit details come only at the end, and that the
  code must copy the trace context and the correlation id by hand.
- **B. Async context only in audit.** The smallest change, but logger, trace context and senders keep their
  problems, and later each package adds its own mechanism.
- **C. One shared package, used by all modules (recommended).** One mechanism, one place to change when `AsyncContext`
  is standard, and the facts flow to logs, audit records and messages with no code in the handler.

## Plan for C

1. `async-context` package, with tests on Node and on Workers (the e2e Workers project).
2. Move the registry resolution chain to it.
3. `logger-api`: provider on `globalThis`; event scope and `withLogAttributes`.
4. Runtime adapters: event scope and incoming trace context.
5. `audit`: active record and `addAuditDetail()`.
6. `messages-api`: correlation id from the event scope.
7. `registry`: event from the event scope.
8. The Phase 1 test app drops its hand-copied correlation id and trace context, and the tests check that they still
   arrive.
