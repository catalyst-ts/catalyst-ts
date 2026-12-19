import { getLibraryLogger, type Logger } from '@catalyst-ts/logger-api'

import type { Filter } from './filter.ts'

const libraryLogger = getLibraryLogger('@catalyst-ts/filters')

/**
 * Configuration options for the LoggingFilter.
 * Each handler is optional and defaults to a no-op function if not provided.
 */
export interface LoggingFilterOptions {
  /**
   * The logger to use. `before` and `success` write at INFO, and `failure` writes at ERROR. A handler below
   * replaces the logger for its phase. When no logger and no handlers are given, the filter uses the library
   * logger `@catalyst-ts/filters`.
   */
  logger?: Logger

  /**
   * Handler for logging before event processing.
   * Called with a message and details about the incoming event and context.
   * @param message - The log message
   * @param details - Object containing event and context information
   */
  before?: (message: string, details: unknown) => void

  /**
   * Handler for logging successful event processing.
   * Called with a message and details about the event, result, and context.
   * @param message - The log message
   * @param details - Object containing event, result, and context information
   */
  success?: (message: string, details: unknown) => void

  /**
   * Handler for logging failed event processing.
   * Called with a message and details about the error and context.
   * @param message - The log message
   * @param details - Object containing error and context information
   */
  failure?: (message: string, details: unknown) => void
}

/**
 * A filter that provides logging capabilities for the filter chain.
 * It can log events at three points:
 * 1. Before event processing (incoming event)
 * 2. After successful processing (with result)
 * 3. After failed processing (with error)
 *
 * The filter can be configured with a logger or with custom logging handlers. Without options, it uses the
 * library logger `@catalyst-ts/filters`, which writes to the global logger factory provider.
 *
 * @example
 * ```typescript
 * // Using the library logger
 * const logger = new LoggingFilter()
 *
 * // Using an application logger
 * const logger = new LoggingFilter({ logger: appLogger })
 *
 * // Using custom logging handlers
 * const logger = new LoggingFilter({
 *   before: (msg, details) => myLogger.info(msg, details),
 *   success: (msg, details) => myLogger.info(msg, details),
 *   failure: (msg, details) => myLogger.error(msg, details),
 * })
 *
 * // Use in a filter chain
 * const chain = new FilterChainBuilder()
 *   .addFilter(logger)
 *   .setTarget(target)
 *   .build()
 * ```
 *
 * @template Event - The input event type
 * @template Result - The result type
 * @template Context - The context type shared across the chain
 */
export class LoggingFilter<Event, Result, Context> implements Filter<Event, Result, Context> {
  private readonly logBefore: (message: string, details: unknown) => void
  private readonly logSuccess: (message: string, details: unknown) => void
  private readonly logFailure: (message: string, details: unknown) => void

  constructor(options?: LoggingFilterOptions) {
    const handlers = options?.before !== undefined || options?.success !== undefined || options?.failure !== undefined
    const logger = options?.logger ?? (handlers ? undefined : libraryLogger)
    const none = (): void => {}
    this.logBefore =
      options?.before ?? (logger === undefined ? none : (message, details) => logger.info(message, details))
    this.logSuccess =
      options?.success ?? (logger === undefined ? none : (message, details) => logger.info(message, details))
    this.logFailure =
      options?.failure ?? (logger === undefined ? none : (message, details) => logger.error(message, details))
  }

  /**
   * Logs the incoming event before it is processed.
   * @param event - The incoming event
   * @param context - The shared context
   * @returns The unmodified event
   */
  async before(event: Event, context: Context): Promise<Event> {
    try {
      this.logBefore('Incoming event', { event, context })
    } catch {
      // Ignore logging errors
    }
    return event
  }

  /**
   * Logs the result after successful event processing.
   * @param event - The original event
   * @param result - The processing result
   * @param context - The shared context
   * @returns The unmodified result
   */
  async success(event: Event, result: Result, context: Context): Promise<Result> {
    try {
      this.logSuccess('Successful result', { event, result, context })
    } catch {
      // Ignore logging errors
    }
    return result
  }

  /**
   * Logs any errors that occur during event processing.
   * @param event - The original event
   * @param error - The value that was thrown. It is not always an `Error`.
   * @param context - The shared context
   * @throws The original value after logging
   */
  async failure(event: Event, error: unknown, context: Context): Promise<Result> {
    try {
      this.logFailure('Error occurred', { event, error, context })
    } catch {
      // Ignore logging errors
    }
    throw error
  }
}
