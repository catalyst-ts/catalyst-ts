# Roadmap

Status: draft, December 2026.

## Platform

- **Runtimes:** Node.js LTS is the main target (it is also the Lambda runtime). Cloudflare Workers is the second
  target. Bun runs the Node.js build. Deno is no longer a target: the Deno team joined Cloudflare on 9 October 2026,
  and Deno runtime development stops after about one more year of bug-fix and security releases.
- **Toolchain:** npm workspaces, TypeScript (`tsc -b`), Vitest, Biome. The source uses only erasable TypeScript syntax,
  so Node.js type stripping can run it directly.
- **Registry:** npm, as `@catalyst-ts/*`. JSR can be added later as a second registry.
- **Decorators:** TC39 moved decorators and decorator metadata back from Stage 3 to Stage 2.7 in May 2026. No engine
  runs them, and the design can still change. So plain functions are the main API, and decorators are an optional
  short form on top of them. The catalyst source never uses `@` syntax, so Node.js can run it directly. App code that
  uses the decorators needs TypeScript, esbuild or Babel; Oxc (Vite 8) and Node.js type stripping do not support them.

## Where we are

Phase 0 (the core) and Phase 1 (the runtime adapters) are done, and 0.7.0 is the latest release on npm. The packages
are in four declared layers (see [Package dependencies](DEPENDENCIES.md)):

1. **Foundation**, cross-cutting: `async-context`, `trace-context`, `logger-api` and `principal-api`.
2. **Models**, the protocol models, the same in both directions: `http-api`, `messages-api` and `mcp-api`. Capability
   models (storage, repository, cache, secrets) come later as a second group (see
   [module boundaries](design/module-boundaries.md#protocol-models-and-capability-models)).
3. **Components**, the same on every runtime: `filters`, `registry`, `stereotypes`, `http-controller`,
   `messages-controller`, `runtime` (startup, config, lazy tokens), `cache`, `repository`, `audit` and `logger` (the
   console logger, with JSON records for Node.js, Lambda and Workers).
4. **Adapters**: `runtime-node`, `runtime-lambda`, `runtime-cloudflare` and the optional `otel` bridge to
   OpenTelemetry.

The same application runs unchanged on Lambda and on Workers (`modules/e2e`). `async-context` gives each request,
message and scheduled run an event scope, so logs, audit records, the trace context and event-scoped components get the
facts of the event with no code in the handler (see the [design note](design/async-context.md)). All packages make
components with factory functions, such as `createHttpDispatcher()` and `createErrorFilter()`, which return interfaces
(see the [design note](design/api-style.md)). A package depends on another one only to call its code, and matches the
shapes of the others, such as a filter, by a local type (see the [design note](design/module-boundaries.md)).

0.7.0 has breaking changes (see the [changelog](../CHANGELOG.md)): routes from `stereotypes` for
`dispatcher.addRoutes`, a principal that does not depend on the authentication method (with mappers for JWT, OIDC,
SAML, API Gateway and Cloudflare, and the three ids `login`, `subject.id` and `authentication.id`), a principal that
can be resolved async before the filters and the receiver, `security-principal` renamed `principal-api`, and the split
of `messages-api` into the model and `messages-controller`.

## Next

The goal now is the critical path to a real deployment on Node.js, AWS Lambda and Cloudflare Workers. The first
deployment is HTTP only, with [`examples/hello`](../examples/hello) and the console logger of `logger`:

1. Done (December 2026): `examples/hello` runs on Node.js, on AWS Lambda behind a Function URL, and on Cloudflare
   Workers, with its log records in CloudWatch Logs and Workers Logs (see [Deployments](RUNTIMES.md#deployments)).
2. CI builds the bundles of the example (esbuild for Node.js and Lambda, `wrangler deploy --dry-run` for Workers), so a
   packaging problem is found before a deployment. Decide first between Wrangler and `cf`, the new CLI that Cloudflare
   recommends.
3. Schedules in the example: a Workers cron trigger, an EventBridge rule on Lambda, the local scheduler on Node.js.
4. Messages: a walkthrough of two Phase 1 decisions (the queue envelope of `createWorkerQueueSender` and `fromEnv`),
   then an SQS sender and an SNS publisher in an `aws` package, so a Lambda application can send messages.

After that: Phase 2 (the MCP endpoint, then `tasks` and `json-rpc`), the decision on issue #40 (audit guarantees), and
the packages that wait for a name on npm (`health`, `repository-api`, `cache-api`; see the Later list of
[module boundaries](design/module-boundaries.md#later)).

## Phase 0: finish the core (done)

| Module                           | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Size | Status |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------ |
| registry + stereotypes (changes) | function API first: `defineComponent(Class, options)` and `defineMapping(Class, method, pattern)` for stereotypes, the `add()` builders for the registry; the decorators only call these functions. `list`/metadata, creation watchdog, `{ override }`, stereotype → registry bridge with scope, `createScopeCleanupFilter`, `_diag` debug logs                                                                                                                                          | S    | done   |
| `filters` (changes)              | short-circuit from `before`, `createPredicateFilter`, `unwrap()` for chain errors (removed in 0.7.0: the chain no longer wraps errors)                                                                                                                                                                                                                                                                                                                                                   | S    | done   |
| `logger-api` (changes)           | lazy library logger; use it in the registry, filters and `createLoggingFilter`                                                                                                                                                                                                                                                                                                                                                                                                           | S    | done   |
| `runtime`                        | `startup()` (deferred-once init), `Config`, typed env getters, `AsyncToken`/`CachedToken` for lazy secrets; a `testing` export with a fake config and fake environment for app tests                                                                                                                                                                                                                                                                                                     | S    | done   |
| `http-controller`                | dispatcher (`@Controller` + `@mapping` → route matcher → method, 404/405 + `Allow`), RFC 9457 error model, error/CORS/health/metadata filters (the CORS filter answers a preflight `OPTIONS` before the auth filter runs), versioning                                                                                                                                                                                                                                                    | M    | done   |
| `http-api` (changes)             | Trie matcher: greedy `{proxy+}` segments, specificity ranking, backtracking; `requestId`/`correlationId` on the request; private `auditDetail` on the response                                                                                                                                                                                                                                                                                                                           | S–M  | done   |
| `messages-api` (changes)         | result semantics (Fault=retry, Error=DLQ, Skipped=ack), partial-batch failure, channel → receiver dispatcher, exception replies with `correlationId` and `exceptionType`, sent to `returnAddress`, typed sender options, `Publisher` for Event Messages                                                                                                                                                                                                                                  | M    | done   |
| `principal-api` (changes)        | type guards, `IdentityType`, `ServiceInfo` (`kind:namespace/name`), log-safe principal view, `parseJwtPrincipal` from claims, user-info enrichment with a cache, generic login-policy filter; `http-api`/`messages-api` default the principal type to `SecurityPrincipal`                                                                                                                                                                                                                | S–M  | done   |
| `cache`                          | `ObjectCache<T>` (get/set/delete), `InMemoryObjectCache` with TTL                                                                                                                                                                                                                                                                                                                                                                                                                        | S    | done   |
| `repository`                     | `ConnectionTemplate<C>` (lazy init, execute), `HealthCheckable`, `Cleanable`, `SqlTemplate`, `CrudRepository<T, ID>`, `aggregateHealth(registry)`, a health-check filter that checks the dependencies at most once every N minutes (shared last-check state, `afterCheck` hook)                                                                                                                                                                                                          | S–M  | done   |
| `audit`                          | `Auditor`, `AuditEntry`, `BufferedAuditor`, `AuditSink`, `createAuditFilter()`, `AuditableError` (log message + audit detail in a private field that a logger cannot write). Use generic resource attributes                                                                                                                                                                                                                                                                             | M    | done   |
| `filters` (OTel)                 | `around(event, context, next)` is the only filter primitive. `createPhaseFilter({ before, success, failure })` keeps the phase form, with today's short circuit and rethrow rules. `next` can be called at most once, and not after the filter ended. An error that only passes through `next` stays unchanged (since 0.7.0 every error stays unchanged, see `docs/design/module-boundaries.md`). The audit filter keeps its record in a local variable, not in a map keyed by the event | M    | done   |
| `trace-context` (OTel, new)      | `TraceContext` (moved from `http-api`), W3C parse and format, and a global provider `TraceContextAPI.setGlobalProvider({ active() })` that gives the active trace context, or undefined by default. The `otel` module gives it the active span                                                                                                                                                                                                                                           | S    | done   |
| `logger-api` (OTel)              | The trace context of a record comes from the provider at write time. `EventInformation.context` stays as an explicit override. Remove `setSpanContext`/`clearSpanContext`: a shared library logger keeps one span for all concurrent requests                                                                                                                                                                                                                                            | S    | done   |
| `messages-api` (OTel)            | A propagation carrier on each message (`propagation?: Record<string, string>`: `traceparent`, `tracestate`, `baggage` or the fields of another propagator). Senders fill it from the active context, receivers start their context from it. With a buffered `createInMemoryChannel`, only the carrier gives the correct parent                                                                                                                                                           | S–M  | done   |
| `http-api` (OTel)                | No `traceparent` on responses (an opt-in `traceresponse` at most). `buildTraceContext()` does not set the sampled flag by default. Document `request.traceContext` as the remote parent, not the current server span                                                                                                                                                                                                                                                                     | S    | done   |
| `audit` (OTel)                   | Optional `traceId` and `spanId` on each record, from the provider                                                                                                                                                                                                                                                                                                                                                                                                                        | S    | done   |
| `http-controller` (OTel)         | `createErrorFilter` adds a `traceId` extension next to `requestId`                                                                                                                                                                                                                                                                                                                                                                                                                       | S    | done   |

Exit criteria: an HTTP controller and a message receiver run end to end against `createInMemoryChannel` and a plain
`Request → Response` function, in tests only. Met by `modules/e2e/phase0_test.ts`.

The rows marked OTel (#26 to #32) get the core ready for OpenTelemetry. The core modules stay free of
`@opentelemetry/*` packages: an optional `otel` module (Phase 1) connects them to the official libraries, with
`@opentelemetry/api` (1.10 or later, which has the Logs API) as the only peer dependency. The `filters`, `logger-api`,
`messages-api` and `http-api` rows changed public APIs before the first npm publish. No change is needed for span names and status (`request.route`, the message `channel`, HTTP status
codes, Fault and Error results), for metrics (the `afterCheck` option of `createHealthCheckFilter`, `aggregateHealth()`,
`processBatch` results) or for wrapping (`MessageSender`, `MessageReceiver` and `Logger` are interfaces).

Also done in Phase 0: `Registry.has`/`scopeOf`, the component catalog instance (#23), the
registry resolver and the cache warning for `DynamicRouter` (#24, #25), error routes (#2), Accept wildcards and 406
(#17), the body is parsed once (#18), the form-urlencoded parser (#19), the body size limit (#7), the
`rpc_pattern.ts` rename (#20), the unreachable `Skipped` checks (#21) and the Notify/Acknowledge rename (#22).

Notes for Phase 1:

- `processBatch()` in `messages-controller` gives the ids to retry and the dead letters of a batch. `runtime-lambda` maps it to
  the SQS `batchItemFailures` response.
- A runtime adapter builds an `HttpApiRequest` with `matchRoute: dispatcher.matchRoute`, runs the filter chain, and
  writes the `statusCode`, `headers` and `rawBody` of the response. The e2e test shows the chain order.
- `InMemoryChannel` retries a Fault up to three times and keeps the messages it could not deliver in `deadLetters`.

## Phase 1: runtime adapters (done)

Work order: `runtime-node`, then `runtime-lambda`, then `runtime-cloudflare`, then `otel`. Each
runtime maps its own request form straight to `RawHttpRequest`, and `RawHttpResponse` straight back: there is no Web
`Request` in between on Node.js or Lambda.

| Module               | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Size | Status |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------ |
| `http-api`           | A response body can be a `ReadableStream<Uint8Array>` (no serializer, no `Content-Length`), for server-sent events, downloads and Lambda response streaming                                                                                                                                                                                                                                                                                                                                                                     | S    | done   |
| `runtime-node`       | HTTP server on `node:http` (`IncomingMessage` → `RawHttpRequest`, `RawHttpResponse` → `ServerResponse`), body size limit while reading (default 4.5 MB), streaming, graceful shutdown, a local scheduler for development                                                                                                                                                                                                                                                                                                        | S    | done   |
| `runtime-lambda`     | `createLambdaHandler(...)` for HTTP (API Gateway REST API v1, HTTP API and Function URL v2, ALB, response streaming for Function URLs), SQS (`BatchResult` → `batchItemFailures`), SNS, EventBridge and schedules, with the event mappers and event builders for tests. `@types/aws-lambda` is a peer dependency                                                                                                                                                                                                                | M    | done   |
| `runtime-cloudflare` | Workers `fetch` for HTTP (streaming bodies), Cron Triggers for scheduled tasks, Queues for messaging with dead letters (`retry`, `ack` or a dead letter queue binding) and the `retryAfter` hint of a Fault (`nodejs_compat` flag). `createWorkerQueueSender` with an envelope for the attributes and the trace context, which a Queues message cannot carry. `fromEnv` makes handlers and receivers from the bindings. Own structural types for the Workers runtime: no Cloudflare package needed                              | M    | done   |
| `otel`               | Optional bridge to the official OpenTelemetry API (`@opentelemetry/api` 1.10 or later, the only peer dependency): `registerOtel()` (the active span as the trace-context provider, the propagator's fields with `baggage` for messages, a `LoggerFactoryProvider` on the Logs API), `createOtelHttpFilter()` (names the span of auto-instrumentation with the route, or starts a server span), `createOtelReceiver()` (a consumer span per message, the sender as the parent), metrics for requests, message results and health | M    | done   |

Exit criteria: **the same controller runs unchanged on Lambda and on Cloudflare Workers**. This is the proof that the
abstraction works. One shared application module runs in two e2e tests: Lambda events through the `runtime-lambda`
handlers in Node.js, and the Worker in `workerd` with `@cloudflare/vitest-plugin` (#39). A nightly test with real
deployments can come later. Met by `modules/e2e/phase1_app.ts`, `phase1_lambda_test.ts` and `worker/`: the Worker
test sends requests and messages through real queues of Miniflare, and the Worker compiles with the types of the
Workers runtime.

Lambda durable functions are not in Phase 1: they are a runtime binding of `DurableTask` in Phase 2, with Cloudflare
Workflows.

## Phase 2: new controller types

| Module     | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                | Size           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| `tasks`    | `ScheduledTask`, `TaskResult`, `AdHocCommand`, `@task`; `DurableTask` + `DurableExecutionContext{ step, logger }` (replay-safe steps)                                                                                                                                                                                                                                                                                                                  | S core         |
| `mcp-api`  | interfaces done (wire types, requests, results, controller interfaces, definitions, URI templates, header values). Next: the endpoint in a new `mcp-controller` (Components, like `http-controller` and `messages-controller`): stateless Streamable HTTP on `createHttpHandler`, `@mcpTool/@mcpResource/@mcpPrompt`, MCP filter chain, RFC 9728 protected-resource document, Ajv schema validator                                                     | L (~1.6k left) |
| `json-rpc` | JSON-RPC 2.0 mapping for EIP Messaging RPC: request ↔ `RPCMessage` (`method` → `procedure`, `params` → `parameters`, `id` → `correlationId`), `RPCResultMessage`/`ExceptionMessage` → response, `exceptionType` → error code (Fault → -32603), a request without `id` gets no reply, batches. An HTTP endpoint on `http-controller` that calls an `RPCReceiver`, and a codec to carry JSON-RPC over a message channel (reply queue as `returnAddress`) | S–M            |

The MCP endpoint goes in `mcp-controller`, so `mcp-api` stays a protocol model: `mcp-controller` depends on `mcp-api`,
`http-api` and `http-controller`. Each runtime binding of durable tasks (Lambda durable functions, Cloudflare
Workflows, Temporal) is size M.

`json-rpc` needs `http-controller`, `messages-api` and `messages-controller`, so it is a component. `mcp-api` keeps its own JSON-RPC types, because MCP defines its
own part of JSON-RPC (error codes, `_meta`), so it does not use `json-rpc`.

The principal of the MCP endpoint follows the MCP authorization specification, where an HTTP MCP server is an
OAuth 2.1 resource server:

- The Streamable HTTP endpoint runs on `createHttpHandler`, so the principal comes from its `parsePrincipal`. The
  endpoint copies `request.principal` to the MCP request; MCP has no principal hook of its own. A stdio endpoint takes
  a `principal` option (a value, or an async function), because its credentials come from the environment.
- A `401` has `WWW-Authenticate: Bearer resource_metadata="…"` with the URL of the RFC 9728 protected-resource
  document. A helper makes this response for the `onRefused` of the login policy filter.
- The token must be for this server (the audience, with RFC 8707 resource indicators). The verify step checks it,
  before the mapper; the endpoint documentation says so.
- A tool, resource or prompt definition declares its required scopes (`scopes: ['orders.read']`). The endpoint checks
  them against the roles of the principal before it calls the controller, and answers `403` with
  `WWW-Authenticate: Bearer error="insufficient_scope", scope="…"`, so the client can ask for more scope. `tools/list`
  (and the lists of resources and prompts) shows only what the principal may call.
- No token passthrough: a controller does not send the token of the client to an upstream API. It uses token exchange
  (RFC 8693), and the `actor` of the principal records the delegation.

## Phase 3: infrastructure adapters

Most of Phase 3 is capability models and the adapters that implement them for a platform (see
[module boundaries](design/module-boundaries.md#protocol-models-and-capability-models)): the model is an `-api` package
in the Models layer, and the adapter depends on it.

- `aws`: SQS sender, SNS publisher, EventBridge dispatcher, Kinesis audit sink, Secrets Manager / SSM, RDS proxy,
  `SqsPoller`.
- `single-table` (key model: `UnitItem`, `CollectionItem`, `KeyCodec`) + `dynamodb` adapter. An ordered key-value store, for
  example Durable Objects storage, is a natural second adapter. Do not expose AWS SDK types in the API.
- `http-client`: fetch-based `HttpClient`, `HttpApiTemplate`, OAuth2 grants, token cache. It uses the vocabulary of
  `http-api`, not the server request `HttpApiRequest`, so the two may need to be split first.
- `connector-postgres`, `connector-redis`.

## Phase 4: integration and long tail

- `change-tracking`: hash-based create/update/delete detection. Use WebCrypto, with no file system dependency.
- `integration`: `IntegrationTaskManager`, `SourceEndpoint`, `TargetEndpoint`, `TaskExecutionRepository` (~1.7k LOC).
  Use Temporal for dates and times.
- Other connectors on demand: mysql, ldap, smtp, sftp. Oracle comes last, because its native module does not run on
  Cloudflare Workers.
- Testing: local API Gateway / server mocks.
- `messages-api`: Routing Slip attributes ([EIP](https://www.enterpriseintegrationpatterns.com/patterns/messaging/RoutingTable.html)),
  so a message carries the list of steps it goes through.

## Keep out of core

- Organisation-specific identity: service catalogue models, deployment stage properties, named identity providers. Core
  gets the generic principal helpers from Phase 0 and a claims mapper. Each organisation adds its own mapping.
- Organisation-specific domains, API connection wiring and infrastructure-as-code wiring.
- Vendor API templates and telemetry providers for one organisation.
- Compatibility shims and debug helpers.

## Housekeeping

- Open code review findings and small items from this roadmap are tracked as
  [GitHub issues](https://github.com/catalyst-ts/catalyst-ts/issues).
- README: the root README has a getting started example, and each package has a README with an example.
  `npm run check:readmes` type checks and runs them, also in CI.
- Publishing: the release workflow publishes each version, with npm trusted publishing (see
  [RELEASING.md](RELEASING.md)). 0.7.0 is the latest release.
