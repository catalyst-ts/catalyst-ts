# Roadmap

Status: draft, December 2026.

## Where we are

catalyst has the bottom-layer primitives: `registry`, `stereotypes`, `filters`, `http-api` (request/response/routes),
`messages-api` and `security-principal`. It has **no runtime layer, no controller wiring, no config/startup and no
connection layer**, so a catalyst app cannot run anywhere yet.

catalyst should have three layers:

1. **core**: abstract controllers and services. No cloud SDKs.
2. **event rules**: for example SQS partial-batch failure, SNS/EventBridge payloads and API Gateway parsing. These are
   JSON types only, with no Lambda or ECS dependency.
3. **runtime binding**: Lambda, ECS/server. They only connect (2) to a runtime.

## Phase 0: finish the core (small modules, everything depends on them)

| Module                           | Content                                                                                                                                                        | Size |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| registry + stereotypes (changes) | `has`/`list`/metadata, creation watchdog, `{ override }`, stereotype → registry bridge with scope, `ScopeCleanupFilter`                                        | S    |
| `filters` (changes)              | short-circuit from `before`, `PredicateFilter`, `unwrap()` for chain errors                                                                                    | S    |
| `logger-api` (changes)           | lazy library logger; use it in the registry, filters and `LoggingFilter`                                                                                       | S    |
| `runtime`                        | `startup()` (deferred-once init), `Config`, typed env getters, `AsyncToken`/`CachedToken` for lazy secrets                                                     | S    |
| `http-controller`                | dispatcher (`@Controller` + `@mapping` → route matcher → method, 404/405 + `Allow`), RFC 9457 error model, error/CORS/health/metadata filters, versioning      | M    |
| `messages-api` (changes)         | result semantics (Fault=retry, Error=DLQ, Skipped=ack), channel → receiver dispatcher, exception replies to `returnAddress`, typed sender options, `Publisher` | M    |
| `cache`                          | `ObjectCache<T>` (get/set/delete), `InMemoryObjectCache` with TTL                                                                                              | S    |
| `repository`                     | `ConnectionTemplate<C>` (lazy init, execute), `HealthCheckable`, `Cleanable`, `SqlTemplate`, `CrudRepository<T, ID>`, `aggregateHealth(registry)`              | S–M  |
| `audit`                          | `Auditor`, `AuditEntry`, `BufferedAuditor`, `AuditSink`, `createAuditFilter()`. Use generic resource attributes                                                | M    |

Exit criteria: an HTTP controller and a message receiver run end to end against `InMemoryChannel` and a plain
`Request → Response` function, in tests only.

## Phase 1: runtime adapters (unlocks the most)

| Module           | Content                                                                                     | Size |
| ---------------- | ------------------------------------------------------------------------------------------- | ---- |
| `aws-events`     | event → message/request mappers for API Gateway, SQS (with `BatchResult`), SNS, EventBridge | M    |
| `runtime-lambda` | `lambdaHandler(...)` for HTTP, SQS, SNS, EventBridge, schedule and durable                  | M    |
| `runtime-deno`   | `Deno.serve` for HTTP, `Deno.cron` for scheduled tasks, Deno KV queues for messaging        | M    |

Exit criteria: **the same controller runs unchanged on Lambda and on Deno**. This is the proof that the abstraction
works.

## Phase 2: new controller types

| Module    | Content                                                                                                                                                | Size      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| `tasks`   | `ScheduledTask`, `TaskResult`, `AdHocCommand`, `@task`; `DurableTask` + `DurableExecutionContext{ step, logger }` (replay-safe steps)                  | S core    |
| `mcp-api` | stateless Streamable-HTTP MCP endpoint, `@mcpTool/@mcpResource/@mcpPrompt`, JSON-RPC, RFC 9728 protected-resource document, pluggable schema validator | L (~2.3k) |

`mcp-api` needs only `http-api` and `http-controller`, so it can start in parallel with Phase 1. Each runtime binding of
durable tasks (Lambda durable, Temporal, Deno KV) is size M.

## Phase 3: infrastructure adapters

- `aws`: SQS sender, SNS publisher, EventBridge dispatcher, Kinesis audit sink, Secrets Manager / SSM, RDS proxy,
  `SqsPoller`.
- `single-table` (key model: `UnitItem`, `CollectionItem`, `KeyCodec`) + `dynamodb` adapter. Deno KV is a natural second
  adapter. Do not expose AWS SDK types in the API.
- `http-client`: fetch-based `HttpClient`, `HttpApiTemplate`, OAuth2 grants, token cache.
- `connector-postgres`, `connector-redis`.

## Phase 4: integration and long tail

- `change-tracking`: hash-based create/update/delete detection. Use WebCrypto, with no file system dependency.
- `integration`: `IntegrationTaskManager`, `SourceEndpoint`, `TargetEndpoint`, `TaskExecutionRepository` (~1.7k LOC).
  Use Temporal for dates and times.
- Other connectors on demand: mysql, ldap, smtp, sftp. Oracle comes last, because the native module may not work well
  under Deno.
- Testing: local API Gateway / server mocks.

## Keep out of core

- Organisation-specific identity: service catalogue models, deployment stage properties, named identity providers. Core
  gets a generic claims mapper. Each organisation adds its own mapping.
- Organisation-specific domains, API connection wiring and infrastructure-as-code wiring.
- Vendor API templates and telemetry providers for one organisation.
- Compatibility shims and debug helpers.

## Housekeeping

- Lint: 492 problems from before this work (240 `no-explicit-any`, 154 `require-await`, 56 unversioned `jsr:` import
  prefixes in tests). Fix them, then add `deno lint` to CI.
- Open items from `CODE_REVIEW.md`: #5, #7, #12, #14–#25.
- README: getting started, one example for each module.
- JSR publishing: register the `@catalyst` scope.
