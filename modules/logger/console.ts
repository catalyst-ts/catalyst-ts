import {
  addActiveContext,
  type EventInformation,
  type Logger,
  type LoggerFactory,
  type LoggerFactoryProvider,
  type LoggerOptions,
  LoggingAPI,
  type LogResource,
  Severity,
} from '@catalyst-ts/logger-api'

/**
 * How a log record is written to the console.
 *
 * - `json`: one JSON line, as a string. Use it on Node.js, where a log collector reads stdout and stderr, and on
 *   Lambda with the Text log format.
 * - `object`: the record as one object. Use it on Cloudflare Workers, where Workers Logs indexes the fields of a logged
 *   object, and on Lambda with the JSON log format, where Lambda keeps the object in the `message` field and adds the
 *   request id.
 */
export type ConsoleLogFormat = 'json' | 'object'

/** The console methods that the logger uses. */
export interface ConsoleLike {
  debug(...data: unknown[]): void
  info(...data: unknown[]): void
  warn(...data: unknown[]): void
  error(...data: unknown[]): void
}

/**
 * Options of {@link createConsoleLoggerFactoryProvider}.
 */
export interface ConsoleLoggerOptions {
  /**
   * The lowest severity to write: a {@link Severity} or its name (`trace`, `debug`, `info`, `warn`, `error` or
   * `fatal`, case-insensitive), so `process.env.LOG_LEVEL` works. The default, also for `undefined` and an empty
   * string, is INFO. An unknown name throws, so a typo is found at startup.
   */
  readonly level?: Severity | string | undefined
  /** How a record is written. The default is `json`. */
  readonly format?: ConsoleLogFormat
  /**
   * Leaves out `timestamp` and `level`, for a platform that adds its own (Lambda with the JSON log format, Workers
   * Logs). A time that the caller gives (`observedTimestamp`) is kept. The default is false: each record has both.
   */
  readonly omitTimeAndLevel?: boolean
  /** The resource of the service, for example `{ 'service.name': 'orders' }`. It is added to each record. */
  readonly resource?: LogResource
  /** The console. The default is the global `console`. */
  readonly console?: ConsoleLike
}

/**
 * One log record, as it is written. An `Error` in the message, the details or the attributes becomes
 * `{ name, message, stack, cause }`.
 */
export interface ConsoleLogRecord {
  /** The time of the record, as an ISO 8601 string. Not with `omitTimeAndLevel`, unless the caller gives the time. */
  readonly timestamp?: string
  /** The severity: `TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR` or `FATAL`. Not with `omitTimeAndLevel`. */
  readonly level?: string
  /** The message. An `Error` gives its message, and the error goes in {@link error}. */
  readonly message: unknown
  /** The instrumentation scope of the logger, for example the package name of a library logger. */
  readonly scope?: string
  readonly traceId?: string
  readonly spanId?: string
  /** The attributes of the logger and of the current event (`catalyst.event.id`, ...). */
  readonly attributes?: Record<string, unknown>
  /** The details of the call, when they are not an `Error`. */
  readonly details?: unknown
  /** The error of the call: the message, the details or the `error` field of the details when it is an `Error`. */
  readonly error?: unknown
  readonly resource?: LogResource
}

const LEVELS: Readonly<Record<string, Severity>> = {
  TRACE: Severity.TRACE,
  DEBUG: Severity.DEBUG,
  INFO: Severity.INFO,
  WARN: Severity.WARN,
  ERROR: Severity.ERROR,
  FATAL: Severity.FATAL,
}

function parseLevel(level: Severity | string | undefined): Severity {
  if (level instanceof Severity) {
    return level
  }
  const name = level?.trim().toUpperCase() ?? ''
  if (name === '') {
    return Severity.INFO
  }
  const severity = Object.hasOwn(LEVELS, name) ? LEVELS[name] : undefined
  if (severity === undefined) {
    throw new Error(`Unknown log level '${level}': use trace, debug, info, warn, error or fatal`)
  }
  return severity
}

/**
 * Creates a logger factory provider that writes each log record to the console, as JSON. TRACE and DEBUG go to
 * `console.debug`, INFO to `console.info`, WARN to `console.warn`, and ERROR and FATAL to `console.error`, so the
 * platform knows the level.
 *
 * Each record gets the active trace context and the attributes of the current event (see `addActiveContext` of
 * `@catalyst-ts/logger-api`).
 *
 * @example
 * ```typescript
 * LoggingAPI.setGlobalProvider(createConsoleLoggerFactoryProvider({ level: process.env.LOG_LEVEL }))
 * ```
 */
export function createConsoleLoggerFactoryProvider(options: ConsoleLoggerOptions = {}): LoggerFactoryProvider {
  const settings: Settings = {
    level: parseLevel(options.level),
    format: options.format ?? 'json',
    omitTimeAndLevel: options.omitTimeAndLevel ?? false,
    resource: options.resource,
    console: options.console ?? console,
  }
  const factory: LoggerFactory = {
    createLogger: (loggerOptions: LoggerOptions = {}) => new ConsoleLogger(settings, loggerOptions),
  }
  return { getLoggerFactory: () => factory }
}

/**
 * Sets a console logger factory provider as the global provider of `@catalyst-ts/logger-api`, so the loggers of the
 * libraries and of the application write to the console. Call it once, at startup.
 *
 * @returns The provider
 */
export function registerConsoleLogger(options: ConsoleLoggerOptions = {}): LoggerFactoryProvider {
  const provider = createConsoleLoggerFactoryProvider(options)
  LoggingAPI.setGlobalProvider(provider)
  return provider
}

interface Settings {
  readonly level: Severity
  readonly format: ConsoleLogFormat
  readonly omitTimeAndLevel: boolean
  readonly resource: LogResource | undefined
  readonly console: ConsoleLike
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Error)
}

class ConsoleLogger implements Logger {
  readonly #settings: Settings
  readonly #scope: string | undefined
  readonly #attributes: Record<string, unknown> | undefined
  readonly #resource: LogResource | undefined

  constructor(settings: Settings, options: LoggerOptions) {
    this.#settings = settings
    this.#scope = options.scope
    this.#attributes = options.attributes
    this.#resource = options.resource === undefined ? settings.resource : { ...settings.resource, ...options.resource }
  }

  trace(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.write(Severity.TRACE, message, details, eventInfo)
  }

  debug(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.write(Severity.DEBUG, message, details, eventInfo)
  }

  info(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.write(Severity.INFO, message, details, eventInfo)
  }

  warn(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.write(Severity.WARN, message, details, eventInfo)
  }

  error(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.write(Severity.ERROR, message, details, eventInfo)
  }

  fatal(message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    this.write(Severity.FATAL, message, details, eventInfo)
  }

  write(severity: Severity, message: unknown, details?: unknown, eventInfo?: EventInformation): void {
    if (severity.bottom < this.#settings.level.bottom) {
      return
    }
    const record = this.#record(severity, message, details, addActiveContext(eventInfo))
    const output = this.#settings.format === 'json' ? toJson(record) : toPlain(record)
    const console = this.#settings.console
    if (severity.bottom >= Severity.ERROR.bottom) {
      console.error(output)
    } else if (severity === Severity.WARN) {
      console.warn(output)
    } else if (severity === Severity.INFO) {
      console.info(output)
    } else {
      console.debug(output)
    }
  }

  #record(severity: Severity, message: unknown, details: unknown, eventInfo?: EventInformation): ConsoleLogRecord {
    let error: unknown
    let rest: unknown = details
    if (details instanceof Error) {
      error = details
      rest = undefined
    } else if (isRecord(details) && details.error instanceof Error) {
      const { error: detailsError, ...others } = details
      error = detailsError
      rest = Object.keys(others).length === 0 ? undefined : others
    }
    if (message instanceof Error) {
      error ??= message
    }
    const attributes =
      this.#attributes === undefined && eventInfo?.attributes === undefined
        ? undefined
        : { ...this.#attributes, ...eventInfo?.attributes }
    const context = eventInfo?.context
    const observed = eventInfo?.observedTimestamp
    const omit = this.#settings.omitTimeAndLevel
    const timestamp =
      observed === undefined ? (omit ? undefined : new Date().toISOString()) : new Date(observed).toISOString()
    return {
      ...(timestamp === undefined ? {} : { timestamp }),
      ...(omit ? {} : { level: severity.text }),
      message: message instanceof Error ? message.message : message,
      ...(this.#scope === undefined ? {} : { scope: this.#scope }),
      ...(context?.traceId === undefined ? {} : { traceId: context.traceId }),
      ...(context?.spanId === undefined ? {} : { spanId: context.spanId }),
      ...(attributes === undefined ? {} : { attributes }),
      ...(rest === undefined ? {} : { details: rest }),
      ...(error === undefined ? {} : { error }),
      ...(this.#resource === undefined ? {} : { resource: this.#resource }),
    }
  }
}

const MAX_CAUSE_DEPTH = 5

function errorToJson(error: Error, depth = 0): Record<string, unknown> {
  const { name, message, stack, cause } = error
  // The own fields of an error, such as `code` or `statusCode`
  const fields: Record<string, unknown> = Object.fromEntries(Object.entries(error))
  return {
    ...fields,
    name,
    message,
    ...(stack === undefined ? {} : { stack }),
    ...(cause === undefined || depth >= MAX_CAUSE_DEPTH
      ? {}
      : { cause: cause instanceof Error ? errorToJson(cause, depth + 1) : cause }),
  }
}

function replacer(_key: string, value: unknown): unknown {
  if (value instanceof Error) {
    return errorToJson(value)
  }
  if (typeof value === 'bigint') {
    return value.toString()
  }
  return value
}

/** Writes a record as JSON. A circular reference becomes `"[Circular]"`, so a log call never throws. */
function toJson(record: ConsoleLogRecord): string {
  try {
    return JSON.stringify(record, replacer)
  } catch {
    const seen = new WeakSet<object>()
    return JSON.stringify(record, (key, value: unknown) => {
      const replaced = replacer(key, value)
      if (typeof replaced === 'object' && replaced !== null) {
        if (seen.has(replaced)) {
          return '[Circular]'
        }
        seen.add(replaced)
      }
      return replaced
    })
  }
}

/** The record as a plain object that the console can log: the errors become objects, as in {@link toJson}. */
function toPlain(record: ConsoleLogRecord): unknown {
  return JSON.parse(toJson(record))
}
