import { getLibraryLogger, type Logger } from '@catalyst-ts/logger-api'

import type { Filter, NextFn } from './filter.ts'

const libraryLogger = getLibraryLogger('@catalyst-ts/filters')

function log(handler: (message: string, details: unknown) => void, message: string, details: unknown): void {
  try {
    handler(message, details)
  } catch {
    // A failure to log does not change the outcome of the chain
  }
}

/**
 * Configuration options for {@link createLoggingFilter}.
 * Each handler is optional and defaults to a no-op function if not provided.
 */
export interface LoggingFilterOptions {
  /**
   * The logger to use. `before` and `success` write at INFO, and `failure` writes at ERROR. A handler below
   * replaces the logger for its log entry. When no logger and no handlers are given, the filter uses the library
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
 * const logger = createLoggingFilter()
 *
 * // Using an application logger
 * const logger = createLoggingFilter({ logger: appLogger })
 *
 * // Using custom logging handlers
 * const logger = createLoggingFilter({
 *   before: (msg, details) => myLogger.info(msg, details),
 *   success: (msg, details) => myLogger.info(msg, details),
 *   failure: (msg, details) => myLogger.error(msg, details),
 * })
 *
 * // Use in a filter chain
 * const chain = createFilterChain()
 *   .use(logger)
 *   .to(target)
 * ```
 *
 * @template Event - The input event type
 * @template Result - The result type
 * @template Context - The context type shared across the chain
 */
export function createLoggingFilter<Event, Result, Context>(
  options?: LoggingFilterOptions,
): Filter<Event, Result, Context> {
  return new LoggingFilterImpl<Event, Result, Context>(options)
}

class LoggingFilterImpl<Event, Result, Context> implements Filter<Event, Result, Context> {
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
   * Logs the incoming event, runs the rest of the chain, and logs the result or the error. A failure of a log
   * handler does not change the outcome of the chain.
   * @param event - The incoming event
   * @param context - The shared context
   * @param next - Runs the rest of the chain
   * @returns The unmodified result
   * @throws The error of the rest of the chain, unchanged
   */
  async around(event: Event, context: Context, next: NextFn<Event, Result>): Promise<Result> {
    log(this.logBefore, 'Incoming event', { event, context })
    let result: Result
    try {
      result = await next(event)
    } catch (error: unknown) {
      log(this.logFailure, 'Error occurred', { event, error, context })
      throw error
    }
    log(this.logSuccess, 'Successful result', { event, result, context })
    return result
  }
}
