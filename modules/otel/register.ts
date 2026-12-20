import { LoggingAPI } from '@catalyst-ts/logger-api'
import { TraceContextAPI } from '@catalyst-ts/trace-context'
import { createOtelLoggerFactoryProvider, type OtelLoggerOptions } from './logger.ts'
import { createOtelTraceContextProvider } from './trace_context.ts'

/**
 * Options of {@link registerOtel}.
 */
export interface RegisterOtelOptions {
  /**
   * Send the log records of the catalyst loggers to the OpenTelemetry Logs API, with these options. The default is
   * true. Give false to keep the current logger provider.
   */
  readonly logs?: boolean | OtelLoggerOptions
}

/**
 * Connects the catalyst core to the OpenTelemetry API: the active span becomes the active trace context (for log
 * records, outgoing messages, audit records and error responses), and the log records go to the Logs API. Call it
 * once at startup, after the OpenTelemetry SDK is set up.
 *
 * Spans of requests and messages need {@link createOtelHttpFilter} and {@link createOtelReceiver} too.
 *
 * @returns A function that disconnects the core again
 */
export function registerOtel(options: RegisterOtelOptions = {}): () => void {
  TraceContextAPI.setGlobalProvider(createOtelTraceContextProvider())
  const logs = options.logs ?? true
  if (logs !== false) {
    LoggingAPI.setGlobalFactoryProvider(createOtelLoggerFactoryProvider(logs === true ? {} : logs))
  }
  return () => {
    TraceContextAPI.disable()
    if (logs !== false) {
      LoggingAPI.disable()
    }
  }
}
