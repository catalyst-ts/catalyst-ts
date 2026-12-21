# Changelog

All notable changes to the `@catalyst-ts/*` packages are documented in this file. All packages have the same version.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Before 1.0.0, a breaking change increases the minor
version. Breaking changes start with **Breaking:**.

## [Unreleased]

## [0.7.1] - 2026-12-21

### Added

- logger: a new package, a console logger for `logger-api`. `registerConsoleLogger()` writes each log record as a JSON
  line (Node.js), or as an object for Lambda with the JSON log format and for Workers Logs. `omitTimeAndLevel` leaves
  out the time and the level, for a platform that adds its own. Each record has the trace context, the attributes of the
  current event, and errors with their stack and cause. Without a provider, the loggers of `logger-api` write nothing.
  The version 0.7.0 of `logger` on npm is an early build without `omitTimeAndLevel`: use 0.7.1 or later.

## [0.7.0] - 2026-12-21

### Added

- cache: `BaseObjectCache`, a base class for an `ObjectCache` on another store: the subclass gives `get`, `set` and
  `delete`, and the base class gives `getOrLoad`.
- filters: `createFilterChain()` makes a filter chain: add the filters with `use`, and end with the target with `to`,
  which returns the chain. The types follow each filter, as before. Each step returns new steps, so a kept step can
  start more than one chain.
- registry: typed keys. `defineKey<T>(name)` makes a `TypedKey<T>`: `locate(key)` returns `T` without a type argument,
  and `add(key, …)` checks that the provider makes `T`. At run time the key is the string. A call with a type that
  does not match the key is a type error.
- filters: validation with [Standard Schema](https://standardschema.dev). `validate(schema, value)` takes a schema of
  any library that implements it (Zod, Valibot, ArkType and others), returns the typed output, and throws
  `SchemaValidationError` with the issues. The package depends on no schema library: it has its own copy of the
  Standard Schema types. `issuePointer(issue)` gives the path of an issue as a JSON Pointer.
- http-controller: `createErrorFilter` sends a `SchemaValidationError` as `422 Unprocessable Content`, with an `errors`
  member: one `{ detail, pointer }` for each issue (RFC 9457). In a message receiver the error gives an Error result,
  so the message is not retried.
- async-context: `activeSignal()` gives the abort signal of the current event (`EventScope.signal`), for example for
  `fetch(url, { signal: activeSignal() })`. It aborts when the event must stop.
- http-api: `RawHttpRequest.signal`. `createHttpHandler` gives it to the event scope.
- messages-api: the `signal` option of `processBatch`. Each message gets it in its event scope, and after it aborts the
  messages that have not started are retried.
- runtime-lambda: each handler gives the event a signal that aborts `deadlineMarginMs` (default 500 ms) before the
  Lambda timeout. `deadlineSignal(context, marginMs)` makes it.
- runtime-node: the signal of a request aborts when the client goes before the response is complete (not on Bun 1.3).
- runtime-cloudflare: the signal of a request is `request.signal`, which aborts when the client goes, with the
  compatibility flag `enable_request_signal`.
- logger-api: a warning when the runtime has no async context (neither `AsyncContext` nor `AsyncLocalStorage`, for
  example Cloudflare Workers without `nodejs_compat`). Without it, the event scope was lost without a message.
- security-principal: `parseSamlPrincipal(assertion)` builds a principal from a verified SAML 2.0 assertion: the
  `NameID`, the issuer, the session times and the role attributes.
- runtime-lambda: `parseLambdaPrincipal(event)` gives the principal that API Gateway or a Function URL verified: a
  JWT or Cognito authorizer, a Lambda authorizer, an IAM caller (SigV4) or a client certificate (mutual TLS).
- runtime-cloudflare: `parseWorkerPrincipal(request)` gives the principal of a client certificate that Cloudflare
  verified, and `parseAccessPrincipal(claims)` the principal of a verified Cloudflare Access token.
- http-controller: the `parsePrincipal` of `createHttpHandler` also gets the runtime context, so it can read an
  identity that a gateway verified: `(headers, context) => …`.
- security-principal: the mappers select the ids with the options `login`, `subjectId` and `authenticationId`: the name
  of a claim (or a SAML attribute), or a function, for the claims and rules of your organization. `parseLambdaPrincipal`
  and `parseWorkerPrincipal` take them too, and `mapIds(principal, mapping)` applies them to a principal that your code
  builds. `enrichPrincipal` takes a `subjectId` option, for example to map a login to an employee number from a
  directory.
- http-controller: the `parsePrincipal` of `createHttpHandler` can be async, for example to map a login with
  `enrichPrincipal`. It runs once for each request, in its event scope and before the filter chain, so each filter sees
  the final principal. `HttpApiRequest.withPrincipal(principal)` returns a copy of a request with a principal.
- messages-api: the `resolvePrincipal` option of `processBatch` gives the principal of each message, async, in its event
  scope, before the receiver gets it. A failure is a failed message. The message handlers of `runtime-lambda` (SQS, SNS,
  EventBridge) and the `queue` handler of `runtime-cloudflare` take it too.

### Changed

- All packages: **Breaking:** a component comes from a factory function with the prefix `create`, and the factory
  returns an interface. Classes are exported only for errors, values (`HttpApiRequest`, `HttpApiResponse`, `Severity`,
  `DocumentSequence`) and base classes (`BaseObjectCache`). The type names stay, as interfaces, so type annotations do
  not change. Each function name has a prefix for its kind: `create…` makes a component, `active…` reads the current
  event, `run…` runs a function in a scope, and `add…` returns a copy with more facts. See
  `docs/design/api-style.md`. The entries below list the changes of each package.
- cache: **Breaking:** `getOrLoad` is a method of `ObjectCache`, and the function `getOrLoad(cache, key, load)` is
  removed. Use `cache.getOrLoad(key, load)`. A custom `ObjectCache` must have the method: extend `BaseObjectCache`, or
  write it. `getOrLoad` now loads each key once at a time: when concurrent calls miss the same key, they share one
  load. `new InMemoryObjectCache(options)` is now `createInMemoryObjectCache(options)`.
- filters: **Breaking:** `DefaultFilterChainBuilder`, `FilterChainBuilder` and `createFilterChainBuilder` are
  removed. Replace `new DefaultFilterChainBuilder<E, R, C>().addFilter(f).setTarget(t).build()` with
  `createFilterChain<E, R, C>().use(f).to(t)`. A chain can now have no filters, and the chain checks its target when it
  is made, not at the first `execute`. `DefaultFilterChain` is no longer exported.
- filters: **Breaking:** `phaseFilter()` is now `createPhaseFilter()`, and `registryResolver()` is now
  `createRegistryResolver()`. The classes are factory functions: `createLoggingFilter(options)`,
  `createPredicateFilter(filter, options)`, `createScopeCleanupFilter(options)`, `createContentBasedRouter(options)` and
  `createDynamicRouter(options)`. `DynamicRouter` is an interface.
- audit: **Breaking:** `new BufferedAuditor(options)` is now `createBufferedAuditor(options)`, `new
  InMemoryAuditSink()` is now `createInMemoryAuditSink()`, and `jsonLineAuditSink()` is now
  `createJsonLineAuditSink()`. `BufferedAuditor` and `InMemoryAuditSink` are interfaces.
- http-api: **Breaking:** the classes are factory functions: `createBodyParserRegistry(base)`,
  `createBodySerializerRegistry(base)`, `createRegexRouteMatcher(routes)` and `createTrieRouteMatcher(routes)`.
  `BodyParserRegistry` and `BodySerializerRegistry` are interfaces, and `BodyParserRegistry` has `mediaTypes()`, as
  `BodySerializerRegistry` has.
- http-controller: **Breaking:** `httpHandler()` is now `createHttpHandler()`. The classes are factory functions:
  `createHttpDispatcher(options)`, `createErrorFilter(options)`, `createCorsFilter(options)`,
  `createHealthFilter(options)` and `createMetadataFilter(options)`. `HttpDispatcher` is an interface.
- messages-api: **Breaking:** the classes are factory functions: `createMessageDispatcher(options)`,
  `createInMemoryChannel(name, principal, maxBufferSize, options)`, `createInMemoryChannelSender(channel)`,
  `createInMemoryTopic(name, principal)`, and `createDocumentSequenceSender(sender)` in place of
  `DocumentSequenceSender.fromMessageSender(sender)`. `MessageDispatcher.register()` is now `route()`, the same verb as
  `HttpDispatcher.route()`. `MessageDispatcher`, `InMemoryChannel`, `InMemoryTopic` and `DocumentSequenceSender` are
  interfaces. `withMessageTraceContext()` is now `addTraceContextToMessage()`.
- registry: **Breaking:** `new DefaultRegistry(options)` is now `createRegistry(options)`, and `new
  DefaultRegistryProvider()` is now `createRegistryProvider()`. They return the interfaces `Registry` and
  `RegistryProvider`. `DefaultRegistryOptions` is now `RegistryOptions`.
- stereotypes: **Breaking:** `new ComponentCatalog()` is now `createComponentCatalog()`. `ComponentCatalog` is an
  interface.
- runtime: **Breaking:** `new Environment(source)` is now `createEnvironment(source)`, `new CachedToken(load, options)`
  is now `createCachedToken(load, options)`, and `fakeEnvironment()` is now `createFakeEnvironment()`. `Environment` and
  `CachedToken` are interfaces.
- repository: **Breaking:** `new HealthCheckFilter(options)` is now `createHealthCheckFilter(options)`, `new
  InMemoryCrudRepository(idOf, entities)` is now `createInMemoryCrudRepository(idOf, entities)`, and
  `connectionTemplate()` is now `createConnectionTemplate()`.
- security-principal: **Breaking:** `new LoginPolicyFilter(options)` is now `createLoginPolicyFilter(options)`.
- logger-api: **Breaking:** `withLogAttributes()` is now `runWithLogAttributes()`, and `withActiveAttributes()`,
  `withActiveTraceContext()` and `withActiveContext()` are now `addActiveAttributes()`, `addActiveTraceContext()` and
  `addActiveContext()`.
- trace-context: **Breaking:** `TraceContextAPI.with()` is now `TraceContextAPI.run()`, the verb of the TC39
  `AsyncContext.Variable`.
- otel: **Breaking:** `otelHttpFilter()`, `otelReceiver()` and `otelTraceContextProvider()` are now
  `createOtelHttpFilter()`, `createOtelReceiver()` and `createOtelTraceContextProvider()`, and `new
  OtelLoggerFactoryProvider(options)` is now `createOtelLoggerFactoryProvider(options)`.
- runtime-lambda: **Breaking:** the handler factories have the prefix: `createLambdaHandler()`,
  `createLambdaHttpHandler()`, `createLambdaStreamingHttpHandler()`, `createLambdaSqsHandler()`,
  `createLambdaSnsHandler()`, `createLambdaEventBridgeHandler()` and `createLambdaScheduleHandler()`.
- runtime-cloudflare: **Breaking:** `workerFetchHandler()`, `workerQueueHandler()` and `workerScheduledHandler()` are
  now `createWorkerFetchHandler()`, `createWorkerQueueHandler()` and `createWorkerScheduledHandler()`, and `new
  WorkerQueueSender(producer, options)` is now `createWorkerQueueSender(producer, options)`, which returns a
  `MessageSender`.
- runtime-node: **Breaking:** `new LocalScheduler(options)` is now `createLocalScheduler(options)`. `LocalScheduler`
  is an interface.
- logger-api, registry: **Breaking:** the global APIs have the same methods as `TraceContextAPI`: `setGlobalProvider()`,
  `getProvider()` and `disable()`. `LoggingAPI.setGlobalFactoryProvider()` and `getFactoryProvider()` are now
  `setGlobalProvider()` and `getProvider()`, and `RegistryAPI.setGlobalRegistryProvider()` and
  `getGlobalRegistryProvider()` are now `setGlobalProvider()` and `getProvider()`. `setGlobalProvider()` returns
  nothing. `RegistryAPI.disable()` is new: it removes the provider and forgets the registries.
- runtime: **Breaking:** the last parameter of `runScheduledHandler()` is an options object: `{ eventId, signal }`.
  Replace `runScheduledHandler(handler, event, context, id)` with `runScheduledHandler(handler, event, context, {
  eventId: id })`.
- filters: **Breaking:** the chain no longer wraps errors. A filter, a failure handler and the caller of `execute` get
  the value that the next filter or the target threw, unchanged, so they check it as it is: replace `unwrap(error)
  instanceof NotFoundError` with `error instanceof NotFoundError`. `FilterChainError`, `FilterOperationError`,
  `TargetExecutionError` and `unwrap` are removed. `FilterChainConfigError` extends `Error`. The position of a filter
  that failed goes to the debug log of `@catalyst-ts/filters`.
- audit: `createAuditFilter` returns the new `AuditFilter` interface, which has the shape of a `Filter` of
  `@catalyst-ts/filters`. The package no longer depends on `@catalyst-ts/filters`.
- security-principal, repository, otel: `createLoginPolicyFilter`, `createHealthCheckFilter` and `createOtelHttpFilter`
  return the new interfaces `LoginPolicyFilter`, `HealthCheckFilter` and `OtelHttpFilter`, which have the shape of a
  `Filter` of `@catalyst-ts/filters`. These packages no longer depend on `@catalyst-ts/filters`.
- http-controller: the error, CORS, health and metadata filters return the new `HttpFilter<Principal, Context>`
  interface, which has the shape of a `Filter` of `@catalyst-ts/filters`. `createErrorFilter` knows a
  `SchemaValidationError` by its name and its `issues`. The package no longer depends on `@catalyst-ts/filters`.
- http-controller: **Breaking:** `HttpError` no longer extends `AuditableError` of `@catalyst-ts/audit`: it extends
  `Error`, and has `code` and `getAuditDetail()` itself, so the audit filter still records its audit detail.
  `HttpErrorOptions` extends `ErrorOptions`. Code that checks `error instanceof AuditableError` for an `HttpError` must
  check `getAuditDetail()` (or `auditDetailOf(error)`) instead. The package no longer depends on `@catalyst-ts/audit`.
- logger-api: **Breaking:** the `@catalyst-ts/logger-api/internal` subpath is removed. It was for the package itself,
  and no other package used it.
- http-controller and stereotypes: **Breaking:** controller classes become routes in `@catalyst-ts/stereotypes`, and
  `http-controller` no longer depends on `stereotypes` or `registry`. `mappedRoutes(Class, instance)` and
  `catalogRoutes(registry, options)` of `stereotypes` give generic routes (`{ pattern, metadata, handler }`), and
  `dispatcher.addRoutes(routes, { path })` takes them by their shape (`HttpRouteDefinition`). Change
  `dispatcher.addController(Class, instance)` to `dispatcher.addRoutes(mappedRoutes(Class, instance))`, and
  `addControllers(dispatcher, registry, options)` to `dispatcher.addRoutes(catalogRoutes(registry, options))`. Without
  the `event` option, `catalogRoutes` locates the instances in the active event scope, which the runtime adapters open
  for each request.
- logger-api and runtime: no `node:process` import. The diagnostics of `logger-api` read `CATALYST_LOGGER_LOG_LEVEL`
  only when the runtime has `process`, and write with `console`. `createEnvironment()` without a source has no values
  on a runtime without `process`.
- repository: `aggregateHealth` also takes named components (`aggregateHealth({ orders: ordersConnection })`), and takes
  a registry by its shape (`HealthRegistry`: `list`, `scopeOf` and `locate`). The package no longer depends on
  `@catalyst-ts/registry`. `AggregateHealthOptions` has the event type as its type parameter, without a constraint.
- security-principal: **Breaking:** the `@catalyst-ts/security-principal/filter` subpath is removed. Import
  `createLoginPolicyFilter` and `LoginPolicyFilter` from `@catalyst-ts/security-principal`. The subpath kept
  `@catalyst-ts/filters` out of the main entry point, and the package no longer depends on it.
- http-controller, registry and runtime-cloudflare: lower log levels. A client error (4xx) in the error filter is
  `debug` (was `info`), a component creation timeout is `debug` (was `warn`: the caller gets the
  `CreationTimeoutError`), and a Worker request that cannot be read is `debug` (was `warn`: the client gets 400).
  CONTRIBUTING has the rule for log levels in library code.
- security-principal: **Breaking:** `parsePrincipal` is now `parseJwtPrincipal`, and `ParsePrincipalOptions` is
  `ParseJwtPrincipalOptions`. It sets the new `authentication.issuer` from `iss` (OIDC makes `sub` unique only for one
  issuer), and reads `iat` and `exp` also as number strings. The `gty: client-credentials` rule of one identity provider
  is no longer in the default system rule: give it as `isSystem` when you need it.
- security-principal: **Breaking:** `AuthenticationMethod` is open: a known method or any other name, so
  `isSecurityPrincipal` accepts any non-empty method. `mTLS` and `ApiKey` are new known methods, and
  `KnownAuthenticationMethod` is the list of the known ones. `toLogSafePrincipal` keeps the issuer.
- security-principal: **Breaking:** `Authentication` has a required `login`: the id that the issuer gave to who logged
  in (`sub`, the SAML `NameID`, an IAM ARN, a certificate subject DN). `authentication.id` is now the id of the session
  or the credential (`jti`, `sid`, `SessionIndex`, an access key, a serial number), and `subject.id` is the id in your
  application, by default the login. The three ids are strings with no format. `isSecurityPrincipal` needs the login,
  `toLogSafePrincipal` keeps it, and `enrichPrincipal` gives the principal to `UserInfoProvider.find(id, principal)` and
  caches by issuer and subject id.
- principal-api: **Breaking:** `@catalyst-ts/security-principal` is renamed `@catalyst-ts/principal-api`, because it is
  a transport-neutral model with helpers, like `http-api`, `messages-api` and `mcp-api`. Change the imports to
  `@catalyst-ts/principal-api`. The types and functions keep their names, `SecurityPrincipal` too. The entries above
  that start with `security-principal` are about this package.
- messages-api, messages-controller: **Breaking:** `messages-api` holds only the message model: the message types and
  attributes, the results, the interfaces of senders, receivers and publishers, `DocumentSequence` and the trace context
  of a message. The implementation is in the new package `@catalyst-ts/messages-controller`: `processBatch`,
  `createMessageDispatcher`, `createInMemoryChannel`, `createInMemoryChannelSender`, `createInMemoryTopic` and
  `createDocumentSequenceSender`. Import them from `@catalyst-ts/messages-controller`.
  `RPCReceiver.toMessageReceiver(receiver, sender)` is now `createRPCMessageReceiver(receiver, sender)`, and the same
  for `createRemoteQueryMessageReceiver`, `createNotifyMessageReceiver` and `createDocumentSequenceMessageReceiver`.
  `messages-api` no longer depends on `async-context` and `logger-api`.

### Fixed

- http-api, http-controller: a request body that cannot be parsed gives `400 Bad Request`, and a body with no
  Content-Type header or with a media type that has no body parser gives `415 Unsupported Media Type`, not `500`.
  `request.body` throws the new `InvalidRequestBodyError` (with the error of the parser as its `cause`) and
  `UnsupportedMediaTypeError`, and the error filter maps them. The error filter now knows the request errors of
  `http-api` by their name and status, not by their class, so a second copy of `http-api` works.

## [0.6.0] - 2026-12-20

### Added

- async-context (new package): context variables with the shape of the TC39 `AsyncContext.Variable`
  (`createContextVariable`, `sharedContextVariable`), on `AsyncContext` or `AsyncLocalStorage`, with no error on a
  runtime without either. The event scope (`runInEventScope`, `activeEventScope`, `onEventScopeEnd`) holds the id, the
  trigger and the correlation id of each request, message and scheduled run. See `docs/design/async-context.md`.
- audit: `addAuditDetail()` adds a detail to the active audit record from anywhere in the handler, and
  `activeAuditRecord()` gives the record.
- logger-api: `withLogAttributes()` adds attributes to each record of a part of the work. `withActiveContext()` and
  `withActiveAttributes()` add the attributes of the current event.
- trace-context: `TraceContextAPI.with()` makes the trace context of the caller active.
- runtime: `runScheduledHandler()` runs a scheduled handler in an event scope.
- Bun 1.3.11 or later is supported, and CI runs the tests on it. `docs/RUNTIMES.md` gives the minimum of each runtime,
  and the cost of the async context on each (`scripts/bench-async-context.mjs`).

### Changed

- http-controller: `httpHandler` runs the chain in the event scope of the request, with its `traceparent` as the
  active trace context when no tracing library gives one.
- messages-api: `processBatch` runs each message, and its dead letter handler, in the event scope of the message, with
  the trace context of the sender as the active trace context when no tracing library gives one.
- runtime-lambda, runtime-cloudflare, runtime-node: the scheduled handlers run each run in an event scope.
- trace-context: `TraceContextAPI.active()` gives the trace context of the caller when the provider has no active
  span. So without OpenTelemetry, logs, audit records and outgoing messages keep the trace id of the caller.
- logger-api, otel: each log record gets `catalyst.event.id`, `catalyst.event.trigger` and
  `catalyst.event.correlation_id` of the current event, and the attributes of `withLogAttributes()`.
- audit: the audit filter makes the record active while the target runs. `BufferedAuditor` takes the correlation id
  of the event scope when the start has none.
- registry: `locate()` without an event uses the current event scope, and destroys the Event-scoped instances of that
  event when it ends. The resolution chain uses `async-context`, so the registry no longer imports `node:async_hooks`.

### Fixed

- runtime-node on Bun: the server reads the headers from `rawHeaders`, because Bun has no `headersDistinct` (every
  request got 400). At the shutdown timeout it destroys the open connections itself, because on Bun
  `closeAllConnections()` does not close a connection with an open request. After a 413 it closes the connection
  itself, because Bun keeps it open in spite of `Connection: close`, and would read the rest of the body as the next
  request.
- logger-api, registry, filters: the global state is on `globalThis` under a `Symbol.for` key, as in trace-context.
  Before, with two copies of a package in one application, each copy had its own state: library logs could go to the
  no-op logger, `RegistryAPI.getRegistry()` could give a second registry, and `getErrorRoute()` could give nothing.
- runtime-cloudflare: the `fromEnv` brand key is `@catalyst-ts/runtime-cloudflare.fromEnv`, as the other keys.

## [0.5.0] - 2026-12-20

### Added

- runtime-cloudflare: `WorkerQueueSender`, a `MessageSender` for a queue binding, with `delaySeconds` and batches of
  up to 100 messages. A Queues message has no attributes, so the sender puts each message in an envelope with its id,
  sent time, attributes and `propagation` carrier. `workerQueueHandler` unwraps the envelope, so replies (with
  `correlationId` and `returnAddress`) and the trace work across a queue. `envelope: false` turns it off on either
  side.
- runtime-cloudflare: `fromEnv((env) => handler)` makes a handler or a receiver from the bindings of the Worker, once
  for each `env` object. The fetch, scheduled and queue handlers accept it, so the application gets its ports as
  arguments and needs no `cloudflare:workers` import.

### Changed

- runtime-cloudflare: `workerQueueHandler` unwraps a body with a `$catalyst` field as an envelope, and handles an
  envelope that is not valid as an invalid message. Give `envelope: false` to use each body as it is.

### Fixed

- http-api: the JSON and form-urlencoded parsers now read a body that comes as bytes, as UTF-8. Before, `request.body`
  threw for each JSON or form request on Node.js (`runtime-node`) and on Workers (`runtime-cloudflare`), and for a
  base64 body on Lambda, so the request failed with `500`. Bytes that are not UTF-8 throw a `TypeError`.

## [0.4.0] - 2026-12-20

### Added

- `@catalyst-ts/runtime-cloudflare`: run an application as a Cloudflare Worker (`nodejs_compat` flag).
  `workerFetchHandler` maps each Web `Request` straight to a `RawHttpRequest` and the response back, with streaming
  bodies, a body size limit and the `cf-ray` header as the request id. `workerScheduledHandler` serves Cron Triggers.
  `workerQueueHandler` processes a queue batch with `processBatch()`, then acknowledges or retries each message; dead
  letters are retried (default), acknowledged, or sent to a dead letter queue binding. The package has its own small
  types for the Workers runtime, so it needs no Cloudflare package.
- messages-api: a Fault result can carry `retryAfter`, the seconds to wait before the next attempt:
  `MessageResult.fault(details, { retryAfter })`, or a thrown value with a `retryAfter` number. It is a hint:
  Cloudflare Queues use it, and SQS retries at the end of the visibility timeout.
- `@catalyst-ts/otel`: an optional bridge to the OpenTelemetry API, with `@opentelemetry/api` 1.10 or later as the
  only peer dependency. `registerOtel()` makes the active span the active trace context of the core, and sends the
  log records of the catalyst loggers to the Logs API. `otelHttpFilter()` names the server span of
  auto-instrumentation with the route, or starts a server span when there is none. `otelReceiver()` gives each
  message a consumer span with the sender as the parent. Metrics: `http.server.request.duration` (for its own spans),
  `messaging.process.duration` and `catalyst.health.status` (`observeHealth()`).
- trace-context: a provider can give the propagation fields of the active context with `carrier()`, for example with
  `baggage`. Outgoing messages use them in `propagation`.

### Fixed

- runtime-lambda: a dead letter that `onDeadLetter` took is removed. Before, the SQS, SNS and EventBridge handlers
  retried it, so `onDeadLetter` got it again on each delivery.

## [0.3.0] - 2026-12-19

### Added

- http-api: a response body can be a `ReadableStream<Uint8Array>`. It is sent as it comes, without a serializer and
  without `Content-Length`, as `application/octet-stream` unless you give a content type. `readResponseBody()` reads a
  stream into memory, `isResponseStream()` checks a value, and `MediaType.EventStream` is `text/event-stream`.
- http-controller: the dispatcher cancels the stream body of a `HEAD` response.
- http-api: `RawHttpHandler<Context>`, the function that each runtime adapter calls for an HTTP request.
- http-controller: `httpHandler()` makes a `RawHttpHandler` from a filter chain and a route matcher. It can build the
  application on the first request.
- runtime: `ScheduledEvent` and `ScheduledHandler`, a scheduled task that runs on each runtime.
- `@catalyst-ts/runtime-node`: `serve()` runs a `RawHttpHandler` on `node:http`, with a body size limit while it
  reads (default 4.5 MB), stream bodies, `X-Forwarded-*` headers behind a trusted proxy, and a graceful shutdown on
  `SIGTERM` and `SIGINT`. `LocalScheduler` runs scheduled tasks in development, with cron expressions in UTC
  (`parseCron`, `nextCronTime`) or intervals. `readRequestBody`, `toRawHttpRequest` and `writeRawHttpResponse` are
  the parts, for another `node:http` server. Version 0.2.0 of this package was a broken preview.
- `@catalyst-ts/runtime-lambda`: Lambda handlers. `lambdaHttpHandler` serves API Gateway REST APIs (payload 1.0),
  HTTP APIs and Function URLs (payload 2.0), and Application Load Balancers, and answers `500` with problem details
  when the handler fails. `lambdaStreamingHttpHandler` streams the response of a Function URL. `lambdaSqsHandler`
  returns partial batch failures, and processes a FIFO queue in order. `lambdaSnsHandler`, `lambdaEventBridgeHandler`
  and `lambdaScheduleHandler` serve the other triggers, and `lambdaHandler` serves a function with several triggers.
  The event mappers are exported too (`fromSqsEvent`, `toSqsBatchResponse`, `toApiGatewayV2Result`, `awsEventSource`
  and others), and `@catalyst-ts/runtime-lambda/testing` builds events for tests. `@types/aws-lambda` (8.10.92 or
  later) is an optional peer dependency, for the event types in TypeScript. Version 0.2.0 of this package was a broken
  preview, and `@catalyst-ts/aws-events` 0.2.0 is merged into it.
- The README has a dependency rule: no third-party runtime dependencies, and third-party packages only as peer
  dependencies, optional unless the package cannot run without them. `npm run check:dependencies` checks it in CI.

### Changed

- **Breaking:** http-api: `HttpResponseBody`, the type of `rawBody`, includes `ReadableStream<Uint8Array>`. Code that
  reads `rawBody` must handle a stream, or call `readResponseBody()`. `HttpResponseBytes` is the old type.

## [0.2.0] - 2026-12-19

### Added

- `@catalyst-ts/trace-context`, a package with no dependencies: the W3C trace context (`TraceContext`,
  `parseTraceparent`, `formatTraceparent`, `parseTraceContext`, `buildTraceContext`, `traceContextToHeaders`), and
  `TraceContextAPI`, a global provider of the active trace context that an OpenTelemetry bridge can set. Version 0.1.0
  of this package was a preview.
- filters: a filter can be a plain function (`FilterFn`) with the signature of `around`. `addFilter` and
  `PredicateFilter` accept both forms, and `asFilter()` gives the object form.
- filters: `phaseFilter({ before, success, failure })` makes a filter from the phase form.
- messages-api: a receiver can be a plain function (`ReceiverFn`) with the signature of `onMessage`. `register`, the
  `resolve` option, `addReceiver`, `subscribe` and `processBatch` accept both forms, and `asMessageReceiver()` gives
  the object form.
- messages-api: `BasicMessage.propagation`, a text-map carrier for the trace context and baggage.
  `withMessageTraceContext()` adds the active trace context to a message, and `traceContextOf()` reads it.
  `InMemoryChannel` and `InMemoryTopic` keep the trace context of the sender.
- logger-api: the library logger adds the active trace context to each record. `withActiveTraceContext()` does the
  same for other logger implementations.
- audit: `traceId` and `spanId` on `AuditStart`, filled from the active trace context.
- http-controller: `ErrorFilter` adds a `traceId` extension to problem details.
- A README with an example for each package.

### Changed

- **Breaking:** filters: `around(event, context, next)` is the only method of a filter. Use `phaseFilter()` for
  `before`, `success` and `failure`. A `failure` handler now gets only the errors of the rest of the chain.
- **Breaking:** filters: a filter can call `next` once, and not after it ended. An error of the filter's own code
  becomes a `FilterOperationError` ("Filter N failed"). An error that only passes through `next` does not change.
- **Breaking:** filters: `PredicateFilter` takes one `when` predicate.
- **Breaking:** http-api: a response with a `traceContext` sends a `traceresponse` header, not `traceparent` and
  `tracestate`.
- **Breaking:** http-api: `buildTraceContext()` sets the trace flags to `00` (not sampled) unless the caller gives
  them.
- http-api: `TraceContext` and the W3C functions moved to `@catalyst-ts/trace-context`. http-api exports them as
  before.

### Removed

- **Breaking:** filters: the `FilterPhase` type and `FilterChainError.phase`.
- **Breaking:** logger-api: `setSpanContext()` and `clearSpanContext()`. Use a trace-context provider.

### Fixed

- logger-api: a shared library logger no longer adds the span context of one request to the log records of other
  requests.
- repository: the `contains` filter of `InMemoryCrudRepository` matches only string, number and boolean fields.

## [0.1.0] - 2026-12-19

### Added

- `@catalyst-ts/audit`: audit records for requests and messages: auditor, buffered sink, audit filter, auditable
  errors.
- `@catalyst-ts/cache`: object cache interface and an in-memory cache with TTL.
- `@catalyst-ts/filters`: type-safe filter chains and routers.
- `@catalyst-ts/http-api`: HTTP request and response model, routing and content negotiation.
- `@catalyst-ts/http-controller`: HTTP controllers: route dispatcher, RFC 9457 problem details, error, CORS, health
  and metadata filters.
- `@catalyst-ts/logger-api`: logging API with a no-op default provider.
- `@catalyst-ts/mcp-api`: Model Context Protocol (MCP) types, controller interfaces and helpers.
- `@catalyst-ts/messages-api`: messaging types that follow Enterprise Integration Patterns: commands, events,
  documents, request-reply and sequences.
- `@catalyst-ts/registry`: dependency injection registry with scopes and decorators.
- `@catalyst-ts/repository`: connection templates, health checks, SQL and CRUD repository interfaces.
- `@catalyst-ts/runtime`: startup, typed configuration, environment getters and lazy tokens.
- `@catalyst-ts/security-principal`: security principal, identity and authentication types.
- `@catalyst-ts/stereotypes`: component stereotype decorators and component catalog.

[unreleased]: https://github.com/catalyst-ts/catalyst-ts/compare/v0.7.1...HEAD
[0.7.1]: https://github.com/catalyst-ts/catalyst-ts/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/catalyst-ts/catalyst-ts/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/catalyst-ts/catalyst-ts/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/catalyst-ts/catalyst-ts/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/catalyst-ts/catalyst-ts/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/catalyst-ts/catalyst-ts/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/catalyst-ts/catalyst-ts/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/catalyst-ts/catalyst-ts/releases/tag/v0.1.0
