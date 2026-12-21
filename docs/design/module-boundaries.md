# Design note: module boundaries by shape

Status: implemented, not released yet. It comes in 0.7.0.

## Problem

Many packages imported another catalyst package only for a type or for a check by class:

- `audit`, `principal-api`, `repository`, `otel` and `http-controller` imported `Filter` and `NextFn` of
  `filters`, which are only shapes.
- `audit` and `http-controller` imported `unwrap` of `filters` and called it, because the chain wrapped each error in
  `FilterOperationError` or `TargetExecutionError`. Every filter that handled errors had to know about the wrapping.
- `HttpError` extended `AuditableError`, so every HTTP application installed `audit`.
- `http-controller` depended on `stereotypes` to read the mappings of controller classes, so every HTTP application
  installed and loaded the decorator layer, also with function routes only.
- `aggregateHealth` needed a whole registry.

So a package that has only the HTTP model (`http-api`) installed `filters` and `logger-api` through
`principal-api`, and `http-controller` depended on nine packages. A dependency on a package for a type is still a
dependency: it is installed, it ties the versions, and its types go into the `.d.ts` of the package.

## Decision

### The rule

A package imports another catalyst package only to call its code. To match a shape (a filter, a health check, a
registry, a schema, a kind of error), it declares the shape itself, and a type test checks that the shape fits. The
other package is then only a dev dependency.

A package recognizes an error from another package by a property (`exceptionType`, `getAuditDetail()`, the `name` and
`issues` of a validation error), never with `instanceof` across packages.

TypeScript checks types by their shape, not by their name, so a local shape and the original are the same type to
the compiler. The type test is an assignment in a test file, which `npm run typecheck` checks:

```ts
// A type test: this package declares the shape itself, and this assignment checks that it still fits
const filter: Filter<Event, Result, Context> = createAuditFilter<Event, Result, Context>(options)
```

The project already used shapes as contracts before this note: Standard Schema, the health `{ status }` of the health
filter and the metric, and `getAuditDetail()`.

### The filter chain throws the original error

The chain no longer wraps errors. A filter, a failure handler and the caller of `execute` get the value that was
thrown, unchanged, as in Koa, Hono and Express. So no filter needs `unwrap()`, and the reason for most imports of
`filters` is gone. The wrapping gave the position of the filter that failed; a stack trace also gives it, and the chain
writes it to the debug log of `@catalyst-ts/filters`.

`FilterChainError`, `FilterOperationError`, `TargetExecutionError` and `unwrap` are removed. `FilterChainConfigError`
stays: it is thrown when a chain is made, not while it runs.

### The changes

| Package           | Before                                        | After                                                                                                          |
| ----------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `audit`           | `Filter`, `NextFn`, `unwrap` of `filters`     | `AuditFilter`, a local shape                                                                                   |
| `principal-api`   | `Filter`, `NextFn` of `filters`               | `LoginPolicyFilter`, a local shape                                                                             |
| `repository`      | `Filter`, `NextFn`; `Registry` of registry    | `HealthCheckFilter`; `aggregateHealth` takes `HealthRegistry` or named components                              |
| `otel`            | `Filter`, `NextFn` of `filters`               | `OtelHttpFilter`, a local shape                                                                                |
| `http-controller` | `filters`, `audit`, `registry`, `stereotypes` | `HttpFilter`; the validation error and the audit detail by shape; `addRoutes` takes route definitions by shape |
| `logger-api`      | an `./internal` subpath                       | removed: no other package used it                                                                              |

## The dependencies at run time

[`docs/DEPENDENCIES.md`](../DEPENDENCIES.md) has the diagram of all the packages, made from the `package.json` files.

Before:

```text
audit               async-context, filters, logger-api, trace-context
http-controller     async-context, audit, filters, http-api, logger-api, registry, principal-api, stereotypes,
                    trace-context
otel                filters, http-api, logger-api, messages-api, trace-context
repository          filters, logger-api, registry
principal-api  filters
```

After:

```text
audit               async-context, logger-api, trace-context
http-controller     async-context, http-api, logger-api, principal-api, trace-context
otel                http-api, logger-api, messages-api, trace-context
repository          logger-api
principal-api  -
```

No catalyst package depends on `filters` at run time now. Applications import it to build their chains.

### Classes become routes in `stereotypes`

`stereotypes` is the layer for classes and decorators, so only the application depends on it. `mappedRoutes` and
`catalogRoutes` turn mapped methods into generic routes, `{ pattern, metadata, handler }`, and know no dispatcher. The
HTTP dispatcher declares the shape that it takes (`HttpRouteDefinition`), and reads `method`, `version` and `path`
from the metadata:

```ts
const dispatcher = createHttpDispatcher().addRoutes(mappedRoutes(OrderController, () => orders))
```

The controller types of Phase 2 (message receivers, MCP tools) take the same routes: the pattern is a channel or a
tool name. So no controller package depends on `stereotypes`.

### Protocol models and capability models

The Models layer has the protocol models: `http-api`, `messages-api` and `mcp-api`. A protocol model is the vocabulary
of a protocol, and it is the same in both directions. HTTP methods, status codes, headers and media types are the same
for a server and a client. A message type is the same for the receiver and the sender: the queue sender of
`runtime-cloudflare` implements `MessageSender` of `messages-api`, and the SQS handler of `runtime-lambda` gives the
same messages to a receiver.

So the direction is not in the models. It is one layer up:

- Inbound (what starts work): `http-controller`, `messages-controller`, and the MCP endpoint of Phase 2.
- Outbound (what the work uses): the senders of the runtime adapters, a later HTTP client, and the adapters of the
  capability models.

Later, the Models layer gets a second group, the capability models: an abstraction of something that a service uses,
which does not depend on the protocol under it. For example `storage-api` (objects, as in S3 or R2), `repository-api`,
`cache-api` and `secrets-api`. Today `repository` and `cache` have their contract and their implementation in one
package, in Components; their contracts move to capability models when the first database or cache adapter comes, and
the implementations stay in Components, as `messages-api` and `messages-controller` do.

The two groups are peers, with one rule for the check: a capability model can use a protocol model (a stored object
has a media type of `http-api`), but a protocol model does not depend on a capability model. The diagram then shows
the two groups as two boxes in the Models layer.

`HttpApiRequest` is the view of a server: it has the principal, the route and the parsing of a raw request. An HTTP
client needs a request and a response without these. When the client comes, the vocabulary and the server request
can be split, in `http-api` or out of it.

## Costs

- A shape is declared in each package that matches it. The type tests find a shape that no longer fits, but a real
  change to `Filter` must be made in each of these packages.
- An editor shows the local name (`AuditFilter`), not `Filter`. The TSDoc of each local shape says what it fits.
- The packages no longer need to be released together for a type. We see this as a gain.

## Later

These need new package names on npm, so they wait:

- A `health` package, with the health model, `aggregateHealth` and the health check filter, out of `repository`.
- `repository` becomes `repository-api` when the first database adapter comes, and `cache` gives its contract to
  `cache-api` when the first cache adapter comes. Both are capability models (see above).
- A `logger` package, with a provider for `logger-api` that writes structured JSON to the console, on every runtime.
  Today an application without OpenTelemetry must write its own provider. The runtime adapters give a preset for their
  runtime: the level from `AWS_LAMBDA_LOG_LEVEL` and the request id on Lambda, a record object (not a JSON string) for
  Workers Logs, and JSON lines on stdout for Node.js. It is one implementation of the contract in `logger-api`, so the
  API and the implementations stay apart.
