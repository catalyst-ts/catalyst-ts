# @catalyst-ts/filters

Type-safe filter chains. A filter is a function `(event, context, next) => result` or an object with that `around`
method, so its code stays on the stack while the rest of the chain runs. `phaseFilter()` gives the
`before`/`success`/`failure` form. The module also has content-based and dynamic routers.

## Install

```sh
npm install @catalyst-ts/filters
```

## Example

```ts
import { DefaultFilterChainBuilder, phaseFilter, shortCircuit } from '@catalyst-ts/filters'

type Request = { path: string; user?: string }
type Response = { status: number; body: string }

const chain = new DefaultFilterChainBuilder<Request, Response, undefined>()
  // A filter function: times the rest of the chain
  .addFilter(async (request, _context, next) => {
    const start = performance.now()
    try {
      return await next(request)
    } finally {
      console.log(request.path, `${(performance.now() - start).toFixed(1)} ms`)
    }
  })
  // A filter in the phase form: stops the chain for anonymous users
  .addFilter(
    phaseFilter<Request, Response, undefined>({
      before: async (request) =>
        request.user === undefined ? shortCircuit({ status: 401, body: 'Sign in' }) : request,
    }),
  )
  .setTarget(async (request) => ({ status: 200, body: `Hello, ${request.user}` }))
  .build()

console.log(await chain.execute({ path: '/hello', user: 'ann' }, undefined))
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
