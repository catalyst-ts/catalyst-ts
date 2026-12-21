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

| Runtime            | `format`         | What the platform does with a record                                                                                                          |
| ------------------ | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js            | `json` (default) | One JSON line on stdout (TRACE to INFO) or stderr (WARN and above), for the log collector of the host.                                        |
| AWS Lambda         | `object`         | With the JSON log format of the function, Lambda writes `{ timestamp, level, requestId, message }`, and `message` is the record as an object. |
| Cloudflare Workers | `object`         | Workers Logs indexes the fields of the record, and adds the time, the level and the request in `$workers` and `$metadata`.                    |

On Lambda with the Text log format, use `json`: Lambda writes a line with the time, the request id and the level, and
then the JSON of the record.

Lambda and Workers Logs add a time and a level of their own, so a record has both twice. That does no harm, and the
time of the record is a little earlier, when the code logged. To leave them out, set `omitTimeAndLevel: true` (a time
that the caller gives as `observedTimestamp` is kept). The default keeps them, because other platforms can do other
things.

## Where to find the fields

These are from the first deployments of [`examples/hello`](../../examples/hello):

- **Node.js:** the fields are at the top of each line: `message`, `scope`, `details.name`, and the event attributes
  `attributes["catalyst.event.id"]`.
- **AWS Lambda:** the fields are in `message`. In CloudWatch Logs Insights:
  `filter message.scope = "hello" | fields @timestamp, message.message, message.details.name, requestId`.
  `catalyst.event.id` is the request id of the event (`requestContext.requestId`). For a Function URL it is the same
  as the Lambda `requestId`, so the records of the library and of Lambda for one request have the same id. Behind API
  Gateway, it is the request id of API Gateway.
- **Cloudflare Workers:** Workers Logs makes nested objects from names with dots: `catalyst.event.id` becomes
  `attributes.catalyst.event.id`, and `service.name` becomes `resource.service.name`. `catalyst.event.id` is the
  Cloudflare Ray ID (`$metadata.rayId`).

The trace id of a record is the active trace context: the `traceparent` of the request, or a span of `otel`. Without
one, a record has no `traceId`. The trace of Cloudflare (`$metadata.traceId`) is not visible to the Worker.

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
