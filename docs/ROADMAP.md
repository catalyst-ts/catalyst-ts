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

catalyst has the core layer (Phase 0 is done): `registry`, `stereotypes`, `filters`, `logger-api`, `runtime`
(startup, config, lazy tokens), `http-api`, `http-controller`, `messages-api`, `security-principal`, `cache`,
`repository` and `audit`. A test runs an HTTP controller and message receivers end to end, in memory
(`modules/e2e`). It has **no runtime binding yet**, so a catalyst app cannot run on a platform yet: that is Phase 1.

catalyst should have three layers:

1. **core**: abstract controllers and services. No cloud SDKs.
2. **event rules**: for example SQS partial-batch failure, SNS/EventBridge payloads and API Gateway parsing. These are
   JSON types only, with no Lambda or ECS dependency.
3. **runtime binding**: Lambda, Node.js server, Cloudflare Workers. They only connect (2) to a runtime.

## Phase 0: finish the core (done)

| Module                           | Content                                                                                                                                                                                                                                                                                                                                   | Size |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| registry + stereotypes (changes) | function API first: `defineComponent(Class, options)` and `defineMapping(Class, method, pattern)` for stereotypes, the `add()` builders for the registry; the decorators only call these functions. `list`/metadata, creation watchdog, `{ override }`, stereotype → registry bridge with scope, `ScopeCleanupFilter`, `_diag` debug logs | S    |
| `filters` (changes)              | short-circuit from `before`, `PredicateFilter`, `unwrap()` for chain errors                                                                                                                                                                                                                                                               | S    |
| `logger-api` (changes)           | lazy library logger; use it in the registry, filters and `LoggingFilter`                                                                                                                                                                                                                                                                  | S    |
| `runtime`                        | `startup()` (deferred-once init), `Config`, typed env getters, `AsyncToken`/`CachedToken` for lazy secrets; a `testing` export with a fake config and fake environment for app tests                                                                                                                                                      | S    |
| `http-controller`                | dispatcher (`@Controller` + `@mapping` → route matcher → method, 404/405 + `Allow`), RFC 9457 error model, error/CORS/health/metadata filters (the CORS filter answers a preflight `OPTIONS` before the auth filter runs), versioning                                                                                                     | M    |
| `http-api` (changes)             | Trie matcher: greedy `{proxy+}` segments, specificity ranking, backtracking; `requestId`/`correlationId` on the request; private `auditDetail` on the response                                                                                                                                                                            | S–M  |
| `messages-api` (changes)         | result semantics (Fault=retry, Error=DLQ, Skipped=ack), partial-batch failure, channel → receiver dispatcher, exception replies with `correlationId` and `exceptionType`, sent to `returnAddress`, typed sender options, `Publisher` for Event Messages                                                                                   | M    |
| `security-principal` (changes)   | type guards, `IdentityType`, `ServiceInfo` (`kind:namespace/name`), log-safe principal view, `parsePrincipal` from claims, user-info enrichment with a cache, generic login-policy filter; `http-api`/`messages-api` default the principal type to `SecurityPrincipal`                                                                    | S–M  |
| `cache`                          | `ObjectCache<T>` (get/set/delete), `InMemoryObjectCache` with TTL                                                                                                                                                                                                                                                                         | S    |
| `repository`                     | `ConnectionTemplate<C>` (lazy init, execute), `HealthCheckable`, `Cleanable`, `SqlTemplate`, `CrudRepository<T, ID>`, `aggregateHealth(registry)`, a health-check filter that checks the dependencies at most once every N minutes (shared last-check state, `afterCheck` hook)                                                           | S–M  |
| `audit`                          | `Auditor`, `AuditEntry`, `BufferedAuditor`, `AuditSink`, `createAuditFilter()`, `AuditableError` (log message + audit detail in a private field that a logger cannot write). Use generic resource attributes                                                                                                                              | M    |

Exit criteria: an HTTP controller and a message receiver run end to end against `InMemoryChannel` and a plain
`Request → Response` function, in tests only. Met by `modules/e2e/phase0_test.ts`.

Status: all rows are done. Also done in Phase 0: `Registry.has`/`scopeOf`, the component catalog instance (#23), the
registry resolver and the cache warning for `DynamicRouter` (#24, #25), error routes (#2), Accept wildcards and 406
(#17), the body is parsed once (#18), the form-urlencoded parser (#19), the body size limit (#7), the
`rpc_pattern.ts` rename (#20), the unreachable `Skipped` checks (#21) and the Notify/Acknowledge rename (#22).

Notes for Phase 1:

- `processBatch()` in `messages-api` gives the ids to retry and the dead letters of a batch. `aws-events` maps it to
  the SQS `batchItemFailures` response.
- A runtime adapter builds an `HttpApiRequest` with `matchRoute: dispatcher.matchRoute`, runs the filter chain, and
  writes the `statusCode`, `headers` and `rawBody` of the response. The e2e test shows the chain order.
- `InMemoryChannel` retries a Fault up to three times and keeps the messages it could not deliver in `deadLetters`.

## Phase 1: runtime adapters (unlocks the most)

| Module               | Content                                                                                                                                                 | Size |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `aws-events`         | event → message/request mappers for API Gateway, SQS (with `BatchResult`), SNS, EventBridge                                                             | M    |
| `runtime-lambda`     | `lambdaHandler(...)` for HTTP, SQS, SNS, EventBridge, schedule and durable                                                                              | M    |
| `runtime-node`       | HTTP server on `Request → Response` (`node:http`), body size limit while reading (default 4.5 MB), graceful shutdown, a local scheduler for development | S    |
| `runtime-cloudflare` | Workers `fetch` for HTTP, Cron Triggers for scheduled tasks, Queues for messaging (`nodejs_compat` flag)                                                | M    |

Exit criteria: **the same controller runs unchanged on Lambda and on Cloudflare Workers**. This is the proof that the
abstraction works.

## Phase 2: new controller types

| Module     | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                | Size           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| `tasks`    | `ScheduledTask`, `TaskResult`, `AdHocCommand`, `@task`; `DurableTask` + `DurableExecutionContext{ step, logger }` (replay-safe steps)                                                                                                                                                                                                                                                                                                                  | S core         |
| `mcp-api`  | interfaces done (wire types, requests, results, controller interfaces, definitions, URI templates, header values). Next: stateless Streamable-HTTP endpoint, `@mcpTool/@mcpResource/@mcpPrompt`, MCP filter chain, RFC 9728 protected-resource document, Ajv schema validator                                                                                                                                                                          | L (~1.6k left) |
| `json-rpc` | JSON-RPC 2.0 mapping for EIP Messaging RPC: request ↔ `RPCMessage` (`method` → `procedure`, `params` → `parameters`, `id` → `correlationId`), `RPCResultMessage`/`ExceptionMessage` → response, `exceptionType` → error code (Fault → -32603), a request without `id` gets no reply, batches. An HTTP endpoint on `http-controller` that calls an `RPCReceiver`, and a codec to carry JSON-RPC over a message channel (reply queue as `returnAddress`) | S–M            |

The `mcp-api` endpoint needs only `http-api` and `http-controller`, so it can start in parallel with Phase 1. Each
runtime binding of durable tasks (Lambda durable functions, Cloudflare Workflows, Temporal) is size M.

`json-rpc` needs `http-controller` and `messages-api`. `mcp-api` keeps its own JSON-RPC types, because MCP defines its
own part of JSON-RPC (error codes, `_meta`), so it does not use `json-rpc`.

## Phase 3: infrastructure adapters

- `aws`: SQS sender, SNS publisher, EventBridge dispatcher, Kinesis audit sink, Secrets Manager / SSM, RDS proxy,
  `SqsPoller`.
- `single-table` (key model: `UnitItem`, `CollectionItem`, `KeyCodec`) + `dynamodb` adapter. An ordered key-value store, for
  example Durable Objects storage, is a natural second adapter. Do not expose AWS SDK types in the API.
- `http-client`: fetch-based `HttpClient`, `HttpApiTemplate`, OAuth2 grants, token cache.
- `connector-postgres`, `connector-redis`.

## Phase 4: integration and long tail

- `change-tracking`: hash-based create/update/delete detection. Use WebCrypto, with no file system dependency.
- `integration`: `IntegrationTaskManager`, `SourceEndpoint`, `TargetEndpoint`, `TaskExecutionRepository` (~1.7k LOC).
  Use Temporal for dates and times.
- Other connectors on demand: mysql, ldap, smtp, sftp. Oracle comes last, because its native module does not run on
  Cloudflare Workers.
- Testing: local API Gateway / server mocks.

## Keep out of core

- Organisation-specific identity: service catalogue models, deployment stage properties, named identity providers. Core
  gets the generic principal helpers from Phase 0 and a claims mapper. Each organisation adds its own mapping.
- Organisation-specific domains, API connection wiring and infrastructure-as-code wiring.
- Vendor API templates and telemetry providers for one organisation.
- Compatibility shims and debug helpers.

## Housekeeping

- Lint: the Biome linter is off. Turn it on, fix the findings (most are `any` and `async` functions without `await`),
  then add it to CI.
- Open code review findings and small items from this roadmap are tracked as
  [GitHub issues](https://github.com/catalyst-ts/catalyst-ts/issues).
- README: getting started, one example for each module.
- Publishing: publish 0.1.0 under the `@catalyst-ts` npm scope, then set up trusted publishing from GitHub Actions.
