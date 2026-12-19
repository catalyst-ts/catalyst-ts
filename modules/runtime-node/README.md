# @catalyst-ts/runtime-node

Runs a catalyst HTTP application on the Node.js `node:http` server, for local development, containers and virtual
machines. It limits the request body while it reads it, sends stream bodies as they come, and stops gracefully on
`SIGTERM`. A local scheduler runs scheduled tasks in development, with cron expressions or intervals.

## Install

```sh
npm install @catalyst-ts/runtime-node
```

## Example

```ts
import { DefaultFilterChainBuilder } from '@catalyst-ts/filters'
import type { HttpApiRequest, HttpApiResponse } from '@catalyst-ts/http-api'
import { ErrorFilter, HttpDispatcher, httpHandler } from '@catalyst-ts/http-controller'
import { LocalScheduler, serve } from '@catalyst-ts/runtime-node'

// The application: the same handler runs on Lambda and on Workers with their adapters
const dispatcher = new HttpDispatcher().route('GET', '/hello/{name}', async (request) => ({
  statusCode: 200,
  headers: {},
  body: { hello: request.pathParameters.name },
}))
const chain = new DefaultFilterChainBuilder<HttpApiRequest, HttpApiResponse, unknown>()
  .addFilter<HttpApiRequest, HttpApiResponse>(new ErrorFilter())
  .setTarget(async (request) => await dispatcher.dispatch(request))
  .build()
const handler = httpHandler({ chain, matchRoute: dispatcher.matchRoute })

// A scheduled task, every 5 minutes in UTC
const scheduler = new LocalScheduler({ context: undefined }).add({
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
