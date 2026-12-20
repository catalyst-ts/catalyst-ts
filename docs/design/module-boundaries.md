# Design note: module boundaries by shape

Status: implemented, not released yet. It comes in 0.7.0.

## Problem

Many packages imported another catalyst package only for a type or for a check by class:

- `audit`, `security-principal`, `repository`, `otel` and `http-controller` imported `Filter` and `NextFn` of
  `filters`, which are only shapes.
- `audit` and `http-controller` imported `unwrap` of `filters` and called it, because the chain wrapped each error in
  `FilterOperationError` or `TargetExecutionError`. Every filter that handled errors had to know about the wrapping.
- `HttpError` extended `AuditableError`, so every HTTP application installed `audit`.
- `addControllers` and `aggregateHealth` needed a whole registry.

So a package that has only the HTTP model (`http-api`) installed `filters` and `logger-api` through
`security-principal`, and `http-controller` depended on nine packages. A dependency on a package for a type is still a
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

| Package              | Before                                        | After                                                                                                         |
| -------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `audit`              | `Filter`, `NextFn`, `unwrap` of `filters`     | `AuditFilter`, a local shape                                                                                  |
| `security-principal` | `Filter`, `NextFn` of `filters`               | `LoginPolicyFilter`, a local shape                                                                            |
| `repository`         | `Filter`, `NextFn`; `Registry` of registry    | `HealthCheckFilter`; `aggregateHealth` takes `HealthRegistry` or named components                             |
| `otel`               | `Filter`, `NextFn` of `filters`               | `OtelHttpFilter`, a local shape                                                                               |
| `http-controller`    | `filters`, `audit`, `registry`, `stereotypes` | `HttpFilter`; the validation error and the audit detail by shape; `addControllers` takes `ControllerRegistry` |
| `logger-api`         | an `./internal` subpath                       | removed: no other package used it                                                                             |

## The dependencies at run time

Before:

```text
audit               async-context, filters, logger-api, trace-context
http-controller     async-context, audit, filters, http-api, logger-api, registry, security-principal, stereotypes,
                    trace-context
otel                filters, http-api, logger-api, messages-api, trace-context
repository          filters, logger-api, registry
security-principal  filters
```

After:

```text
audit               async-context, logger-api, trace-context
http-controller     async-context, http-api, logger-api, security-principal, stereotypes, trace-context
otel                http-api, logger-api, messages-api, trace-context
repository          logger-api
security-principal  -
```

No catalyst package depends on `filters` at run time now. Applications import it to build their chains.

## Costs

- A shape is declared in each package that matches it. The type tests find a shape that no longer fits, but a real
  change to `Filter` must be made in each of these packages.
- An editor shows the local name (`AuditFilter`), not `Filter`. The TSDoc of each local shape says what it fits.
- The packages no longer need to be released together for a type. We see this as a gain.

## Later

These need new package names on npm, so they wait:

- A `health` package, with the health model, `aggregateHealth` and the health check filter, out of `repository`.
- `messages-api` becomes `messaging`: it holds the EIP implementation (dispatcher, channels, `processBatch`), not
  only a contract. The `-api` suffix is for a contract: types, interfaces, a global provider with a no-op default, and
  pure functions.
- `repository` becomes `repository-api` when the first database adapter comes.
