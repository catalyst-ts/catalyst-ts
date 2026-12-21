# @catalyst-ts/logger

A console logger for [`@catalyst-ts/logger-api`](../logger-api). Without a provider, the loggers of `logger-api` write
nothing. With this package, each log record of the libraries and of your application goes to the console as JSON,
with the trace context and the attributes of the current event (the request or message id), so the log service of
the platform can search them.

## Purpose

- **Owns:** a logger factory provider that writes structured log records to the console, and the record format.
- **Follows:** the `Logger` contract of `@catalyst-ts/logger-api`.
- **Not here:** log shipping, sampling and exporters. For OpenTelemetry, use `@catalyst-ts/otel`.

## Install

```sh
npm install @catalyst-ts/logger
```

## Example

```ts
import { getLibraryLogger } from '@catalyst-ts/logger-api'
import { registerConsoleLogger } from '@catalyst-ts/logger'

// At startup, once. The level can come from the environment: trace, debug, info (the default), warn, error or fatal.
registerConsoleLogger({ level: 'info', resource: { 'service.name': 'orders' } })

const logger = getLibraryLogger('orders')
logger.info('Order placed', { orderId: 'o-1' })
// {"timestamp":"…","level":"INFO","message":"Order placed","scope":"orders","details":{"orderId":"o-1"},"resource":{"service.name":"orders"}}
```

TRACE and DEBUG go to `console.debug`, INFO to `console.info`, WARN to `console.warn`, and ERROR and FATAL to
`console.error`. An `Error` in the message or the details (also in the `error` field of the details) becomes `error`,
with its name, message, stack, own fields and cause.

## The format for each runtime

| Runtime            | `format`         | Why                                                                                                                                       |
| ------------------ | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js            | `json` (default) | One JSON line on stdout or stderr, for the log collector.                                                                                 |
| AWS Lambda         | `object`         | With the JSON log format of the function, Lambda keeps the object in `message` and adds the request id. With the Text format, use `json`. |
| Cloudflare Workers | `object`         | Workers Logs indexes the fields of a logged object.                                                                                       |

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
