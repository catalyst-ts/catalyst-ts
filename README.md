# catalyst-ts

Runtime-neutral TypeScript building blocks for services: dependency injection, filter chains, an HTTP request/response
model, messaging patterns and MCP server types. See [docs/ROADMAP.md](docs/ROADMAP.md) for the plan.

## Getting started

```sh
npm install @catalyst-ts/filters @catalyst-ts/http-api @catalyst-ts/http-controller @catalyst-ts/runtime
```

An HTTP API is a filter chain in front of a route dispatcher. The result is a plain Request → Response function:
a platform adapter (Lambda, Node.js, Cloudflare Workers; see the [roadmap](docs/ROADMAP.md)) or a test calls it.

```ts
import { createFilterChain } from '@catalyst-ts/filters'
import { HttpApiRequest, type HttpApiResponse, type RawHttpRequest, type RawHttpResponse } from '@catalyst-ts/http-api'
import { createErrorFilter, createHttpDispatcher, HttpError } from '@catalyst-ts/http-controller'
import { startup } from '@catalyst-ts/runtime'

// Built once, on the first request
const app = startup(async () => {
  const dispatcher = createHttpDispatcher().route('GET', '/hello/{name}', async (request) => {
    if (request.pathParameters.name === 'nobody') {
      throw HttpError.notFound('Nobody is here')
    }
    return { statusCode: 200, headers: {}, body: { hello: request.pathParameters.name } }
  })
  const chain = createFilterChain<HttpApiRequest, HttpApiResponse, undefined>()
    .use(createErrorFilter()) // errors become RFC 9457 problem details
    .use(async (request, _context, next) => {
      console.log(request.method, request.path)
      return await next(request)
    })
    .to(async (request) => await dispatcher.dispatch(request))
  return { dispatcher, chain }
})

export async function handle(raw: RawHttpRequest): Promise<RawHttpResponse> {
  const { dispatcher, chain } = await app()
  const response = await chain.execute(new HttpApiRequest({ raw, matchRoute: dispatcher.matchRoute }), undefined)
  return { statusCode: response.statusCode, headers: response.headers, rawBody: response.rawBody }
}

console.log(await handle({ method: 'GET', url: 'https://api.example.com/hello/ann', headers: {} }))
console.log(await handle({ method: 'GET', url: 'https://api.example.com/hello/nobody', headers: {} }))
```

To deploy, see [`examples/hello`](examples/hello): one application with an entry file for Node.js, AWS Lambda and
Cloudflare Workers, the build, and the deploy commands for each runtime.

Each package has a README with an example. [`modules/e2e/phase0_test.ts`](modules/e2e/phase0_test.ts) shows a
complete application: controllers from the registry, message receivers, audit, CORS, health checks and login
policies.

## Packages

| Package                                                           | Content                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@catalyst-ts/registry`](modules/registry)                       | Dependency injection registry with scopes, builders and field decorators                                                                                                                                                                |
| [`@catalyst-ts/stereotypes`](modules/stereotypes)                 | Component stereotype decorators, a component catalog, and routes from classes                                                                                                                                                           |
| [`@catalyst-ts/filters`](modules/filters)                         | Type-safe filter chains, content-based and dynamic routers                                                                                                                                                                              |
| [`@catalyst-ts/http-api`](modules/http-api)                       | HTTP request and response model, routing and content negotiation                                                                                                                                                                        |
| [`@catalyst-ts/http-controller`](modules/http-controller)         | Route dispatcher for routes and controller classes (404, 405 with `Allow`, header versioning), RFC 9457 problem details, error, CORS, health and metadata filters                                                                       |
| [`@catalyst-ts/messages-api`](modules/messages-api)               | [Enterprise Integration Patterns](https://www.enterpriseintegrationpatterns.com) message model: commands, events, documents, request-reply (RPC, query, notify/acknowledge), sequences, results, and the sender and receiver interfaces |
| [`@catalyst-ts/messages-controller`](modules/messages-controller) | Message dispatcher, `processBatch` with retries and dead letters, request-reply receivers, document sequences, in-memory channels and topics                                                                                            |
| [`@catalyst-ts/mcp-api`](modules/mcp-api)                         | Model Context Protocol types, controller interfaces, tool/resource/prompt definitions and helpers                                                                                                                                       |
| [`@catalyst-ts/runtime`](modules/runtime)                         | Deferred once-only startup, typed configuration and environment getters, lazy tokens for secrets, test doubles                                                                                                                          |
| [`@catalyst-ts/runtime-node`](modules/runtime-node)               | Runs an HTTP application on `node:http`: body size limit, streaming, graceful shutdown, and a local scheduler with cron expressions                                                                                                     |
| [`@catalyst-ts/runtime-lambda`](modules/runtime-lambda)           | Lambda handlers: HTTP (API Gateway v1 and v2, Function URLs with response streaming, ALB), SQS with partial batch failures, SNS, EventBridge and schedules; the event mappers, and event builders for tests                             |
| [`@catalyst-ts/runtime-cloudflare`](modules/runtime-cloudflare)   | Runs an application as a Cloudflare Worker: HTTP with streaming, Cron Triggers, and Queues with partial batch failures and dead letters                                                                                                 |
| [`@catalyst-ts/otel`](modules/otel)                               | Optional bridge to the OpenTelemetry API: the active span and logs for the core, spans and metrics for requests and messages, health metrics                                                                                            |
| [`@catalyst-ts/cache`](modules/cache)                             | Object cache interface with `getOrLoad` (single flight), an in-memory cache with TTL and size limit                                                                                                                                     |
| [`@catalyst-ts/repository`](modules/repository)                   | Lazy connection templates, health checks and a health-check filter, SQL and CRUD repository interfaces, an in-memory repository for tests                                                                                               |
| [`@catalyst-ts/audit`](modules/audit)                             | Audit records apart from the logs: a buffered auditor and sinks, an audit filter, `AuditableError` with a private audit detail                                                                                                          |
| [`@catalyst-ts/logger`](modules/logger)                           | Console logger for logger-api: JSON log records for Node.js, Lambda and Cloudflare Workers                                                                                                                                              |
| [`@catalyst-ts/logger-api`](modules/logger-api)                   | Logging API with a no-op default provider                                                                                                                                                                                               |
| [`@catalyst-ts/async-context`](modules/async-context)             | Values for one chain of async work (`AsyncContext`, `AsyncLocalStorage`) and the scope of each event, for logs, audit records and event-scoped components                                                                               |
| [`@catalyst-ts/trace-context`](modules/trace-context)             | W3C Trace Context, and a provider for the active trace context (no tracing library needed)                                                                                                                                              |
| [`@catalyst-ts/principal-api`](modules/principal-api)             | Security principal, identity and authentication types                                                                                                                                                                                   |

## Requirements

- Node.js 22.18 or later (CI tests Node.js 22, 24 and 26; Node.js 24 or later is recommended), Bun 1.3.11 or later, or
  Cloudflare Workers with `nodejs_compat`. See [docs/RUNTIMES.md](docs/RUNTIMES.md) for each runtime, and for the
  cost of the async context on each.
- The decorators are standard TC39 decorators. TC39 moved them back to Stage 2.7 in May 2026, and no JavaScript
  engine runs them. Compile code that uses them with TypeScript **without** `experimentalDecorators`, with esbuild or
  with Babel. Oxc (used by Vite 8) and Node.js type stripping do not support them, so this repo's `vitest.decorators.ts`
  lowers files that use decorators with esbuild first. The plan is to make plain functions the main API, with the
  decorators as an optional short form (see the [roadmap](docs/ROADMAP.md)).

## Dependencies

The packages have no third-party runtime dependencies: they depend only on other `@catalyst-ts/*` packages and on the
built-ins of the platform. A third-party package comes only with a feature that you choose:

- It is always a **peer dependency**, so your application has one copy of it, in the version that you choose.
- It is **optional**, unless the package cannot run without it. `@types/aws-lambda` is an optional peer of
  `@catalyst-ts/runtime-lambda`: install it for the event types in TypeScript. A library that only one feature uses,
  such as a schema validator, is imported only from its own entry point, so you need it only when you import that entry
  point.
- A **required** peer is only for a package that exists to connect to that library, such as a bridge to the
  OpenTelemetry API. You opt in when you install that package.

Between the catalyst packages, a package depends on another one only to call its code. To match a shape, such as a
filter or a health check, it declares the shape itself, so for example `@catalyst-ts/audit` works in a chain of
`@catalyst-ts/filters` without a dependency on it. See [`docs/design/module-boundaries.md`](docs/design/module-boundaries.md).

`npm run check:dependencies` checks this rule in CI. [`docs/DEPENDENCIES.md`](docs/DEPENDENCIES.md) has a diagram of
the dependencies between the packages.

## Development

```sh
npm install
npm run check        # format and lint check, type check, tests, build, README examples, changelog, dependency rule
npm test             # tests only (Vitest)
npm run build        # tsc -b, writes modules/*/dist
npm run format       # Biome
npm run lint         # Biome, and Oxlint with the type-aware rules in .oxlintrc.json
npm run knip         # unused files, exports and dependencies, and dependencies that are not listed
npm run check:readmes  # type checks and runs the TypeScript examples of the READMEs
npm run check:changelog # checks the format of CHANGELOG.md
npm run check:dependencies # checks the dependency rule of the packages
npm run check:packages # builds, then checks each package with publint and arethetypeswrong
npm run test:coverage  # tests with a coverage report in coverage/
```

Error messages use one style: sentence case, no final period, and the value that failed in single quotes, for
example `Invalid route '/a/{': unmatched '{' in segment '{'`.

Tests and the type check resolve `@catalyst-ts/*` packages to their TypeScript source (the `catalyst-source` export
condition), so they do not need a build first. The source uses only erasable TypeScript syntax, so Node.js can also
run it directly:

```sh
node --conditions=catalyst-source --input-type=module -e "console.log(Object.keys(await import('@catalyst-ts/filters')))"
```

The rules for the code and the API are in [`CONTRIBUTING.md`](CONTRIBUTING.md). Add an entry to
[`CHANGELOG.md`](CHANGELOG.md) under `Unreleased` for each change that users can see. It follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). [`docs/RELEASING.md`](docs/RELEASING.md) explains the rules
and the release steps.
