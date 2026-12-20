# Design note: how the API makes things

Status: implemented (option A, with the `create…` prefix), not released yet. It comes in 0.7.0.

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
   dispatcher, a router, a cache, a sink, a sender, a scheduler, a provider, a registry, an entry-point handler.
   - The name is `create` and the noun: `createErrorFilter()`, `createHttpDispatcher()`,
     `createInMemoryObjectCache()`, `createLambdaHandler()`. The prefix says that each call makes a new instance, and
     not that it gives a shared one (such as `defaultComponentCatalog`). It leaves the noun free for a variable
     (`const errorFilter = createErrorFilter()`), and it is the convention of Node.js (`createServer()`) and Vue
     (`createApp()`). The first version of this note had no prefix; we changed it before the release.
   - The options are one object, the last parameter.
   - The function returns an **interface**, not a class. When the component has more than a framework interface
     (`Filter`, `ObjectCache`, `MessageSender`, …), the package exports an interface with the PascalCase noun, for
     example `HttpDispatcher`. So type annotations stay the same, and the implementation can change without a
     breaking change. Users can also implement the interface in a test.
   - The class that implements it is not exported.
2. **A class is exported only when users need the class itself:**
   - **errors**, because code checks them with `instanceof` (`HttpError`, `AuditableError`, `FilterChainConfigError`, …);
   - **values**, which are data with methods, and can be made from data (`HttpApiRequest`, `HttpApiResponse`,
     `Severity`, `DocumentSequence`);
   - **base classes** that users extend (`BaseObjectCache`).
3. **Fluent methods** return the same object when the step does not change a type (`dispatcher.route(...)`), and new
   steps when it does (`createFilterChain().use(...)`).
4. **One verb for one act.** Both dispatchers add a route with `route()`.
5. **Decorators** keep their PascalCase names (`@Component`, `@Controller`), as TypeScript decorators usually have.

### Names

A prefix tells what kind of function it is:

| Prefix                          | Kind                                                                                 | Examples                                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `create…()`                     | A factory: makes a new component or handler. It can be called anywhere.              | `createErrorFilter()`, `createHttpDispatcher()`, `createLambdaHandler()`                                                |
| `define…()`                     | Declares a typed value or metadata once, usually at module level.                    | `defineKey()`, `defineConfig()`, `defineComponent()`                                                                    |
| `active…()`                     | Reads the async context of the current event. It gives a value only inside an event. | `activeEventScope()`, `activeAuditRecord()`, `TraceContextAPI.active()`                                                 |
| `run…(value, fn)`               | Runs `fn` in a scope that holds the value, and returns the result of `fn`.           | `runInEventScope()`, `runWithAuditRecord()`, `runWithLogAttributes()`, `TraceContextAPI.run()`, `ContextVariable.run()` |
| `add…(value)`                   | Returns a copy of the value with more facts, often from the active context.          | `addActiveAttributes()`, `addActiveTraceContext()`, `addTraceContextToMessage()`                                        |
| `as…`, `from…`, `to…`, `parse…` | Converts a value.                                                                    | `asFilter()`, `fromSqsEvent()`, `toResponse()`, `parseTraceparent()`                                                    |
| a verb                          | Does an action.                                                                      | `serve()`, `processBatch()`, `registerOtel()`, `startup()`                                                              |
| `value.with…(…)`                | A method of a value: returns a copy with one field changed.                          | `request.withRoute(match)`                                                                                              |

Small values keep a plain name: `shortCircuit()`, `constantToken()`, `serviceInfo()`, `problemResponse()`, and the
test events of `runtime-lambda`. `sharedContextVariable(name)` also keeps its name: it gives the shared variable of
the name, which is not always a new one.

We do not use the `use…` prefix of Vue composables and React hooks. There it means that the function connects to an
implicit context (the current component) and must be called in a certain place. Our factories have no implicit
context, and `use` is the method that adds a filter to a chain. Vue itself uses `create…` for factories (`createApp()`)
and `use…` for composables; our `create…` and `active…` are the same pair: the `active…` functions are the ones that
depend on where they are called.

`run` is the verb of the TC39 `AsyncContext.Variable` (`variable.run(value, fn)`). OpenTelemetry uses
`context.with(context, fn)` for the same thing; we keep `with` for value methods only.

### Why

- A factory that returns an interface hides the implementation: a filter can be a closure or a class, and users do
  not see the difference. This is the same contract as `FilterFn`.
- All factories have one form, whether the old API was a class or a function.
- An interface can be implemented in a test without a cast. A class with `#private` fields cannot.

## The changes

All are breaking, in 0.7.0. In each row, the factory takes the arguments of the old constructor.

| Package            | Before                                                       | After                                                                                             |
| ------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| async-context      | `createContextVariable()`                                    | `createContextVariable()` (no change)                                                             |
| audit              | `createAuditFilter(options)`                                 | `createAuditFilter(options)` (no change)                                                          |
| audit              | `new BufferedAuditor(options)`                               | `createBufferedAuditor(options)`, interface `BufferedAuditor`                                     |
| audit              | `new InMemoryAuditSink()`                                    | `createInMemoryAuditSink()`, interface `InMemoryAuditSink`                                        |
| cache              | `new InMemoryObjectCache(options)`                           | `createInMemoryObjectCache(options)`, interface `InMemoryObjectCache`                             |
| filters            | `new DefaultFilterChain(...)`                                | not exported: use `createFilterChain()`                                                           |
| filters            | `new LoggingFilter(options)`                                 | `createLoggingFilter(options)`                                                                    |
| filters            | `new PredicateFilter(filter, options)`                       | `createPredicateFilter(filter, options)`                                                          |
| filters            | `new ScopeCleanupFilter(options)`                            | `createScopeCleanupFilter(options)`                                                               |
| filters            | `new ContentBasedRouter(options)`                            | `createContentBasedRouter(options)`                                                               |
| filters            | `new DynamicRouter(options)`                                 | `createDynamicRouter(options)`, interface `DynamicRouter`                                         |
| http-api           | `new BodyParserRegistry(base)`                               | `createBodyParserRegistry(base)`, interface `BodyParserRegistry`                                  |
| http-api           | `new BodySerializerRegistry(base)`                           | `createBodySerializerRegistry(base)`, interface `BodySerializerRegistry`                          |
| http-api           | `new RegexRouteMatcher(routes)`                              | `createRegexRouteMatcher(routes)`                                                                 |
| http-api           | `new TrieRouteMatcher(routes)`                               | `createTrieRouteMatcher(routes)`                                                                  |
| http-controller    | `new HttpDispatcher(options)`                                | `createHttpDispatcher(options)`, interface `HttpDispatcher`                                       |
| http-controller    | `new ErrorFilter(options)`                                   | `createErrorFilter(options)`                                                                      |
| http-controller    | `new CorsFilter(options)`                                    | `createCorsFilter(options)`                                                                       |
| http-controller    | `new HealthFilter(options)`                                  | `createHealthFilter(options)`                                                                     |
| http-controller    | `new MetadataFilter(options)`                                | `createMetadataFilter(options)`                                                                   |
| messages-api       | `new MessageDispatcher(options)`, `register()`               | `createMessageDispatcher(options)`, `createRoute()`, interface `MessageDispatcher`                |
| messages-api       | `new InMemoryChannel(...)`, `new InMemoryChannelSender(...)` | `createInMemoryChannel(...)`, interface `InMemoryChannel`; `createInMemoryChannelSender(channel)` |
| messages-api       | `new InMemoryTopic(...)`                                     | `createInMemoryTopic(...)`, interface `InMemoryTopic`                                             |
| messages-api       | `DocumentSequenceSender.fromMessageSender(sender)`           | `createDocumentSequenceSender(sender)`, interface `DocumentSequenceSender`                        |
| otel               | `new OtelLoggerFactoryProvider(options)`                     | `createOtelLoggerFactoryProvider(options)`                                                        |
| registry           | `new DefaultRegistry(options)`                               | `createRegistry(options)`                                                                         |
| registry           | `new DefaultRegistryProvider()`                              | `createRegistryProvider()`                                                                        |
| repository         | `new HealthCheckFilter(options)`                             | `createHealthCheckFilter(options)`                                                                |
| repository         | `new InMemoryCrudRepository(idOf, entities)`                 | `createInMemoryCrudRepository(idOf, entities)`, type `InMemoryCrudRepository`                     |
| runtime            | `new Environment(source)`                                    | `createEnvironment(source)`, interface `Environment`                                              |
| runtime            | `new CachedToken(load, options)`                             | `createCachedToken(load, options)`, interface `CachedToken`                                       |
| runtime-cloudflare | `new WorkerQueueSender(...)`                                 | `createWorkerQueueSender(...)`                                                                    |
| runtime-node       | `new LocalScheduler(...)`                                    | `createLocalScheduler(...)`, interface `LocalScheduler`                                           |
| security-principal | `new LoginPolicyFilter(options)`                             | `createLoginPolicyFilter(options)`                                                                |
| stereotypes        | `new ComponentCatalog()`                                     | `createComponentCatalog()`, interface `ComponentCatalog`                                          |

The functions that were factories already get the prefix too: `createPhaseFilter()`, `createRegistryResolver()`,
`createJsonLineAuditSink()`, `createConnectionTemplate()`, `createFakeEnvironment()`, `createHttpHandler()`, the
`createOtel…()` functions, the `createLambda…Handler()` functions and the `createWorker…Handler()` functions.

They stay classes: the errors, `HttpApiRequest`, `HttpApiResponse`, `Severity`, `DocumentSequence` and
`BaseObjectCache`.

## Notes from the work

- `logger-api` had no change: its no-op classes were never exported.
- `BodyParserRegistry` got `mediaTypes()`, as `BodySerializerRegistry` has, so a registry can copy another one through
  the interface.
- A factory whose component has nothing more than a framework interface returns that interface: the filters return
  `Filter`, `createContentBasedRouter` returns `ExecuteTarget`, the senders return `MessageSender`, and the route matchers
  return `RouteMatcher`.
- `Registry.locate` lists the `(key, event)` form last. TypeScript infers a type parameter from the last signature of
  an overloaded function, so `createRegistryResolver(registry)` still infers the event type of the registry.
- A generic filter such as `createErrorFilter()` cannot infer its own `Principal` and `Context` from the chain, the same as
  the class could not. When the next steps need the exact request type, give it: `.use<Request, HttpApiResponse>(createErrorFilter())`.
