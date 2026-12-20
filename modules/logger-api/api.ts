import { _diag } from './internal.ts'
import { NoopLoggerFactoryProvider } from './noop.ts'

const NOOP: LoggerFactoryProvider = new NoopLoggerFactoryProvider()

// The provider is kept on globalThis, so that two copies of this package in one process share it
const KEY = Symbol.for('@catalyst-ts/logger-api.provider')
const store = globalThis as { [KEY]?: LoggerFactoryProvider }

/**
 * The LoggingAPI provides access to the global logger provider.
 */
export const LoggingAPI = {
  /**
   * Set a new global logger factory provider. This will replace the current global logger factory provider.
   *
   * @param provider a new global logger provider.
   * @returns true if the provider was set successfully.
   */
  setGlobalFactoryProvider(provider: LoggerFactoryProvider): boolean {
    _diag.trace('LoggingAPI::setGlobalFactoryProvider')
    store[KEY] = provider
    return true
  },

  /**
   * Gets the current global logger factory provider.
   * @returns the global logger factory provider.
   */
  getFactoryProvider(): LoggerFactoryProvider {
    _diag.trace('LoggingAPI::getFactoryProvider')
    return store[KEY] ?? NOOP
  },

  /**
   * Gets a new logger factory from the global logger factory provider.
   *
   * @param name
   * @param version
   * @param options
   * @returns
   */
  getLoggerFactory(name: string, version?: string, options?: LoggerFactoryOptions): LoggerFactory {
    _diag.trace('LoggingAPI::getLoggerFactory', { name, version, options })
    return LoggingAPI.getFactoryProvider().getLoggerFactory(name, version, options)
  },

  /**
   * Disables the global logger provider. Until a new provider is set, the loggers write nothing.
   */
  disable(): void {
    _diag.trace('LoggingAPI::disable')
    _diag.info('Disable global logger provider')
    delete store[KEY]
  },
}

/**
 * LoggerFactoryProvider is a factory for creating Logger Factory instances.
 */
export interface LoggerFactoryProvider {
  /**
   * Gets a new logger.
   *
   * @param name
   * @param version
   * @param options
   * @returns
   */
  getLoggerFactory: (name: string, version?: string, options?: LoggerFactoryOptions) => LoggerFactory
}

/**
 * LoggerFactoryOptions are used to create a new Logger.
 */
export interface LoggerFactoryOptions {
  /**
   * The schema URL of the logger.
   */
  readonly schemaUrl?: string
}

/**
 * LoggerFactory is a factory for creating Logger instances.
 */
export interface LoggerFactory {
  /**
   * Creates a new logger.
   *
   * @param options
   * @returns
   */
  createLogger: (options?: LoggerOptions) => Logger
}

/**
 * LoggerOptions are used to create a new Logger.
 */
export interface LoggerOptions {
  /**
   * The instrumentation scope of the logger.
   */
  readonly scope?: string

  /**
   * The resource associated with the logger.
   */
  readonly resource?: LogResource

  /**
   * The attributes of the logger.
   */
  readonly attributes?: EventAttributes
}

/**
 * Logger is a generic interface for logging based on OpenTelemetry Log Data Model.
 *
 * A log record gets its trace context at write time: `eventInfo.context` when the caller gives it, otherwise the
 * active trace context of `TraceContextAPI` from `@catalyst-ts/trace-context`. A logger does not keep a span
 * context, because one logger is shared by concurrent requests. In the same way, a record gets the attributes of the
 * current event (its id, trigger and correlation id, and the attributes of `runWithLogAttributes`). A library logger
 * does this for you. A logger implementation that is used directly can call `addActiveContext`.
 *
 * @see https://opentelemetry.io/docs/specs/otel/logs/data-model/
 */
export interface Logger {
  /**
   * A fine-grained debugging event. Typically disabled in default configurations.
   *
   * @param message of the log record, can a text message it can be a structured data.
   * @param details convenience object if the message is a string, to add structured data.
   * @param eventInfo about the log record.
   */
  trace: (message: unknown, details?: unknown, eventInfo?: EventInformation) => void

  /**
   * A debugging event.
   *
   * @param message of the log record, can a text message it can be a structured data.
   * @param details convenience object if the message is a string, to add structured data.
   * @param eventInfo about the log record.
   */
  debug: (message: unknown, details?: unknown, eventInfo?: EventInformation) => void

  /**
   * An informational event. Indicates that an event happened.
   *
   * @param message of the log record, can a text message it can be a structured data.
   * @param details convenience object if the message is a string, to add structured data.
   * @param eventInfo about the log record.
   */
  info: (message: unknown, details?: unknown, eventInfo?: EventInformation) => void

  /**
   * A warning event. Not an error but is likely more important than an informational event.
   *
   * @param message of the log record, can a text message it can be a structured data.
   * @param details convenience object if the message is a string, to add structured data.
   * @param eventInfo about the log record.
   */
  warn: (message: unknown, details?: unknown, eventInfo?: EventInformation) => void

  /**
   * An error event. Something went wrong.
   *
   * @param message of the log record, can a text message it can be a structured data.
   * @param details convenience object if the message is a string, to add structured data.
   * @param eventInfo about the log record.
   */
  error: (message: unknown, details?: unknown, eventInfo?: EventInformation) => void

  /**
   * A fatal error such as application or system crash.
   *
   * @param message of the log record, can a text message it can be a structured data.
   * @param details convenience object if the message is a string, to add structured data.
   * @param eventInfo about the log record.
   */
  fatal: (message: unknown, details?: unknown, eventInfo?: EventInformation) => void

  /**
   * Write a log record with a specific severity.
   *
   * @param severity of the log record.
   * @param message of the log record, can a text message it can be a structured data.
   * @param details convenience object if the message is a string, to add structured data.
   * @param eventInfo about the log record.
   */
  write: (severity: Severity, message: unknown, details?: unknown, eventInfo?: EventInformation) => void
}

/**
 * Based on OpenTelemetry Log Data Model, additional information about the request.
 *
 * @see https://opentelemetry.io/docs/specs/otel/logs/data-model/
 */
export interface EventInformation {
  /**
   * Time when the event occurred measured by the origin clock, i.e. the time at the source.
   */
  readonly observedTimestamp?: Date | string | number

  /**
   * The trace context of the record. Without it, the active trace context is used (see {@link Logger}).
   */
  readonly context?: {
    /**
     * Request trace id, can be set for logs that are part of request processing and have an
     * assigned trace id.
     */
    readonly traceId?: string

    /**
     * Span id, can be set for logs that are part of a particular processing span. If SpanId
     * is present TraceId SHOULD be also present.
     */
    readonly spanId?: string

    /**
     * The specification defines only one trace flag - the SAMPLED flag.
     */
    readonly traceFlags?: number
  }

  /**
   * Additional attributes about the event.
   */
  readonly attributes?: EventAttributes
}

/**
 * LogAttributes are key-value pairs, can contain information about the request context (other
 * than Trace Context Fields).
 */
export type EventAttributes = Record<string, unknown>

/**
 * LogResource is a set of key-value pairs that represent the resource associated with the log record.
 */
export type LogResource = Record<string, string | boolean | number | string[] | boolean[] | number[]>

/**
 * LogLevel represents the severity of a log record.
 */
export class Severity {
  /**
   * A fine-grained debugging event.
   */
  static TRACE = new Severity(1, 4, 'TRACE')

  /**
   * A debugging event.
   */
  static DEBUG = new Severity(5, 8, 'DEBUG')

  /**
   * An informational event. Indicates that an event happened.
   */
  static INFO = new Severity(9, 12, 'INFO')

  /**
   * A warning event. Not an error but is likely more important than an informational event.
   */
  static WARN = new Severity(13, 16, 'WARN')

  /**
   * An error event. Something went wrong.
   */
  static ERROR = new Severity(17, 20, 'ERROR')

  /**
   * A fatal error such as application or system crash.
   */
  static FATAL = new Severity(21, 24, 'FATAL')

  readonly bottom: number
  readonly top: number
  readonly text: string

  /**
   * Private to restrict the creation of LogLevel instances.
   *
   * @param bottom
   * @param top
   * @param value
   */
  private constructor(bottom: number, top: number, value: string) {
    _diag.trace('Severity::constructor', { bottom, top, value })
    this.bottom = bottom
    this.top = top
    this.text = value
  }

  /**
   * Parse from a lookup string.
   * @param lookup
   * @returns
   */
  static parse(lookup: string): Severity {
    _diag.trace('Severity::parse', { lookup })
    if (lookup.toUpperCase() === 'TRACE') {
      return Severity.TRACE
    } else if (lookup.toUpperCase() === 'DEBUG') {
      return Severity.DEBUG
    } else if (lookup.toUpperCase() === 'INFO') {
      return Severity.INFO
    } else if (lookup.toUpperCase() === 'WARN') {
      return Severity.WARN
    } else if (lookup.toUpperCase() === 'ERROR') {
      return Severity.ERROR
    } else if (lookup.toUpperCase() === 'FATAL') {
      return Severity.FATAL
    } else {
      _diag.error(`LogLevel ${lookup} not found, default to ERROR`)
      return Severity.ERROR
    }
  }

  /**
   * Lookup a severity.
   * @param severity
   * @returns
   */
  static lookup(severity: number): Severity {
    _diag.trace('Severity::lookup', { severity })
    if (severity >= Severity.TRACE.bottom && severity <= Severity.TRACE.top) {
      return Severity.TRACE
    } else if (severity >= Severity.DEBUG.bottom && severity <= Severity.DEBUG.top) {
      return Severity.DEBUG
    } else if (severity >= Severity.INFO.bottom && severity <= Severity.INFO.top) {
      return Severity.INFO
    } else if (severity >= Severity.WARN.bottom && severity <= Severity.WARN.top) {
      return Severity.WARN
    } else if (severity >= Severity.ERROR.bottom && severity <= Severity.ERROR.top) {
      return Severity.ERROR
    } else if (severity >= Severity.FATAL.bottom && severity <= Severity.FATAL.top) {
      return Severity.FATAL
    } else {
      _diag.error(`LogLevel ${severity} not found, default to ERROR`)
      return Severity.ERROR
    }
  }

  /**
   * Convert to string.
   * @returns
   */
  toString(): string {
    _diag.trace('Severity::toString')
    return this.text
  }

  /**
   * Converts to a severity text.
   * @returns
   */
  toSeverityText(): string {
    _diag.trace('Severity::toSeverityText')
    return this.text
  }

  /**
   * Converts to a severity number.
   * @returns
   */
  toSeverityNumber(): number {
    _diag.trace('Severity::toSeverityNumber')
    return this.top
  }
}
