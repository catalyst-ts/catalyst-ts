# Package dependencies

This page shows how the packages depend on each other at run time: the `dependencies` of each `package.json`. Dev
dependencies are not shown. An optional peer dependency on another catalyst package is a dotted line. The packages
have no third-party run-time dependencies (see [Dependencies](../README.md#dependencies)).

An arrow goes from a package to a package that it depends on. The diagram leaves out an arrow when another path
already gives it: `http-controller` depends on `async-context` directly, but the diagram shows only the path through
`logger-api`. The table lists all direct dependencies.

The packages are in four layers, by their role: Foundation, Models, Components and Adapters. A package depends only
on packages in its own layer or in a lower layer. The layers are declared in `scripts/dependency-graph.mjs`, and the
check fails when a dependency goes to a higher layer, or when a new package has no layer.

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
  subgraph layer4["4. Adapters"]
    direction LR
    otel["otel"]
    runtime_cloudflare["runtime-cloudflare"]
    runtime_lambda["runtime-lambda"]
    runtime_node["runtime-node"]
  end
  subgraph layer3["3. Components"]
    direction LR
    audit["audit"]
    cache["cache"]
    filters["filters"]
    http_controller["http-controller"]
    logger["logger"]
    messages_controller["messages-controller"]
    registry["registry"]
    repository["repository"]
    runtime["runtime"]
    stereotypes["stereotypes"]
  end
  subgraph layer2["2. Models"]
    direction LR
    http_api["http-api"]
    mcp_api["mcp-api"]
    messages_api["messages-api"]
  end
  subgraph layer1["1. Foundation"]
    direction LR
    async_context["async-context"]
    logger_api["logger-api"]
    principal_api["principal-api"]
    trace_context["trace-context"]
  end
  audit --> logger_api
  filters --> logger_api
  http_api --> principal_api
  http_api --> trace_context
  http_controller --> http_api
  http_controller --> logger_api
  logger --> logger_api
  logger_api --> trace_context
  mcp_api --> principal_api
  messages_api --> principal_api
  messages_api --> trace_context
  messages_controller --> logger_api
  messages_controller --> messages_api
  otel --> http_api
  otel --> logger_api
  otel --> messages_api
  registry --> logger_api
  repository --> logger_api
  runtime --> async_context
  runtime_cloudflare --> http_api
  runtime_cloudflare --> messages_controller
  runtime_cloudflare --> runtime
  runtime_lambda --> http_api
  runtime_lambda --> messages_controller
  runtime_lambda --> runtime
  runtime_node --> http_api
  runtime_node --> logger_api
  runtime_node --> runtime
  stereotypes --> registry
  trace_context --> async_context
```

1. **Foundation:** cross-cutting: the context of an event, tracing, logging and the principal, which every kind of work uses.
2. **Models:** protocol models: the vocabulary of each protocol, for both directions (HTTP, messages and MCP).
3. **Components:** the building blocks of a service, which run the same on every runtime.
4. **Adapters:** the connections to a platform or to an external API.

| Package                                                 | Layer         | Depends on (all direct dependencies)                                                                         | Used by                                                                                                                                                          |
| ------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`async-context`](../modules/async-context)             | 1. Foundation | –                                                                                                            | `audit`, `http-controller`, `logger-api`, `messages-controller`, `registry`, `runtime`, `trace-context`                                                          |
| [`logger-api`](../modules/logger-api)                   | 1. Foundation | `async-context`, `trace-context`                                                                             | `audit`, `filters`, `http-controller`, `logger`, `messages-controller`, `otel`, `registry`, `repository`, `runtime-cloudflare`, `runtime-lambda`, `runtime-node` |
| [`principal-api`](../modules/principal-api)             | 1. Foundation | –                                                                                                            | `http-api`, `http-controller`, `mcp-api`, `messages-api`, `messages-controller`, `runtime-cloudflare`, `runtime-lambda`                                          |
| [`trace-context`](../modules/trace-context)             | 1. Foundation | `async-context`                                                                                              | `audit`, `http-api`, `http-controller`, `logger-api`, `messages-api`, `messages-controller`, `otel`, `runtime-cloudflare`                                        |
| [`http-api`](../modules/http-api)                       | 2. Models     | `principal-api`, `trace-context`                                                                             | `http-controller`, `otel`, `runtime-cloudflare`, `runtime-lambda`, `runtime-node`                                                                                |
| [`mcp-api`](../modules/mcp-api)                         | 2. Models     | `principal-api`                                                                                              | –                                                                                                                                                                |
| [`messages-api`](../modules/messages-api)               | 2. Models     | `principal-api`, `trace-context`                                                                             | `messages-controller`, `otel`, `runtime-cloudflare`, `runtime-lambda`                                                                                            |
| [`audit`](../modules/audit)                             | 3. Components | `async-context`, `logger-api`, `trace-context`                                                               | –                                                                                                                                                                |
| [`cache`](../modules/cache)                             | 3. Components | –                                                                                                            | –                                                                                                                                                                |
| [`filters`](../modules/filters)                         | 3. Components | `logger-api`                                                                                                 | –                                                                                                                                                                |
| [`http-controller`](../modules/http-controller)         | 3. Components | `async-context`, `http-api`, `logger-api`, `principal-api`, `trace-context`                                  | –                                                                                                                                                                |
| [`logger`](../modules/logger)                           | 3. Components | `logger-api`                                                                                                 | –                                                                                                                                                                |
| [`messages-controller`](../modules/messages-controller) | 3. Components | `async-context`, `logger-api`, `messages-api`, `principal-api`, `trace-context`                              | `runtime-cloudflare`, `runtime-lambda`                                                                                                                           |
| [`registry`](../modules/registry)                       | 3. Components | `async-context`, `logger-api`                                                                                | `stereotypes`                                                                                                                                                    |
| [`repository`](../modules/repository)                   | 3. Components | `logger-api`                                                                                                 | –                                                                                                                                                                |
| [`runtime`](../modules/runtime)                         | 3. Components | `async-context`                                                                                              | `runtime-cloudflare`, `runtime-lambda`, `runtime-node`                                                                                                           |
| [`stereotypes`](../modules/stereotypes)                 | 3. Components | `registry`                                                                                                   | –                                                                                                                                                                |
| [`otel`](../modules/otel)                               | 4. Adapters   | `http-api`, `logger-api`, `messages-api`, `trace-context`                                                    | –                                                                                                                                                                |
| [`runtime-cloudflare`](../modules/runtime-cloudflare)   | 4. Adapters   | `http-api`, `logger-api`, `messages-api`, `messages-controller`, `principal-api`, `runtime`, `trace-context` | –                                                                                                                                                                |
| [`runtime-lambda`](../modules/runtime-lambda)           | 4. Adapters   | `http-api`, `logger-api`, `messages-api`, `messages-controller`, `principal-api`, `runtime`                  | –                                                                                                                                                                |
| [`runtime-node`](../modules/runtime-node)               | 4. Adapters   | `http-api`, `logger-api`, `runtime`                                                                          | –                                                                                                                                                                |

### What each package follows

The `Follows` line of the Purpose section of each README: what makes the package change.

- [`async-context`](../modules/async-context#purpose): the TC39 `AsyncContext` proposal and the support for it in the runtimes. The package gets smaller when the runtimes have `AsyncContext` natively.
- [`audit`](../modules/audit#purpose): no external standard: the audit needs of a service (who did what, when, and with what result).
- [`cache`](../modules/cache#purpose): no external standard: the interface stays small, so that a store for another service can implement it.
- [`filters`](../modules/filters#purpose): the around (middleware) model of filters, and the Standard Schema specification for validation.
- [`http-api`](../modules/http-api#purpose): HTTP semantics (RFC 9110) and the related RFCs for headers and media types.
- [`http-controller`](../modules/http-controller#purpose): RFC 9110 for the status codes, RFC 9457 for problem details, and the CORS protocol of the Fetch standard.
- [`logger`](../modules/logger#purpose): the `Logger` contract of `@catalyst-ts/logger-api`.
- [`logger-api`](../modules/logger-api#purpose): the OpenTelemetry Log Data Model.
- [`mcp-api`](../modules/mcp-api#purpose): the Model Context Protocol specification.
- [`messages-api`](../modules/messages-api#purpose): Enterprise Integration Patterns, for the names and the behavior.
- [`messages-controller`](../modules/messages-controller#purpose): Enterprise Integration Patterns: Message Dispatcher, Request-Reply, Message Sequence, Invalid Message Channel.
- [`otel`](../modules/otel#purpose): the OpenTelemetry API and its semantic conventions.
- [`principal-api`](../modules/principal-api#purpose): a principal model that does not depend on the method. Each mapper follows its method: the JWT and OIDC claims (RFC 7519, OpenID Connect), RFC 8693 for the actor, the SAML 2.0 assertion, and the IAM caller identity and client certificates in the runtime adapters.
- [`registry`](../modules/registry#purpose): no external standard. The optional field decorators follow TC39 decorators.
- [`repository`](../modules/repository#purpose): no external standard: a database adapter implements the interfaces.
- [`runtime`](../modules/runtime#purpose): no external standard: what all the runtime adapters need.
- [`runtime-cloudflare`](../modules/runtime-cloudflare#purpose): the Cloudflare Workers runtime APIs.
- [`runtime-lambda`](../modules/runtime-lambda#purpose): the AWS Lambda event formats and the Lambda runtime.
- [`runtime-node`](../modules/runtime-node#purpose): the Node.js APIs and the Node.js releases in support (see `docs/RUNTIMES.md`).
- [`stereotypes`](../modules/stereotypes#purpose): TC39 decorators and decorator metadata.
- [`trace-context`](../modules/trace-context#purpose): the W3C Trace Context standard, and OpenTelemetry, which gives the active span through the provider.

<!-- dependency-graph:end -->
