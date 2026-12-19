# @catalyst-ts/http-controller

An HTTP dispatcher for routes and controller classes (404, 405 with `Allow`, header versioning), RFC 9457 problem
details, and filters for errors, CORS, health and API metadata.

## Install

```sh
npm install @catalyst-ts/http-controller
```

## Example

```ts
import { DefaultFilterChainBuilder } from '@catalyst-ts/filters'
import { HttpApiRequest, type HttpApiResponse } from '@catalyst-ts/http-api'
import { CorsFilter, ErrorFilter, HttpDispatcher, HttpError } from '@catalyst-ts/http-controller'

const orders = new Map([['o-1', { id: 'o-1', item: 'book' }]])

const dispatcher = new HttpDispatcher().route('GET', '/orders/{id}', async (request) => {
  const order = orders.get(request.pathParameters.id)
  if (order === undefined) {
    throw HttpError.notFound(`No order '${request.pathParameters.id}'`)
  }
  return { statusCode: 200, headers: {}, body: order }
})

const chain = new DefaultFilterChainBuilder<HttpApiRequest, HttpApiResponse, undefined>()
  .addFilter(new CorsFilter({ origins: ['https://shop.example.com'] }))
  .addFilter(new ErrorFilter())
  .setTarget(async (request) => await dispatcher.dispatch(request))
  .build()

const request = new HttpApiRequest({
  raw: { method: 'GET', url: 'https://api.example.com/orders/o-2', headers: {} },
  matchRoute: dispatcher.matchRoute,
})
const response = await chain.execute(request, undefined)
console.log(response.statusCode, response.rawBody) // 404, problem details
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
