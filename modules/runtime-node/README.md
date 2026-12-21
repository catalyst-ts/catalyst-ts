# @catalyst-ts/runtime-node

Runs a catalyst HTTP application on the Node.js `node:http` server, for local development, containers and virtual
machines. It limits the request body while it reads it, sends stream bodies as they come, and stops gracefully on
`SIGTERM`. A local scheduler runs scheduled tasks in development, with cron expressions or intervals.

## Purpose

- **Owns:** the Node.js adapter: the `node:http` server with body limits, streaming and graceful shutdown, and a local
  scheduler.
- **Follows:** the Node.js APIs and the Node.js releases in support (see `docs/RUNTIMES.md`).
- **Not here:** application code: the same HTTP handler and receivers run on the other runtime adapters.

## Install

```sh
npm install @catalyst-ts/runtime-node
```

## Example

```ts
import { createFilterChain } from '@catalyst-ts/filters'
import type { HttpApiRequest, HttpApiResponse } from '@catalyst-ts/http-api'
import { createErrorFilter, createHttpDispatcher, createHttpHandler } from '@catalyst-ts/http-controller'
import { createLocalScheduler, serve } from '@catalyst-ts/runtime-node'

// The application: the same handler runs on Lambda and on Workers with their adapters
const dispatcher = createHttpDispatcher().route('GET', '/hello/{name}', async (request) => ({
  statusCode: 200,
  headers: {},
  body: { hello: request.pathParameters.name },
}))
const chain = createFilterChain<HttpApiRequest, HttpApiResponse, unknown>()
  .use<HttpApiRequest, HttpApiResponse>(createErrorFilter())
  .to(async (request) => await dispatcher.dispatch(request))
const handler = createHttpHandler({ chain, matchRoute: dispatcher.matchRoute })

// A scheduled task, every 5 minutes in UTC
const scheduler = createLocalScheduler({ context: undefined }).add({
  name: 'cleanup',
  cron: '*/5 * * * *',
  run: async (event) => console.log('cleanup at', event.scheduledTime),
})
scheduler.start()

// Port 0 takes a free port. On SIGTERM or SIGINT the server waits for open requests, then stops the scheduler.
const server = serve(handler, { port: 0, onShutdown: () => scheduler.stop() })
const { url } = await server.ready

console.log(await (await fetch(`${url}/hello/ann`)).json())
await server.close()
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
