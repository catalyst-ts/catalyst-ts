import { activeEventScope, asyncContextSupported, sharedContextVariable } from '@catalyst-ts/async-context'
import { TraceContextAPI } from '@catalyst-ts/trace-context'

import type {
  EventAttributes,
  EventInformation,
  Logger,
  LoggerFactoryProvider,
  LoggerOptions,
  Severity,
} from './api.ts'
import { LoggingAPI } from './api.ts'
import { _warnWithoutAsyncContext } from './internal.ts'

_warnWithoutAsyncContext(asyncContextSupported)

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
export function addActiveTraceContext(eventInfo?: EventInformation): EventInformation | undefined {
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

const logAttributes = sharedContextVariable<EventAttributes>('@catalyst-ts/logger-api.attributes')

/**
 * Runs a function with attributes for each log record that the function writes, also after `await`, for example the
 * id of the order that the function changes. Nested calls merge the attributes; the inner value of an attribute wins.
 *
 * @example
 * ```typescript
 * await runWithLogAttributes({ orderId: order.id }, async () => {
 *   logger.info('Placing the order') // has orderId
 *   await payments.charge(order)
 * })
 * ```
 *
 * @param attributes - The attributes
 * @param fn - The function
 * @returns The result of the function
 */
export function runWithLogAttributes<R>(attributes: EventAttributes, fn: () => R): R {
  return logAttributes.run({ ...logAttributes.get(), ...attributes }, fn)
}

/**
 * Adds the attributes of the current event to the event information of a log record: `catalyst.event.id`,
 * `catalyst.event.trigger` and `catalyst.event.correlation_id` from the event scope (see `@catalyst-ts/async-context`),
 * and the attributes of {@link runWithLogAttributes}. The attributes that the caller gave win. A library logger calls
 * it on each write. Call it in a logger implementation that is used without a library logger.
 *
 * @param eventInfo - The event information that the caller gave
 * @returns The event information with the attributes, or the same value when there is nothing to add
 */
export function addActiveAttributes(eventInfo?: EventInformation): EventInformation | undefined {
  const scope = activeEventScope()
  const added = logAttributes.get()
  if (scope === undefined && added === undefined) {
    return eventInfo
  }
  const attributes: EventAttributes = {}
  if (scope !== undefined) {
    attributes['catalyst.event.id'] = scope.eventId
    attributes['catalyst.event.trigger'] = scope.trigger
    if (scope.correlationId !== undefined) {
      attributes['catalyst.event.correlation_id'] = scope.correlationId
    }
  }
  return { ...eventInfo, attributes: { ...attributes, ...added, ...eventInfo?.attributes } }
}

/**
 * Adds the active trace context ({@link addActiveTraceContext}) and the attributes of the current event
 * ({@link addActiveAttributes}) to the event information of a log record.
 *
 * @param eventInfo - The event information that the caller gave
 * @returns The event information with the trace context and the attributes
 */
export function addActiveContext(eventInfo?: EventInformation): EventInformation | undefined {
  return addActiveTraceContext(addActiveAttributes(eventInfo))
}

/**
 * A logger for library code. A library gets its logger at import time, before the application sets the global
 * logger factory provider. So this logger finds its real logger lazily: on each call it checks the global provider,
 * and when the provider changed, it creates a new logger from the new provider. Until the application sets a
 * provider, the calls go to the no-op logger.
 *
 * On each call it adds the active trace context to the record, when the caller gave none, and the attributes of the
 * current event (see {@link addActiveContext}).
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
    const provider = LoggingAPI.getProvider()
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
    this.#logger().trace(message, details, addActiveContext(eventInfo))
  }

  debug(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().debug(message, details, addActiveContext(eventInfo))
  }

  info(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().info(message, details, addActiveContext(eventInfo))
  }

  warn(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().warn(message, details, addActiveContext(eventInfo))
  }

  error(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().error(message, details, addActiveContext(eventInfo))
  }

  fatal(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().fatal(message, details, addActiveContext(eventInfo))
  }

  write(severity: Severity, message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.#logger().write(severity, message, details, addActiveContext(eventInfo))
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
