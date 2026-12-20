import {
  addActiveAttributes,
  type EventInformation,
  type Logger,
  type LoggerFactory,
  type LoggerFactoryOptions,
  type LoggerFactoryProvider,
  type LoggerOptions,
  Severity,
} from '@catalyst-ts/logger-api'
import {
  type Attributes,
  type Context,
  logs,
  type LoggerProvider as OtelLoggerProvider,
  ROOT_CONTEXT,
  trace,
} from '@opentelemetry/api'

/**
 * Options of {@link createOtelLoggerFactoryProvider}.
 */
export interface OtelLoggerOptions {
  /** The OpenTelemetry logger provider. The default is the global provider of the Logs API. */
  readonly loggerProvider?: OtelLoggerProvider
  /** The lowest severity to emit. The default is INFO. */
  readonly level?: Severity
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Error)
}

function contextOf(eventInfo: EventInformation | undefined): Context | undefined {
  const explicit = eventInfo?.context
  if (explicit?.traceId === undefined || explicit.spanId === undefined) {
    // The SDK takes the active context, with its span and baggage
    return undefined
  }
  return trace.setSpanContext(ROOT_CONTEXT, {
    traceId: explicit.traceId,
    spanId: explicit.spanId,
    traceFlags: explicit.traceFlags ?? 0,
    isRemote: false,
  })
}

class OtelLogger implements Logger {
  readonly #logger: ReturnType<OtelLoggerProvider['getLogger']>
  readonly #attributes: Attributes
  readonly #level: Severity

  constructor(logger: ReturnType<OtelLoggerProvider['getLogger']>, options: LoggerOptions, level: Severity) {
    this.#logger = logger
    this.#attributes = {
      ...options.attributes,
      ...(options.scope === undefined ? {} : { 'catalyst.logger.scope': options.scope }),
    }
    this.#level = level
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
    if (severity.bottom < this.#level.bottom) {
      return
    }
    let exception: unknown
    let fields: Record<string, unknown> = {}
    if (details instanceof Error) {
      exception = details
    } else if (isRecord(details)) {
      const { error, ...rest } = details
      if (error instanceof Error) {
        exception = error
        fields = rest
      } else {
        fields = details
      }
    } else if (details !== undefined) {
      fields = { details }
    }
    if (message instanceof Error && exception === undefined) {
      exception = message
    }
    this.#logger.emit({
      severityNumber: severity.bottom,
      severityText: severity.text,
      body: message instanceof Error ? message.message : message,
      // The attributes of the current event, as a library logger adds them
      attributes: { ...this.#attributes, ...addActiveAttributes(eventInfo)?.attributes, ...fields },
      ...(exception === undefined ? {} : { exception }),
      ...(eventInfo?.observedTimestamp === undefined
        ? {}
        : { observedTimestamp: new Date(eventInfo.observedTimestamp) }),
      ...(contextOf(eventInfo) === undefined ? {} : { context: contextOf(eventInfo) }),
    })
  }
}

/**
 * A logger factory provider on the OpenTelemetry Logs API: each record goes to an OpenTelemetry logger, with the
 * severity, the message as the body, the details as attributes, and an error in the details (`{ error }`) as the
 * exception. The record has the active span; the SDK adds the resource. Set it with
 * `LoggingAPI.setGlobalFactoryProvider()`, or with {@link registerOtel}.
 */
export function createOtelLoggerFactoryProvider(options: OtelLoggerOptions = {}): LoggerFactoryProvider {
  return new OtelLoggerFactoryProviderImpl(options)
}

class OtelLoggerFactoryProviderImpl implements LoggerFactoryProvider {
  readonly #options: OtelLoggerOptions

  constructor(options: OtelLoggerOptions = {}) {
    this.#options = options
  }

  getLoggerFactory = (name: string, version?: string, options?: LoggerFactoryOptions): LoggerFactory => {
    const provider = this.#options.loggerProvider ?? logs
    const level = this.#options.level ?? Severity.INFO
    return {
      createLogger: (loggerOptions = {}) =>
        new OtelLogger(
          provider.getLogger(
            name,
            version,
            options?.schemaUrl === undefined ? undefined : { schemaUrl: options.schemaUrl },
          ),
          loggerOptions,
          level,
        ),
    }
  }
}
