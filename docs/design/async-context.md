# Design note: async context

Status: implemented (option C), not released yet. The section "Changes from the proposal" lists what is different
from the first version of this note.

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

| Runtime            | Support                                                                                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node (and Lambda)  | Stable. Node 24 and later use `AsyncContextFrame`, which is cheap. Node 22 uses promise hooks, which cost about 0.08 µs on each `await` (see `docs/RUNTIMES.md`). |
| Cloudflare Workers | With `nodejs_compat` (on by default since compatibility date 2026-08-04) or `nodejs_als`. No `enterWith()` and no `disable()`.                                    |
| Bun                | Through `node:async_hooks`. Tested in CI.                                                                                                                         |
| Deno               | Not a target.                                                                                                                                                     |
| Browsers           | No.                                                                                                                                                               |

The standard form is the TC39 proposal `AsyncContext` (`AsyncContext.Variable` with `run()` and `get()`). It is at
stage 2. The model is the same as `AsyncLocalStorage`.

Pitfalls:

- A library that keeps callbacks and calls them later from another chain (its own pool or queue, old callback
  drivers) loses the context. `AsyncLocalStorage.bind(fn)` fixes it.
- `EventEmitter` listeners run in the context of `emit()`.
- Work that is not awaited (a timer, `waitUntil()`) keeps the context after the event ends.
- Two copies of one package have two storage objects. The writer and the reader must share one.

## Design

### 0. One pattern for shared state

The framework has two kinds of shared state, and both use one pattern:

- **Process state** (a global provider, the named registries): kept on `globalThis` under
  `Symbol.for('@catalyst-ts/<package>.<name>')`. `TraceContextAPI`, `LoggingAPI`, `RegistryAPI` and the error routes
  of the filters do this. With two copies of a package in one application (two versions, or an ESM and a CommonJS
  copy), both copies use the same state.
- **Event state** (this note): a context variable from `sharedContextVariable(name)`, also kept on `globalThis`, so
  two copies share it too.

A package never keeps shared state in a plain module variable.

### 1. The package `@catalyst-ts/async-context`

It has no dependencies, and it has the shape of `AsyncContext.Variable`:

```ts
export interface ContextVariable<T> {
  run<R>(value: T, fn: () => R): R
  get(): T | undefined
}

/** A variable for one module or object, for example the resolution chain of one registry. */
export function createContextVariable<T>(): ContextVariable<T>

/** One variable for each name in the process. Two copies of a package get the same variable. */
export function sharedContextVariable<T>(name: string): ContextVariable<T>

/** False when the runtime has no async context. Then get() always gives undefined. */
export const asyncContextSupported: boolean
```

Rules:

- It uses `globalThis.AsyncContext.Variable` when the runtime has it, and `AsyncLocalStorage` otherwise. When neither
  is there, `run()` only calls `fn`, and `get()` gives undefined. It never uses a fallback that works only for
  synchronous code, because that gives wrong values to concurrent events.
- It gets `AsyncLocalStorage` with `process.getBuiltinModule('node:async_hooks')`, not with an import. So the import
  of the package never fails on a runtime without `node:async_hooks`. Node has it from 22.3, and workerd has it with
  `nodejs_compat` (the e2e Workers project tests this).
- Only `run()`. No `enterWith()`: Workers does not have it, and it leaks values.

The registry used `AsyncLocalStorage` directly for its resolution chain. It now uses `createContextVariable()`, so
no package imports `node:async_hooks`.

### 2. The event scope

The package also keeps the scope of each event:

```ts
interface EventScope {
  readonly eventId: string // the request id, the message id or the id of the scheduled run
  readonly trigger: 'http' | 'message' | 'schedule' | (string & {})
  readonly correlationId?: string
}

function runInEventScope<R>(scope: EventScope, fn: () => Promise<R>): Promise<R>
function activeEventScope(): EventScope | undefined
function onEventScopeEnd(callback: () => void | Promise<void>): boolean
```

`onEventScopeEnd()` adds a callback that runs when the event ends, the last one first, also when the event fails. The
registry uses it to destroy the Event-scoped instances. A callback that throws does not fail the event; it writes its
own errors to the log.

### 3. Who sets values, and who reads them

A value is set with `run()` by a runtime entry point or by an `around` filter. Other code only reads.

| Variable               | Set by                                                                      | Read by                                                  |
| ---------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------- |
| Event scope            | `createHttpHandler`, `processBatch`, `runScheduledHandler`                  | Logger (attributes), registry, audit (correlation id)    |
| Incoming trace context | `createHttpHandler` (from `traceparent`), `processBatch` (from the message) | `TraceContextAPI.active()` when the provider has no span |
| Audit record           | The audit filter                                                            | `addAuditDetail()` anywhere in the handler               |
| Log attributes         | `runWithLogAttributes(attributes, fn)`                                      | The library logger and the OpenTelemetry logger          |

The entry points are runtime-neutral, so each runtime gets the scope with no code of its own:

- `createHttpHandler` (`http-controller`): every HTTP runtime calls it. The scope is the request id and the correlation id
  of the request (`x-request-id`, `x-correlation-id`).
- `processBatch` (`messages-controller`): every queue and topic adapter calls it. Each message has its own scope: its message
  id, and its `correlationId` attribute when it has one. The dead letter handler runs in the same scope.
- `runScheduledHandler` (`runtime`): the scheduled handlers of Lambda (the id is the request id of the invocation),
  Workers and the Node scheduler (a random id) call it.

### 4. The changes in each module

**audit**

- The filter runs `next()` with the record active.
- `addAuditDetail(detail)` adds a detail to the active record. It returns false and writes a warning to the log when
  there is no active record, or when the record has ended (work that continues after the event).
- `activeAuditRecord()` gives the record itself.
- `BufferedAuditor.start()` takes the correlation id of the event scope when the start has none, as it takes the
  trace context.
- The result and `AuditableError` stay as ways to give details.

**logger-api**

- The library logger adds the attributes of the event to each record: `catalyst.event.id`, `catalyst.event.trigger`
  and `catalyst.event.correlation_id`, and the attributes of `runWithLogAttributes()`. The attributes that the caller
  gives win. `addActiveContext()` does this and adds the trace context; `addActiveAttributes()` adds only the
  attributes. The OpenTelemetry logger calls `addActiveAttributes()` too, so the records of a logger that the
  application uses directly have them.
- `runWithLogAttributes({ orderId }, fn)` adds attributes for a part of the work. Nested calls merge.

**trace-context**

- `TraceContextAPI.run(traceContext, fn)` runs `fn` with the trace context of the caller. `active()` gives the context
  of the provider first, and this context when the provider has none (no OpenTelemetry, or no active span).
- So without OpenTelemetry, logs, audit records and outgoing messages keep the trace id of the caller, also across a
  queue: the sender adds it to the message, and `processBatch` makes it active in the receiver.

**registry**

- `locate()` without an event uses the event scope. The Event-scoped instances of that event are destroyed when the
  event ends. An explicit event still wins, and its caller still destroys its instances.
- When the event type of the registry has more fields than the event scope, the caller gives the event.
- While an Application-scoped component is created, `locate()` does not use the event scope. Otherwise a singleton
  that is created in the first request would keep the Event-scoped instance of that request, after its destruction.
  So that `locate()` still fails, as before.
- Without an async context in the runtime, the resolution chain is not kept, so a circular dependency is not found by
  name: the creation timeout stops it.

### 5. What does not go in the async context

The async context is for observability and for scoping. It is not for inputs that decide business behavior, because
hidden inputs make code hard to test and to read.

- **The principal stays on the request.** An authorization decision must use a principal that the code can see. If a
  wrong context gave the wrong principal, the result is a security failure, not a missing log field.
- **The tenant, the configuration and the dependencies** stay explicit (arguments, the registry, `fromEnv`).

## Changes from the proposal

1. **The entry points set the scope, not each runtime adapter.** `createHttpHandler`, `processBatch` and
   `runScheduledHandler` are shared by all runtimes, so the scope is in three places, not in nine.
2. **A sender does not fill `correlationId` from the event scope.** In `messages-api`, `correlationId` is the EIP
   Correlation Identifier: a reply has the `correlationId` of its request, and a request without one gets its own
   `messageId`. If a sender filled it from the HTTP correlation id, the reply of a request-reply would have the wrong
   id, and the requester would not find it. The trace context, which flows by itself, links the work across
   services. An application that also wants its business correlation id on a message sets the attribute (the Phase 1
   test app does).
3. **No strict mode in `addAuditDetail()`.** It returns false and writes a warning, so the caller decides.
4. **The open question is closed:** `process.getBuiltinModule()`, tested in Node and in workerd.
5. **Event-scoped components need a cleanup.** The proposal did not say who destroys the instances of an implicit
   event. `onEventScopeEnd()` was added for this.

## Candidates for later

- **Deadline and cancellation.** An `AbortSignal` and the time left (Lambda `getRemainingTimeInMillis()`, the Workers
  CPU limit) in the event scope, so a repository or an HTTP client can stop in time.
- **Work after the response.** On Workers, a library could call `ctx.waitUntil()` (for example for an audit flush)
  without the execution context as an argument. Lambda has no equal, so this needs a neutral interface first.
- **The business correlation id on messages**, apart from the EIP `correlationId`, for example as a W3C `baggage`
  entry, if the trace id is not enough.

## Options (as decided)

- **A. No async context.** Keep the facts explicit.
- **B. Async context only in audit.**
- **C. One shared package, used by all modules.** Chosen.
