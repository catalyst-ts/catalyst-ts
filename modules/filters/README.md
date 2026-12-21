# @catalyst-ts/filters

Type-safe filter chains. A filter is a function `(event, context, next) => result` or an object with that `around`
method, so its code stays on the stack while the rest of the chain runs. `createPhaseFilter()` gives the
`before`/`success`/`failure` form. The module also has content-based and dynamic routers.

`next` takes only the event. The chain gives the same context (for example the context of the runtime) to all filters
and to the target, so a filter does not pass it on and cannot replace it. To give data to the steps after it, a filter
puts the data in the event, also with a new event type.

`validate(schema, value)` checks a value with a [Standard Schema](https://standardschema.dev) of any library (Zod,
Valibot, ArkType and others), without a dependency on one, and throws `SchemaValidationError` with the issues.

## Purpose

- **Owns:** filter chains of `around` filters, the phase form, content-based and dynamic routers, and validation with a
  schema.
- **Follows:** the around (middleware) model of filters, and the Standard Schema specification for validation.
- **Not here:** the filters of one protocol (the HTTP filters are in `http-controller`). A package that has a filter
  declares the filter shape itself, so it does not depend on this package.

## Install

```sh
npm install @catalyst-ts/filters
```

## Example

```ts
import { createFilterChain, createPhaseFilter, shortCircuit } from '@catalyst-ts/filters'

type Request = { path: string; user?: string }
type Response = { status: number; body: string }

const chain = createFilterChain<Request, Response, undefined>()
  // A filter function: times the rest of the chain
  .use(async (request, _context, next) => {
    const start = performance.now()
    try {
      return await next(request)
    } finally {
      console.log(request.path, `${(performance.now() - start).toFixed(1)} ms`)
    }
  })
  // A filter in the phase form: stops the chain for anonymous users
  .use(
    createPhaseFilter<Request, Response, undefined>({
      before: async (request) =>
        request.user === undefined ? shortCircuit({ status: 401, body: 'Sign in' }) : request,
    }),
  )
  .to(async (request) => ({ status: 200, body: `Hello, ${request.user}` }))

console.log(await chain.execute({ path: '/hello', user: 'ann' }, undefined))
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
