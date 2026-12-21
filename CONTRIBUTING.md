# Contributing

The commands are in the [Development](README.md#development) part of the README: run `npm run check` before each
commit. This file gives the rules for the code and the API. The rules have three levels, from the strictest:

- **Essential**: a change that breaks the rule is not merged.
- **Strongly recommended**: follow the rule unless you have a reason, and write the reason in the change.
- **Recommended**: the usual way; another way is possible.

The reasons for the API rules are in [`docs/design/api-style.md`](docs/design/api-style.md). A decision with real
options gets a design note in [`docs/design`](docs/design) before the code changes.

## Essential

1. **Dependencies.** A package depends only on `@catalyst-ts/*` packages. A third-party package is an optional peer
   dependency, and the code works without it, or it is a type that the user brings. `npm run check:dependencies`
   checks it. A package depends only on packages in its own layer or in a lower one (Foundation, Models, Components,
   Adapters; see [`docs/DEPENDENCIES.md`](docs/DEPENDENCIES.md)), and `npm run check:graph` checks it.
2. **Depend on code, match shapes.** A package imports another catalyst package only to call its code. To match a
   shape (a filter, a health check, a registry, a schema, a kind of error), it declares the shape itself, and a type
   test (an assignment to the original type in a test file) checks that it fits; the other package is then only a dev
   dependency. An error from another package is recognized by a property (`exceptionType`, `getAuditDetail()`), never
   with `instanceof`. See [`docs/design/module-boundaries.md`](docs/design/module-boundaries.md).
3. **Components come from factories.** A thing that users configure and plug in (a filter, a dispatcher, a cache, a
   sender, a handler) comes from a `create…` function that returns an interface. The class that implements it is not
   exported. Classes are exported only for errors, values (data with methods) and base classes that users extend.
4. **Options last.** The options of a function are one object, the last parameter, and optional when all of its
   fields are optional.
5. **One prefix for each kind of function:**

   | Prefix                          | Kind                                                             | Examples                                              |
   | ------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------- |
   | `create…()`                     | Makes a new component or handler                                 | `createErrorFilter()`, `createLambdaHandler()`        |
   | `define…()`                     | Declares a typed value or metadata once, usually at module level | `defineKey()`, `defineConfig()`, `defineComponent()`  |
   | `active…()`                     | Reads the async context of the current event                     | `activeEventScope()`, `activeSignal()`                |
   | `run…(value, fn)`               | Runs `fn` in a scope that holds the value                        | `runInEventScope()`, `runWithLogAttributes()`         |
   | `add…(value)`                   | Returns a copy of the value with more facts                      | `addActiveAttributes()`, `addTraceContextToMessage()` |
   | `as…`, `from…`, `to…`, `parse…` | Converts a value                                                 | `asFilter()`, `fromSqsEvent()`, `parseTraceparent()`  |
   | a verb                          | Does an action                                                   | `serve()`, `processBatch()`, `validate()`             |
   | `value.with…(…)`                | A method of a value that returns a copy with one field changed   | `request.withRoute(match)`                            |

   No `use…` prefix: `use` is the method that adds a filter to a chain.

6. **Filters go around.** A filter is one function `(event, context, next) => result`, so its code stays on the
   stack while the rest of the chain runs. `next` takes only the event, and rejects with the original error: the chain
   does not wrap errors.
7. **The async context is for observability and scoping**: ids, the trace context, the audit record, the signal of
   the event. Inputs that decide business behavior (the principal, the tenant, the configuration) are arguments.
8. **Runtime-neutral code.** Only the runtime adapters (`runtime-node`, `runtime-lambda`, `runtime-cloudflare`) use
   the APIs of one runtime. The other packages use Web APIs (`fetch`, `AbortSignal`, `crypto.randomUUID()`,
   `TextEncoder`) and run on Node.js, Bun and Workers.
9. **Breaking changes are marked.** The commit type has a `!` (`refactor(cache)!: …`), and the changelog entry starts
   with `**Breaking:**` and tells users what to write in place of the old code.
10. **A changelog entry** under `Unreleased` for each change that users can see ([Keep a Changelog](https://keepachangelog.com/en/1.1.0/)).

## Strongly recommended

1. **Typed keys** (`defineKey<T>(name)`) for a component that more than one module adds or locates.
2. **Errors are classes with a `name`**, and they say how they map to the outside by a property: an `HttpError` (or a
   mapping in `createErrorFilter`) for HTTP, `exceptionType: 'Error'` for a message that must not be retried, and
   `getAuditDetail()` for the audit record.
3. **Error messages** use sentence case, no final period, and the value that failed in single quotes: `Invalid key:
   '1-not-valid'`.
4. **TSDoc on each export**, with an `@example` when the use is not plain. The TypeScript examples of the READMEs are
   type-checked and run (`npm run check:readmes`), so keep them complete.
5. **Tests do not depend on the speed of the machine.** Use fake timers (`vi.useFakeTimers()`) for a TTL or a delay.
   A real wait is only for a real runtime event (a socket, a signal of the platform).
6. **Test each runtime that the code runs on**: `npm test` (Node.js), `npm run test:bun`, and the Workers project for
   the Cloudflare adapter. A test that a runtime cannot pass is skipped for that runtime with a comment that says
   why.
7. **Log levels in library code** (`getLibraryLogger`): `error` for a failure that the library catches and that
   nobody else sees (a write that failed in the background, a handler error at the edge of a runtime adapter); `warn`
   for a problem that the library recovers from, or a configuration that is likely wrong; `info` only for a lifecycle
   event of a runtime adapter, such as a server that stops; `debug` for all else. An error that goes to the caller,
   and a client error (4xx), is `debug` at most: the caller or the error filter decides.
8. **Types follow the data.** Prefer inference from a key, a schema or a chain step to a type argument that the
   caller must give.
9. **A Purpose section in each package README**: what the package owns, what it follows (the standard, proposal or
   platform that makes it change), and what does not belong in it. A change that does not fit the purpose goes into
   another package. `npm run check:graph` reads the `Follows` lines into `docs/DEPENDENCIES.md`.

## Recommended

1. **Names from the literature** for messaging: Enterprise Integration Patterns (Message Dispatcher, Content-Based
   Router, Dead Letter Channel), and the OpenTelemetry semantic conventions for telemetry.
2. **Decorators are optional sugar** over the function API: `@Component` calls `defineComponent`. Each feature works
   without decorators, and no package depends on `@catalyst-ts/stereotypes` except the application: `stereotypes`
   turns classes into the generic shapes (routes, registrations) that the other packages take.
3. **One verb for one act** across packages: both dispatchers add a route with `route()`.
4. **Plain English in the docs**: short sentences, active voice, and one term for one thing.
