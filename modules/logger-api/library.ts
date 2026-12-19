import { TraceContextAPI } from '@catalyst-ts/trace-context'

import type { EventInformation, Logger, LoggerFactoryProvider, LoggerOptions, Severity } from './api.ts'
import { LoggingAPI } from './api.ts'

/**
 * Options for a library logger.
 */
export interface LibraryLoggerOptions extends Omit<LoggerOptions, 'scope'> {
  /**
   * The version of the library, for example `0.1.0`.
   */
  readonly version?: string
}

/**
 * Adds the active trace context of `TraceContextAPI` to the event information of a log record, when the caller
 * gave no trace context and a span is active. A library logger calls it on each write. Call it in a logger
 * implementation that is used without a library logger.
 *
 * @param eventInfo - The event information that the caller gave
 * @returns The event information with the trace context, or the same value when there is nothing to add
 */
export function withActiveTraceContext(eventInfo?: EventInformation): EventInformation | undefined {
  if (eventInfo?.context !== undefined) {
    return eventInfo
  }
  const active = TraceContextAPI.active()
  if (active === undefined) {
    return eventInfo
  }
  const { traceId, spanId, traceFlags } = active
  return { ...eventInfo, context: { traceId, spanId, traceFlags } }
}

/**
 * A logger for library code. A library gets its logger at import time, before the application sets the global
 * logger factory provider. So this logger finds its real logger lazily: on each call it checks the global provider,
 * and when the provider changed, it creates a new logger from the new provider. Until the application sets a
 * provider, the calls go to the no-op logger.
 *
 * On each call it adds the active trace context to the record, when the caller gave none.
 *
 * Do not create this class directly. Use {@link getLibraryLogger}.
 */
class LibraryLogger implements Logger {
  readonly #name: string
  readonly #options: LibraryLoggerOptions
  #provider: LoggerFactoryProvider | undefined
  #delegate: Logger | undefined

  constructor(name: string, options: LibraryLoggerOptions) {
    this.#name = name
    this.#options = options
  }

  #logger(): Logger {
    const provider = LoggingAPI.getFactoryProvider()
    if (this.#delegate === undefined || this.#provider !== provider) {
      const { version, ...loggerOptions } = this.#options
      this.#delegate = provider
        .getLoggerFactory(this.#name, version)
        .createLogger({ ...loggerOptions, scope: this.#name })
      this.#provider = provider
    }
    return this.#delegate
  }

  trace(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().trace(message, details, withActiveTraceContext(eventInfo))
  }

  debug(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().debug(message, details, withActiveTraceContext(eventInfo))
  }

  info(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().info(message, details, withActiveTraceContext(eventInfo))
  }

  warn(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().warn(message, details, withActiveTraceContext(eventInfo))
  }

  error(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().error(message, details, withActiveTraceContext(eventInfo))
  }

  fatal(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().fatal(message, details, withActiveTraceContext(eventInfo))
  }

  write(severity: Severity, message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().write(severity, message, details, withActiveTraceContext(eventInfo))
  }
}

/**
 * Gets a logger for library code, with the package name as the scope, for example `@catalyst-ts/registry`.
 *
 * The logger is lazy: it uses the global logger factory provider that is set at the time of each call, not at the
 * time of this function call. So a library can get its logger at import time, and its logs go to the provider that
 * the application sets later. Until then, the logs go to the no-op logger.
 *
 * @example
 * ```typescript
 * const logger = getLibraryLogger('@catalyst-ts/registry')
 *
 * export function create(key: string): void {
 *   logger.debug('Creating a component', { key })
 * }
 * ```
 *
 * @param name - The library name. It is the scope of the logger.
 * @param options - The version, resource and attributes of the logger.
 * @returns A logger that resolves the real logger on each call.
 */
export function getLibraryLogger(name: string, options: LibraryLoggerOptions = {}): Logger {
  return new LibraryLogger(name, options)
}
