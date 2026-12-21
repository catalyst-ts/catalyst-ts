# Package dependencies

This page shows how the packages depend on each other at run time: the `dependencies` of each `package.json`. Dev
dependencies are not shown. An optional peer dependency on another catalyst package is a dotted line. The packages
have no third-party run-time dependencies (see [Dependencies](../README.md#dependencies)).

An arrow goes from a package to a package that it depends on. The diagram leaves out an arrow when another path
already gives it: `http-controller` depends on `async-context` directly, but the diagram shows only the path through
`logger-api`. The table lists all direct dependencies. A layer is one more than the highest layer of the
dependencies of a package, so a package depends only on packages in lower layers.

A package depends on another one only to call its code. To match a shape, such as a filter or a route, it declares the
shape itself (see [module boundaries](design/module-boundaries.md)). So many packages work together without a
dependency, for example `audit` in a chain of `filters`, or the routes of `stereotypes` in the dispatcher of
`http-controller`.

Each package README has a Purpose section: what the package owns, what it follows, and what does not belong in it.
The list at the end of this page has the `Follows` line of each package: the standard, proposal or platform that makes
the package change.

`npm run docs:graph` makes the diagram and the table from the `package.json` files, and the list from the READMEs.
`npm run check` fails when this page is not up to date.

<!-- dependency-graph:begin -->

```mermaid
flowchart TD
  subgraph layer0["Layer 0"]
    direction LR
    async_context["async-context"]
    cache["cache"]
    security_principal["security-principal"]
  end
  subgraph layer1["Layer 1"]
    direction LR
    mcp_api["mcp-api"]
    runtime["runtime"]
    trace_context["trace-context"]
  end
  subgraph layer2["Layer 2"]
    direction LR
    http_api["http-api"]
    logger_api["logger-api"]
  end
  subgraph layer3["Layer 3"]
    direction LR
    audit["audit"]
    filters["filters"]
    http_controller["http-controller"]
    messages_api["messages-api"]
    registry["registry"]
    repository["repository"]
    runtime_node["runtime-node"]
  end
  subgraph layer4["Layer 4"]
    direction LR
    otel["otel"]
    runtime_cloudflare["runtime-cloudflare"]
    runtime_lambda["runtime-lambda"]
    stereotypes["stereotypes"]
  end
  audit --> logger_api
  filters --> logger_api
  http_api --> security_principal
  http_api --> trace_context
  http_controller --> http_api
  http_controller --> logger_api
  logger_api --> trace_context
  mcp_api --> security_principal
  messages_api --> logger_api
  messages_api --> security_principal
  otel --> http_api
  otel --> messages_api
  registry --> logger_api
  repository --> logger_api
  runtime --> async_context
  runtime_cloudflare --> http_api
  runtime_cloudflare --> messages_api
  runtime_cloudflare --> runtime
  runtime_lambda --> http_api
  runtime_lambda --> messages_api
  runtime_lambda --> runtime
  runtime_node --> http_api
  runtime_node --> logger_api
  runtime_node --> runtime
  stereotypes --> registry
  trace_context --> async_context
```

| Package                                               | Layer | Depends on (all direct dependencies)                                                       | Used by                                                                                                                                         |
| ----------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| [`async-context`](../modules/async-context)           | 0     | –                                                                                          | `audit`, `http-controller`, `logger-api`, `messages-api`, `registry`, `runtime`, `trace-context`                                                |
| [`cache`](../modules/cache)                           | 0     | –                                                                                          | –                                                                                                                                               |
| [`security-principal`](../modules/security-principal) | 0     | –                                                                                          | `http-api`, `http-controller`, `mcp-api`, `messages-api`, `runtime-cloudflare`, `runtime-lambda`                                                |
| [`mcp-api`](../modules/mcp-api)                       | 1     | `security-principal`                                                                       | –                                                                                                                                               |
| [`runtime`](../modules/runtime)                       | 1     | `async-context`                                                                            | `runtime-cloudflare`, `runtime-lambda`, `runtime-node`                                                                                          |
| [`trace-context`](../modules/trace-context)           | 1     | `async-context`                                                                            | `audit`, `http-api`, `http-controller`, `logger-api`, `messages-api`, `otel`, `runtime-cloudflare`                                              |
| [`http-api`](../modules/http-api)                     | 2     | `security-principal`, `trace-context`                                                      | `http-controller`, `otel`, `runtime-cloudflare`, `runtime-lambda`, `runtime-node`                                                               |
| [`logger-api`](../modules/logger-api)                 | 2     | `async-context`, `trace-context`                                                           | `audit`, `filters`, `http-controller`, `messages-api`, `otel`, `registry`, `repository`, `runtime-cloudflare`, `runtime-lambda`, `runtime-node` |
| [`audit`](../modules/audit)                           | 3     | `async-context`, `logger-api`, `trace-context`                                             | –                                                                                                                                               |
| [`filters`](../modules/filters)                       | 3     | `logger-api`                                                                               | –                                                                                                                                               |
| [`http-controller`](../modules/http-controller)       | 3     | `async-context`, `http-api`, `logger-api`, `security-principal`, `trace-context`           | –                                                                                                                                               |
| [`messages-api`](../modules/messages-api)             | 3     | `async-context`, `logger-api`, `security-principal`, `trace-context`                       | `otel`, `runtime-cloudflare`, `runtime-lambda`                                                                                                  |
| [`registry`](../modules/registry)                     | 3     | `async-context`, `logger-api`                                                              | `stereotypes`                                                                                                                                   |
| [`repository`](../modules/repository)                 | 3     | `logger-api`                                                                               | –                                                                                                                                               |
| [`runtime-node`](../modules/runtime-node)             | 3     | `http-api`, `logger-api`, `runtime`                                                        | –                                                                                                                                               |
| [`otel`](../modules/otel)                             | 4     | `http-api`, `logger-api`, `messages-api`, `trace-context`                                  | –                                                                                                                                               |
| [`runtime-cloudflare`](../modules/runtime-cloudflare) | 4     | `http-api`, `logger-api`, `messages-api`, `runtime`, `security-principal`, `trace-context` | –                                                                                                                                               |
| [`runtime-lambda`](../modules/runtime-lambda)         | 4     | `http-api`, `logger-api`, `messages-api`, `runtime`, `security-principal`                  | –                                                                                                                                               |
| [`stereotypes`](../modules/stereotypes)               | 4     | `registry`                                                                                 | –                                                                                                                                               |

### What each package follows

The `Follows` line of the Purpose section of each README: what makes the package change.

- [`async-context`](../modules/async-context#purpose): the TC39 `AsyncContext` proposal and the support for it in the runtimes. The package gets smaller when the runtimes have `AsyncContext` natively.
- [`audit`](../modules/audit#purpose): no external standard: the audit needs of a service (who did what, when, and with what result).
- [`cache`](../modules/cache#purpose): no external standard: the interface stays small, so that a store for another service can implement it.
- [`filters`](../modules/filters#purpose): the around (middleware) model of filters, and the Standard Schema specification for validation.
- [`http-api`](../modules/http-api#purpose): HTTP semantics (RFC 9110) and the related RFCs for headers and media types.
- [`http-controller`](../modules/http-controller#purpose): RFC 9110 for the status codes, RFC 9457 for problem details, and the CORS protocol of the Fetch standard.
- [`logger-api`](../modules/logger-api#purpose): the OpenTelemetry Log Data Model.
- [`mcp-api`](../modules/mcp-api#purpose): the Model Context Protocol specification.
- [`messages-api`](../modules/messages-api#purpose): Enterprise Integration Patterns, for the names and the behavior.
- [`otel`](../modules/otel#purpose): the OpenTelemetry API and its semantic conventions.
- [`registry`](../modules/registry#purpose): no external standard. The optional field decorators follow TC39 decorators.
- [`repository`](../modules/repository#purpose): no external standard: a database adapter implements the interfaces.
- [`runtime`](../modules/runtime#purpose): no external standard: what all the runtime adapters need.
- [`runtime-cloudflare`](../modules/runtime-cloudflare#purpose): the Cloudflare Workers runtime APIs.
- [`runtime-lambda`](../modules/runtime-lambda#purpose): the AWS Lambda event formats and the Lambda runtime.
- [`runtime-node`](../modules/runtime-node#purpose): the Node.js APIs and the Node.js releases in support (see `docs/RUNTIMES.md`).
- [`security-principal`](../modules/security-principal#purpose): the claims of JWT access tokens and ID tokens (RFC 7519, OAuth 2.0 and OpenID Connect).
- [`stereotypes`](../modules/stereotypes#purpose): TC39 decorators and decorator metadata.
- [`trace-context`](../modules/trace-context#purpose): the W3C Trace Context standard, and OpenTelemetry, which gives the active span through the provider.

<!-- dependency-graph:end -->
