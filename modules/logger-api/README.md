# @catalyst-ts/logger-api

A logging API based on the OpenTelemetry Log Data Model, with a no-op default provider. Libraries log through a lazy
library logger; the application sets the provider. Each record gets the active trace context.

## Install

```sh
npm install @catalyst-ts/logger-api
```

## Example

```ts
import { getLibraryLogger, type Logger, LoggingAPI } from '@catalyst-ts/logger-api'

// In a library: get the logger at import time
const logger = getLibraryLogger('@example/orders')

// In the application: send the logs somewhere, here to the console
const write =
  (level: string) =>
  (message: unknown, details?: unknown): void =>
    console.log(level, message, details ?? '')
const consoleLogger: Logger = {
  trace: write('TRACE'),
  debug: write('DEBUG'),
  info: write('INFO'),
  warn: write('WARN'),
  error: write('ERROR'),
  fatal: write('FATAL'),
  write: (severity, message, details) => write(severity.text)(message, details),
}
LoggingAPI.setGlobalFactoryProvider({ getLoggerFactory: () => ({ createLogger: () => consoleLogger }) })

logger.info('Order placed', { orderId: 'o-1' })
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
