# Catalyst Framework - In-Depth Code Review

## Status (December 2026)

| #   | Finding                                           | Status                                                                   |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------ |
| 1   | `InMemoryChannel.flush()` concurrent modification | Fixed. Messages queued during a flush wait for the next flush.           |
| 2   | Weak message IDs                                  | Fixed. Uses `crypto.randomUUID()`.                                       |
| 3   | `DynamicRouter` caches the default target         | Fixed. Only resolved targets are cached.                                 |
| 4   | `DynamicRouter` access resets TTL                 | Fixed. TTL counts from resolution; LRU uses Map order.                   |
| 5   | `HttpApiResponse` reassigns `readonly`            | Open.                                                                    |
| 6   | Query parameters decoded twice                    | Fixed.                                                                   |
| 7   | Routers mutate foreign errors                     | Open. Design choice: wrapping breaks `instanceof` on the original error. |
| 9   | Builder mutable after `build()`                   | Fixed. `build()` copies the filters.                                     |
| 10  | Shared `resolutionChain`                          | Fixed. Tracked per async call chain with `AsyncLocalStorage`.            |
| 11  | `isBuilderCtor` too broad                         | Fixed. Requires a `build()` method on the prototype.                     |
| 13  | JSON serializer strips whitespace in strings      | Fixed.                                                                   |
| -   | Missing router / `LoggingFilter` exports          | Fixed.                                                                   |
| -   | No CI                                             | Fixed. `.github/workflows/ci.yml` runs fmt, type check and tests.        |

Also fixed in the same pass:

- A `failure` handler that rethrows the error it got no longer stops the outer `failure` handlers.
- `DocumentSequenceReceiver` called `onSequenceEnd` on the first message, not the last.
- Concurrent `locate()` calls for the same Application/Event key now share one creation.
- An instance whose lifecycle `init()` fails is no longer cached.
- `logger-api` no longer fails at import time without env access, and `logger-api/mod.ts` type-checks.
- `messages-api/mod.ts` no longer re-exports itself.

All other findings are still open.

## Executive Summary

Catalyst is a well-architected Deno-based modular framework for building distributed, type-safe applications. The
codebase demonstrates strong software engineering principles: clean separation of concerns, extensive use of TypeScript
generics, and thoughtful API design inspired by enterprise patterns (Spring-like DI, EIP messaging, filter chains).

This review covers all 7 modules (~15,500 lines of TypeScript) and identifies **bugs**, **design concerns**, **security
considerations**, and **areas for improvement**.

---

## Critical Issues (Bugs)

### 1. `InMemoryChannel.flush()` - Concurrent Modification Bug

**File:** `modules/messages-api/in_memory_channel.ts:65-72`

```typescript
async flush(): Promise<void> {
  const items = this.messages
  for (let i: number = 0; i < items.length; i++) {
    const item = items[i]
    await this._deliverMessage(item)
    this.messages = this.messages.filter((m) => m !== item)
  }
}
```

**Problem:** `items` is assigned by reference (not a copy), so `this.messages` and `items` point to the same array
initially. After the first `this.messages = this.messages.filter(...)`, `items` still references the old array, but the
loop's `items.length` check reads from the stale reference. More critically, if `_deliverMessage` triggers a re-entrant
call to `_queueMessage` (e.g., a receiver sends a response message), the new message gets added to the old array which
is being iterated, or to the new filtered array, leading to dropped or duplicated messages.

**Fix:** Copy the array and clear it atomically:

```typescript
async flush(): Promise<void> {
  const items = [...this.messages]
  this.messages = []
  for (const item of items) {
    await this._deliverMessage(item)
  }
}
```

### 2. `InMemoryChannel._queueMessage()` - Weak Message ID Generation

**File:** `modules/messages-api/in_memory_channel.ts:50`

```typescript
messageId: String(Math.trunc(Math.random() * 100_000)),
```

**Problem:** Only 100,000 possible IDs with `Math.random()`. In batch operations, collisions are likely (birthday
problem: ~50% collision chance at ~350 messages). Message IDs should be unique for correlation and idempotency.

**Fix:** Use `crypto.randomUUID()` which Deno supports natively.

### 3. `DynamicRouter` - Cache Poisoning with Default Target

**File:** `modules/filters/dynamic_router.ts:247`

```typescript
this.setCachedTarget(route, target)
```

**Problem:** When resolution fails and falls back to `this.options.default`, the default target gets cached under that
route key. Subsequent requests for the same route will hit the cache and return the default target forever (or until TTL
expires), even if the actual target becomes available later.

**Fix:** Only cache successfully resolved targets, not fallback defaults:

```typescript
if (target !== this.options.default) {
  this.setCachedTarget(route, target)
}
```

### 4. `DynamicRouter` LRU Cache - Timestamp Mutation Breaks TTL

**File:** `modules/filters/dynamic_router.ts:193`

```typescript
// Update entry timestamp for LRU
entry.timestamp = Date.now()
```

**Problem:** In `getCachedTarget()`, the timestamp is updated on every cache hit for LRU ordering, but this also resets
the TTL clock. A frequently-accessed stale entry will never expire because each access refreshes its timestamp. LRU
eviction and TTL expiration require separate timestamps.

### 5. `HttpApiResponse` Constructor - Mutates `readonly` Properties

**File:** `modules/http-api/response.ts:215-221`

```typescript
if (this.contentType === undefined) {
  this.contentType = {
    // Reassigns a readonly property
    contentType: mediaType,
    mediaType: mediaType,
    parameters: {},
  }
}
```

**Problem:** `contentType` is declared `readonly` on the class but is reassigned in the constructor body after the
initial assignment. While this works in JavaScript at runtime (readonly is only a TypeScript compile-time check), it
violates the interface contract and could confuse consumers who expect immutability.

### 6. `parseRawHttpRequest` - Double URL Decoding

**File:** `modules/http-api/request.ts:220`

```typescript
queryParameters[name].push(decodeURIComponent(value))
```

**Problem:** `URL.searchParams.forEach()` already returns decoded values. Calling `decodeURIComponent` again
double-decodes values containing encoded characters. For example, `?q=hello%2520world` would be decoded to
`hello%20world` by URLSearchParams, then to `hello world` by the extra decode. A value of `%2B` (literal `+`) would
become `+` and then be misinterpreted.

### 7. `ContentBasedRouter` / `DynamicRouter` - Mutation of Foreign Error Objects

**File:** `modules/filters/content_based_router.ts:117-118`, `modules/filters/dynamic_router.ts:257-258`

```typescript
throw error instanceof Error
  ? Object.assign(error, { route })
  : new Error(...)
```

**Problem:** `Object.assign(error, { route })` mutates the original error object from the target, adding a `route`
property. This is a side effect that could interfere with error handling in other parts of the system that inspect the
same error object. A new error wrapping the original (via `cause`) would be cleaner.

---

## Design Concerns

### 8. Filter Chain - `error = undefined` Redundancy in Success Path

**File:** `modules/filters/filter.ts:300`

```typescript
if (error === undefined && filter.success !== undefined) {
  try {
    backward = await filter.success(events[depth], results[depth + 1], context)
    error = undefined  // Already undefined at this point
  }
```

Minor, but `error = undefined` on line 300 is dead code since the condition already guarantees `error === undefined`.

### 9. `DefaultFilterChainBuilder` - Mutable Builder After Build

**File:** `modules/filters/filter.ts:339-368`

The builder doesn't freeze after `build()`. Calling `addFilter()` or `setTarget()` after `build()` mutates the shared
`filters` array, potentially corrupting an already-built chain since `DefaultFilterChain` holds a direct reference to
the same array.

**Recommendation:** Either copy the array in `build()` or mark the builder as consumed.

### 10. `DefaultRegistry` - `resolutionChain` is Instance-Level, Not Per-Request

**File:** `modules/registry/registry.ts:78`

```typescript
private readonly resolutionChain: Set<ComponentKey> = new Set()
```

**Problem:** The circular dependency detection set is shared across all concurrent `locate()` calls. If two async
`locate()` calls run concurrently for different dependency trees, the shared `resolutionChain` could produce false
positive circular dependency errors.

**Fix:** Pass the chain as a parameter through the resolution stack, or use `AsyncLocalStorage`.

### 11. `DefaultRegistry.isBuilderCtor` - Overly Broad Detection

**File:** `modules/registry/registry.ts:450-454`

```typescript
private isBuilderCtor(provider: any): provider is new (...args: any[]) => ComponentBuilder<any> {
  return typeof provider === 'function' && 'prototype' in provider
}
```

**Problem:** Every regular function and arrow function in JavaScript has a `prototype` property (except arrow functions
which don't, but class constructors do). This heuristic will classify any regular function as a builder constructor. A
factory function defined with `function` keyword would be incorrectly identified as a builder.

**Fix:** Check for a `build` method on the prototype:

```typescript
return typeof provider === 'function' &&
  'prototype' in provider &&
  typeof provider.prototype?.build === 'function'
```

### 12. `BodyParser` / `BodySerializer` - Global Mutable Singletons

**Files:** `modules/http-api/request.ts:48`, `modules/http-api/response.ts:49`

```typescript
export const BodyParser: BodyParserRegistry = new BodyParserRegistry()
export const BodySerializer: BodySerializerRegistry = new BodySerializerRegistry()
```

**Problem:** These are module-level mutable singletons. Any consumer can register parsers/serializers that affect all
other consumers. In a testing context, one test registering a custom parser could leak into other tests. There's also a
naming collision: `BodyParser` is both a type and a const.

### 13. JSON Serializer - Unnecessary `.replace()` Call

**File:** `modules/http-api/response.ts:56`

```typescript
return JSON.stringify(body, null, 0).replace(/\s/g, '')
```

**Problem:** `JSON.stringify(body, null, 0)` already produces compact output with no whitespace. The
`.replace(/\s/g, '')` is redundant but worse, it would strip whitespace from within string values.
`JSON.stringify({name: "John Doe"})` would become `{"name":"JohnDoe"}` - corrupting string data.

**Fix:** Simply use `JSON.stringify(body)`.

### 14. `LoggingFilter.failure()` - Parameter Type Too Narrow

**File:** `modules/filters/logging_filter.ts:121`

```typescript
async failure(event: Event, error: Error, context: Context): Promise<Result> {
```

**Problem:** The `Filter` interface declares `failure` with `error: unknown`, but `LoggingFilter` narrows it to `Error`.
Non-Error values thrown in the chain (strings, objects, etc.) would still be passed to this method at runtime, but the
type signature is misleading.

### 15. `parseTraceContext` - Silently Rejects Array Headers

**File:** `modules/http-api/otel_trace_context.ts:45`

```typescript
if (traceparent === undefined || Array.isArray(traceparent)) {
  return undefined
}
```

The W3C spec says if multiple `traceparent` headers are received, the request should be considered invalid. However,
silently returning `undefined` means the caller has no way to distinguish between "no trace context" and "invalid trace
context".

---

## Security Considerations

### 16. No Input Length Validation on Body Parsing

**File:** `modules/http-api/request.ts:53-58`

The JSON body parser calls `JSON.parse(body)` without any size limit check. A malicious request with a very large body
could cause memory exhaustion. The framework should support configurable max body size limits.

### 17. Regex Route Matcher - Potential ReDoS

**File:** `modules/http-api/request_routes.ts:97`

```typescript
const pattern = route.replace(/{(\w+)}/g, '(?<$1>[^/]+)')
const regex = new RegExp(`^${pattern}$`)
```

While the generated regex itself is simple, there's no validation that the route pattern doesn't contain regex
metacharacters. A route like `/users/(a+)+/profile` would create a catastrophic backtracking regex. Route patterns
should be validated to only contain safe characters.

### 18. `TrieRouteMatcher` - Wildcard Parameter Name Silently Overwritten

**File:** `modules/http-api/request_routes.ts:217-219`

```typescript
if (node.wildcard === null) {
  node.wildcard = new TrieNode()
  node.wildcard.paramName = paramName
}
// If a wildcard already exists, we assume it corresponds to the same parameter name
```

If two routes define different parameter names at the same position (e.g., `/users/{userId}` and `/users/{personId}`),
the second registration silently uses the first parameter name. This could cause subtle bugs where the wrong parameter
name is used.

---

## Code Quality Issues

### 19. Duplicated Validation Logic

The `parseParameter()` and `unquote()` functions are duplicated between `modules/http-api/http_content_type.ts` and
`modules/http-api/request_accept.ts`. These should be extracted to a shared utility.

### 20. Inconsistent Error Messages

Error messages vary in style across modules:

- Some use sentence case: `"Content type cannot be empty"`
- Some use fragments: `"Not a valid http method."`
- Some include context: `"Key already in use: ${key}"`
- Some don't: `"Invalid key format"`

### 21. `internal.ts` - Level Comparison Logic is Repetitive

**File:** `modules/logger-api/internal.ts:19-75`

Each log function manually checks all levels above it. This is error-prone (adding a level requires updating all
functions) and could use a numeric comparison:

```typescript
const LEVEL_ORDER = { TRACE: 0, DEBUG: 1, INFO: 2, WARN: 3, ERROR: 4, FATAL: 5 }
```

### 22. `HttpStatusCode` Type Alias Provides No Type Safety

**File:** `modules/http-api/http_status_code.ts:4`

```typescript
export type HttpStatusCode = number
```

This is just a `number` alias - it provides zero type safety. A branded type or an enum of valid status codes would
provide actual compile-time protection.

### 23. `DefaultRegistry` Uses `any` Extensively

**File:** `modules/registry/registry.ts`

The registry implementation uses `Map<ComponentKey, Registration<any>>` and
`Map<string | symbol, Map<ComponentKey, any>>`. While some `any` usage is unavoidable in a DI container, the helper
functions `_get` and `_set` bypass all type checking.

### 24. Missing `as const` on Constants

**Files:** `modules/http-api/http_methods.ts:18-28`, `modules/http-api/http_headers.ts`

```typescript
export const HttpMethod = {
  Get: 'GET',
  ...
}
```

Without `as const`, the type of `HttpMethod.Get` is `string`, not the literal `'GET'`. Using `as const` would enable
better type inference and catch typos at compile time.

### 25. `Scope` and `ProcessingStatus` Pattern Creates Confusing Dual Identity

**Files:** `modules/registry/types.ts:24-44`, `modules/messages-api/message_result.ts:6-31`

Both define a type and a const with the same name:

```typescript
export type Scope = 'Application' | 'Event' | 'Prototype'
export const Scope: Record<string, Scope> = { ... }
```

While this works in TypeScript (types and values occupy separate namespaces), the `Record<string, Scope>` typing is too
loose - `Scope["anything"]` compiles without error, defeating the purpose of the string literal union. Use
`as const satisfies Record<string, Scope>` instead.

---

## Architecture Observations

### Strengths

1. **Clean module boundaries** - Each module has a clear responsibility with minimal cross-module dependencies
2. **Builder pattern for filter chains** - Type-safe transformations through the chain are well-designed
3. **Comprehensive messaging patterns** - RPC, notification, query, and document patterns cover enterprise integration
   needs well
4. **Security principal design** - Clean separation of Identity, Authentication, and Claims is a solid model
5. **Scope validation in DI** - Preventing event-scoped injection into application-scoped components catches a common DI
   mistake at registration time
6. **W3C Trace Context support** - First-class distributed tracing support is forward-looking
7. **Comprehensive documentation** - Most interfaces and functions have thorough JSDoc

### Areas for Improvement

1. **No CI/CD pipeline** - No GitHub Actions or similar automation exists. Tests can only be run manually.
2. **Minimal README** - The README contains only `# catalyst`. For a framework, API documentation, getting started
   guides, and examples are essential.
3. **Missing test coverage** for `security-principal` module (0 test files)
4. **TODOs in production code** - 5 TODO comments indicate incomplete features (dead letter queue, form-urlencoded
   parsing, routing slip attributes)
5. **No benchmarks** - For a framework with two route matcher implementations (Regex vs Trie), there are no performance
   benchmarks to guide selection
6. **Global mutable state** - `LoggingAPI`, `RegistryAPI`, `BodyParser`, `BodySerializer`, and `components[]`
   (stereotypes) all use module-level mutable state, making testing and isolation harder
7. **Missing export of router classes** - `ContentBasedRouter`, `DynamicRouter`, and `LoggingFilter` are defined in the
   filters module but not re-exported from `mod.ts`

---

## Summary of Findings

| Category                                  | Count  |
| ----------------------------------------- | ------ |
| Bugs (data corruption/incorrect behavior) | 7      |
| Design concerns                           | 8      |
| Security considerations                   | 3      |
| Code quality issues                       | 7      |
| **Total**                                 | **25** |

### Priority Recommendations

1. **Fix the `flush()` concurrent modification bug** - Can cause message loss in production
2. **Fix the double URL decoding** - Silently corrupts query parameter values
3. **Fix the JSON serializer whitespace stripping** - Corrupts string data containing spaces
4. **Fix the DynamicRouter cache poisoning** - Causes permanent routing failures
5. **Address the `resolutionChain` concurrency issue** - False circular dependency errors under load
6. **Add CI/CD** - Automated testing is essential for a framework
7. **Improve README and documentation** - A framework without docs won't get adoption
