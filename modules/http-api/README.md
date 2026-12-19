# @catalyst-ts/http-api

A runtime-neutral HTTP request and response model: header normalization, content negotiation, body parsing, a
route matcher, W3C trace context and the principal of the request.

## Install

```sh
npm install @catalyst-ts/http-api
```

## Example

```ts
import { HttpApiRequest, HttpApiResponse } from '@catalyst-ts/http-api'

const request = new HttpApiRequest({
  raw: {
    method: 'POST',
    url: 'https://api.example.com/orders?dryRun=true',
    headers: { 'Content-Type': ['application/json'], Accept: ['application/json'] },
    body: JSON.stringify({ item: 'book' }),
  },
})

const response = HttpApiResponse.of({
  statusCode: 201,
  headers: {},
  accept: request.accept,
  body: { received: request.body, dryRun: request.queryParameters.dryRun },
})
console.log(response.statusCode, response.headers, response.rawBody)
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
