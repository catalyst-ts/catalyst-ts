import {
  EventInformation,
  Logger,
  LoggerFactory,
  LoggerFactoryOptions,
  LoggerFactoryProvider,
  LoggerOptions,
  Severity,
} from "./api.ts";
import { _diag } from "./internal.ts";

/**
 * A factory provider that creates NoopLoggerFactory instances.
 */
export class NoopLoggerFactoryProvider implements LoggerFactoryProvider {
  /**
   * Get a factory with the given name.
   *
   * @param name
   * @param version
   * @param options
   * @returns
   */
  getLoggerFactory(
    name: string,
    version?: string,
    options?: LoggerFactoryOptions,
  ): LoggerFactory {
    _diag.trace("NoopLoggerFactoryProvider::getLoggerFactory", {
      name,
      version,
      options,
    });
    _diag.warn("Creating a NoopLoggerFactory, no logs will be emitted");
    return new NoopLoggerFactory();
  }
}

/**
 * A factory that creates NoopLogger instances.
 */
export class NoopLoggerFactory implements LoggerFactory {
  /**
   * Creates a new NoopLogger instance.
   *
   * @param scope
   * @param attributes
   * @returns
   */
  createLogger(options?: LoggerOptions): Logger {
    _diag.trace("NoopLoggerFactory::createLogger", { options });
    return new NoopLogger();
  }
}

/**
 * A logger that does nothing.
 */
export class NoopLogger implements Logger {
  setSpanContext(
    context: { traceId?: string; spanId?: string; traceFlags?: number },
  ): void {
    _diag.trace("NoopLogger::setSpanContext", { context });
  }

  clearSpanContext(): void {
    _diag.trace("NoopLogger::clearSpanContext");
  }

  trace(message: any, details?: any, eventInfo?: EventInformation): void {
    _diag.trace("NoopLogger::trace", { message, details, eventInfo });
  }

  debug(message: any, details?: any, eventInfo?: EventInformation): void {
    _diag.trace("NoopLogger::debug", { message, details, eventInfo });
  }

  info(message: any, details?: any, eventInfo?: EventInformation): void {
    _diag.trace("NoopLogger::info", { message, details, eventInfo });
  }

  warn(message: any, details?: any, eventInfo?: EventInformation): void {
    _diag.trace("NoopLogger::warn", { message, details, eventInfo });
  }

  error(message: any, details?: any, eventInfo?: EventInformation): void {
    _diag.trace("NoopLogger::error", { message, details, eventInfo });
  }

  fatal(message: any, details?: any, eventInfo?: EventInformation): void {
    _diag.trace("NoopLogger::fatal", { message, details, eventInfo });
  }

  write(
    severity: Severity,
    message: any,
    details?: any,
    eventInfo?: EventInformation,
  ): void {
    _diag.trace("NoopLogger::write", { severity, message, details, eventInfo });
  }
}
