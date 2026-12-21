# @catalyst-ts/http-controller

An HTTP dispatcher for routes and controller classes (404, 405 with `Allow`, header versioning), RFC 9457 problem
details, and filters for errors, CORS, health and API metadata.

## Purpose

- **Owns:** the HTTP dispatcher (routes, 404, 405 and versions), RFC 9457 problem details, the filters for errors, CORS,
  health and API metadata, and the HTTP handler of an application.
- **Follows:** RFC 9110 for the status codes, RFC 9457 for problem details, and the CORS protocol of the Fetch standard.
- **Not here:** the request model (`http-api`), controller classes and decorators (`stereotypes`, which gives routes to
  `addRoutes`), and the servers (the runtime adapters).

## Install

```sh
npm install @catalyst-ts/http-controller
```

## Example

```ts
import { createFilterChain } from '@catalyst-ts/filters'
import { HttpApiRequest, type HttpApiResponse } from '@catalyst-ts/http-api'
import { createCorsFilter, createErrorFilter, createHttpDispatcher, HttpError } from '@catalyst-ts/http-controller'

const orders = new Map([['o-1', { id: 'o-1', item: 'book' }]])

const dispatcher = createHttpDispatcher().route('GET', '/orders/{id}', async (request) => {
  const order = orders.get(request.pathParameters.id)
  if (order === undefined) {
    throw HttpError.notFound(`No order '${request.pathParameters.id}'`)
  }
  return { statusCode: 200, headers: {}, body: order }
})

const chain = createFilterChain<HttpApiRequest, HttpApiResponse, undefined>()
  .use(createCorsFilter({ origins: ['https://shop.example.com'] }))
  .use(createErrorFilter())
  .to(async (request) => await dispatcher.dispatch(request))

const request = new HttpApiRequest({
  raw: { method: 'GET', url: 'https://api.example.com/orders/o-2', headers: {} },
  matchRoute: dispatcher.matchRoute,
})
const response = await chain.execute(request, undefined)
console.log(response.statusCode, response.rawBody) // 404, problem details
```

## Validation

`validate` of `@catalyst-ts/filters` takes a schema of any library that implements
[Standard Schema](https://standardschema.dev) (Zod, Valibot, ArkType and others), so no schema library is a
dependency. It returns the typed output of the schema. When the value does not match, `createErrorFilter` sends
`422 Unprocessable Content` with one `{ detail, pointer }` for each issue (RFC 9457).

```ts
import { createFilterChain, type StandardSchemaV1, validate } from '@catalyst-ts/filters'
import { HttpApiRequest, type HttpApiResponse } from '@catalyst-ts/http-api'
import { createErrorFilter, createHttpDispatcher } from '@catalyst-ts/http-controller'

// Any Standard Schema; usually one of your schema library, for example z.object({ quantity: z.number().min(1) })
const OrderInput: StandardSchemaV1<unknown, { quantity: number }> = {
  '~standard': {
    version: 1,
    vendor: 'example',
    validate: (value) =>
      typeof value === 'object' && value !== null && 'quantity' in value && Number(value.quantity) >= 1
        ? { value: { quantity: Number(value.quantity) } }
        : { issues: [{ message: 'Must be 1 or more', path: ['quantity'] }] },
  },
}

const dispatcher = createHttpDispatcher().route('POST', '/orders', async (request) => {
  const input = await validate(OrderInput, request.body) // { quantity: number }
  return { statusCode: 201, headers: {}, body: input }
})

const chain = createFilterChain<HttpApiRequest, HttpApiResponse, undefined>()
  .use<HttpApiRequest, HttpApiResponse>(createErrorFilter())
  .to(async (request) => await dispatcher.dispatch(request))

const request = new HttpApiRequest({
  raw: {
    method: 'POST',
    url: 'https://api.example.com/orders',
    headers: { 'content-type': ['application/json'] },
    body: '{"quantity":0}',
  },
  matchRoute: dispatcher.matchRoute,
})
const response = await chain.execute(request, undefined)
console.log(response.statusCode, response.rawBody) // 422, errors: [{ detail: 'Must be 1 or more', pointer: '#/quantity' }]
```

In a message receiver, the same error gives an Error result: the message is not retried, and goes to the dead letter
channel.

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
