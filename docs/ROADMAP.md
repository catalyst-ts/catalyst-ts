# Roadmap

Status: draft, December 2026.

## Platform

- **Runtimes:** Node.js LTS is the main target (it is also the Lambda runtime). Cloudflare Workers is the second
  target. Bun runs the Node.js build. Deno is no longer a target: the Deno team joined Cloudflare on 9 October 2026,
  and Deno runtime development stops after about one more year of bug-fix and security releases.
- **Toolchain:** npm workspaces, TypeScript (`tsc -b`), Vitest, Biome. The source uses only erasable TypeScript syntax,
  so Node.js type stripping can run it directly.
- **Registry:** npm, as `@catalyst-ts/*`. JSR can be added later as a second registry.

## Where we are

catalyst has the bottom-layer primitives: `registry`, `stereotypes`, `filters`, `http-api` (request/response/routes),
`messages-api` and `security-principal`. It has **no runtime layer, no controller wiring, no config/startup and no
connection layer**, so a catalyst app cannot run anywhere yet.

catalyst should have three layers:

1. **core**: abstract controllers and services. No cloud SDKs.
2. **event rules**: for example SQS partial-batch failure, SNS/EventBridge payloads and API Gateway parsing. These are
   JSON types only, with no Lambda or ECS dependency.
3. **runtime binding**: Lambda, Node.js server, Cloudflare Workers. They only connect (2) to a runtime.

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

| Module               | Content                                                                                                  | Size |
| -------------------- | -------------------------------------------------------------------------------------------------------- | ---- |
| `aws-events`         | event → message/request mappers for API Gateway, SQS (with `BatchResult`), SNS, EventBridge              | M    |
| `runtime-lambda`     | `lambdaHandler(...)` for HTTP, SQS, SNS, EventBridge, schedule and durable                               | M    |
| `runtime-node`       | HTTP server on `Request → Response` (`node:http`), graceful shutdown, a local scheduler for development  | S    |
| `runtime-cloudflare` | Workers `fetch` for HTTP, Cron Triggers for scheduled tasks, Queues for messaging (`nodejs_compat` flag) | M    |

Exit criteria: **the same controller runs unchanged on Lambda and on Cloudflare Workers**. This is the proof that the
abstraction works.

## Phase 2: new controller types

| Module    | Content                                                                                                                                                | Size      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| `tasks`   | `ScheduledTask`, `TaskResult`, `AdHocCommand`, `@task`; `DurableTask` + `DurableExecutionContext{ step, logger }` (replay-safe steps)                  | S core    |
| `mcp-api` | stateless Streamable-HTTP MCP endpoint, `@mcpTool/@mcpResource/@mcpPrompt`, JSON-RPC, RFC 9728 protected-resource document, pluggable schema validator | L (~2.3k) |

`mcp-api` needs only `http-api` and `http-controller`, so it can start in parallel with Phase 1. Each runtime binding of
durable tasks (Lambda durable functions, Cloudflare Workflows, Temporal) is size M.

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
  gets a generic claims mapper. Each organisation adds its own mapping.
- Organisation-specific domains, API connection wiring and infrastructure-as-code wiring.
- Vendor API templates and telemetry providers for one organisation.
- Compatibility shims and debug helpers.

## Housekeeping

- Lint: the Biome linter is off. Turn it on, fix the findings (most are `any` and `async` functions without `await`),
  then add it to CI.
- Open findings from the code review are tracked as [GitHub issues](https://github.com/catalyst-ts/catalyst-ts/issues).
- README: getting started, one example for each module.
- Publishing: publish 0.1.0 under the `@catalyst-ts` npm scope, then set up trusted publishing from GitHub Actions.
