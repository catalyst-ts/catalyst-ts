# Design note: how the API makes things

Status: accepted (option A). It is implemented one package at a time, for 0.7.0.

## Problem

The packages make objects in two ways, with no rule for which one to use:

```ts
const dispatcher = new HttpDispatcher().route('GET', '/orders/{id}', handler)
const chain = filterChain<HttpApiRequest, HttpApiResponse>()
  .use(new ErrorFilter())
  .use(createAuditFilter({ auditor, describe }))
  .use(otelHttpFilter())
  .to((request) => dispatcher.dispatch(request))
```

- Filters are made with `new` (`ErrorFilter`, `CorsFilter`, `LoggingFilter`, …), with a `create` function
  (`createAuditFilter`), or with a function without a prefix (`otelHttpFilter`, `phaseFilter`).
- Dispatchers, routers, caches, sinks and senders are classes. The entry points (`serve`, `httpHandler`,
  `startup`, `lambdaHandler`) and the newest APIs (`filterChain`, `sharedContextVariable`) are functions.
- Some function names start with `create` (`createAuditFilter`, `createContextVariable`), and others do not.
- The two dispatchers use different verbs for one act: `HttpDispatcher.route()` and `MessageDispatcher.register()`.

So each new package chooses again, and users must remember which style each package uses.

## Options

- **A. Factory functions for components.** A thing that users configure and plug in comes from a function. Classes
  are only for errors, values and base classes to extend.
- **B. Classes for objects with state.** `new` for objects with state and methods; functions only where typing or
  composition needs them. "Has state" is not a clear test, so the rule breaks again.
- **C. No change**, only documentation.

## Decision: A

### The rules

1. **A component comes from a factory function.** A component is a thing that users configure and plug in: a filter, a
   dispatcher, a router, a cache, a sink, a sender, a scheduler, a provider, a registry, an entry point.
   - The name is the noun in lowerCamelCase, with no `create` or `new` prefix: `errorFilter()`, `httpDispatcher()`,
     `inMemoryObjectCache()`.
   - The options are one object, the last parameter.
   - The function returns an **interface**, not a class. When the component has more than a framework interface
     (`Filter`, `ObjectCache`, `MessageSender`, …), the package exports an interface with the PascalCase noun, for
     example `HttpDispatcher`. So type annotations stay the same, and the implementation can change without a
     breaking change. Users can also implement the interface in a test.
   - The class that implements it is not exported.
2. **A class is exported only when users need the class itself:**
   - **errors**, because code checks them with `instanceof` (`HttpError`, `AuditableError`, `FilterChainError`, …);
   - **values**, which are data with methods, and can be made from data (`HttpApiRequest`, `HttpApiResponse`,
     `Severity`, `DocumentSequence`);
   - **base classes** that users extend (`BaseObjectCache`).
3. **Fluent methods** return the same object when the step does not change a type (`dispatcher.route(...)`), and new
   steps when it does (`filterChain().use(...)`).
4. **One verb for one act.** Both dispatchers add a route with `route()`.
5. **Decorators** keep their PascalCase names (`@Component`, `@Controller`), as TypeScript decorators usually have.

### Why

- A factory that returns an interface hides the implementation: a filter can be a closure or a class, and users do
  not see the difference. This is the same contract as `FilterFn`.
- It is the style of the entry points and of the newest APIs (`filterChain`, `serve`, `httpHandler`, `startup`).
- An interface can be implemented in a test without a cast. A class with `#private` fields cannot.

## The changes

All are breaking, in 0.7.0. In each row, the factory takes the arguments of the old constructor.

| Package            | Before                                                       | After                                                                  |
| ------------------ | ------------------------------------------------------------ | ---------------------------------------------------------------------- |
| async-context      | `createContextVariable()`                                    | `contextVariable()`                                                    |
| audit              | `createAuditFilter(options)`                                 | `auditFilter(options)`                                                 |
| audit              | `new BufferedAuditor(sink, options)`                         | `bufferedAuditor(sink, options)`, interface `BufferedAuditor`          |
| audit              | `new InMemoryAuditSink()`                                    | `inMemoryAuditSink()`, interface `InMemoryAuditSink`                   |
| cache              | `new InMemoryObjectCache(options)`                           | `inMemoryObjectCache(options)`, interface `InMemoryObjectCache`        |
| filters            | `new DefaultFilterChain(...)`                                | not exported: use `filterChain()`                                      |
| filters            | `new LoggingFilter(options)`                                 | `loggingFilter(options)`                                               |
| filters            | `new PredicateFilter(options)`                               | `predicateFilter(options)`                                             |
| filters            | `new ScopeCleanupFilter(options)`                            | `scopeCleanupFilter(options)`                                          |
| filters            | `new ContentBasedRouter(options)`                            | `contentBasedRouter(options)`                                          |
| filters            | `new DynamicRouter(options)`                                 | `dynamicRouter(options)`, interface `DynamicRouter`                    |
| http-api           | `new BodyParserRegistry(base)`                               | `bodyParserRegistry(base)`, interface `BodyParserRegistry`             |
| http-api           | `new BodySerializerRegistry(base)`                           | `bodySerializerRegistry(base)`, interface `BodySerializerRegistry`     |
| http-api           | `new RegexRouteMatcher(routes)`                              | `regexRouteMatcher(routes)`                                            |
| http-api           | `new TrieRouteMatcher(routes)`                               | `trieRouteMatcher(routes)`                                             |
| http-controller    | `new HttpDispatcher(options)`                                | `httpDispatcher(options)`, interface `HttpDispatcher`                  |
| http-controller    | `new ErrorFilter(options)`                                   | `errorFilter(options)`                                                 |
| http-controller    | `new CorsFilter(options)`                                    | `corsFilter(options)`                                                  |
| http-controller    | `new HealthFilter(options)`                                  | `healthFilter(options)`                                                |
| http-controller    | `new MetadataFilter(options)`                                | `metadataFilter(options)`                                              |
| logger-api         | `new NoopLoggerFactoryProvider()` and the other noops        | `noopLoggerFactoryProvider()`, `noopLoggerFactory()`, `noopLogger()`   |
| messages-api       | `new MessageDispatcher(options)`, `register()`               | `messageDispatcher(options)`, `route()`, interface `MessageDispatcher` |
| messages-api       | `new InMemoryChannel(...)`, `new InMemoryChannelSender(...)` | `inMemoryChannel(...)`, `inMemoryChannelSender(...)`, interfaces       |
| messages-api       | `new InMemoryTopic(...)`                                     | `inMemoryTopic(...)`, interface `InMemoryTopic`                        |
| messages-api       | `new DocumentSequenceSender(...)`                            | `documentSequenceSender(...)`, interface `DocumentSequenceSender`      |
| otel               | `new OtelLoggerFactoryProvider(options)`                     | `otelLoggerFactoryProvider(options)`                                   |
| registry           | `new DefaultRegistry(...)`                                   | `componentRegistry(...)` (the name `registry` is a decorator)          |
| registry           | `new DefaultRegistryProvider()`                              | `registryProvider()`                                                   |
| repository         | `new HealthCheckFilter(options)`                             | `healthCheckFilter(options)`                                           |
| repository         | `new InMemoryCrudRepository(...)`                            | `inMemoryCrudRepository(...)`, interface `InMemoryCrudRepository`      |
| runtime            | `new Environment(source)`                                    | `environment(source)`, interface `Environment`                         |
| runtime            | `new CachedToken(load, options)`                             | `cachedToken(load, options)`, interface `CachedToken`                  |
| runtime-cloudflare | `new WorkerQueueSender(...)`                                 | `workerQueueSender(...)`                                               |
| runtime-node       | `new LocalScheduler(...)`                                    | `localScheduler(...)`, interface `LocalScheduler`                      |
| security-principal | `new LoginPolicyFilter(options)`                             | `loginPolicyFilter(options)`                                           |
| stereotypes        | `new ComponentCatalog()`                                     | `componentCatalog()`, interface `ComponentCatalog`                     |

They stay classes: the errors, `HttpApiRequest`, `HttpApiResponse`, `Severity`, `DocumentSequence` and
`BaseObjectCache`.

When the work shows that a row needs a different form, the row changes here in the same commit.
