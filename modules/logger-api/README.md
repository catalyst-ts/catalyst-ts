# @catalyst-ts/logger-api

A logging API based on the OpenTelemetry Log Data Model, with a no-op default provider. Libraries log through a lazy
library logger; the application sets the provider. Each record gets the active trace context, and the attributes of
the current event: `catalyst.event.id`, `catalyst.event.trigger` and `catalyst.event.correlation_id` (see
`@catalyst-ts/async-context`), and the attributes of `runWithLogAttributes()`.

## Purpose

- **Owns:** the logging API: the `Logger` interface, the global provider with a no-op default, library loggers, and the
  attributes of the current event on each record.
- **Follows:** the OpenTelemetry Log Data Model.
- **Not here:** a log writer or a log format: `@catalyst-ts/logger` writes the records to the console as JSON, `otel`
  sends them to the OpenTelemetry Logs API, or the application gives its own provider (as in the example below).

## Install

```sh
npm install @catalyst-ts/logger-api
```

## Example

```ts
import {
  type EventInformation,
  getLibraryLogger,
  type Logger,
  LoggingAPI,
  runWithLogAttributes,
} from '@catalyst-ts/logger-api'

// In a library: get the logger at import time
const logger = getLibraryLogger('@example/orders')

// In the application: send the logs somewhere, here to the console
const write =
  (level: string) =>
  (message: unknown, details?: unknown, eventInfo?: EventInformation): void =>
    console.log(level, message, details ?? '', eventInfo?.attributes ?? '')
const consoleLogger: Logger = {
  trace: write('TRACE'),
  debug: write('DEBUG'),
  info: write('INFO'),
  warn: write('WARN'),
  error: write('ERROR'),
  fatal: write('FATAL'),
  write: (severity, message, details, eventInfo) => write(severity.text)(message, details, eventInfo),
}
LoggingAPI.setGlobalProvider({ getLoggerFactory: () => ({ createLogger: () => consoleLogger }) })

logger.info('Order placed', { orderId: 'o-1' })

// Attributes for each record of a part of the work, also after await
await runWithLogAttributes({ orderId: 'o-2' }, async () => {
  logger.info('Order placed') // has orderId
})
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
