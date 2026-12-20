/**
 * An optional bridge from catalyst to the OpenTelemetry API (`@opentelemetry/api`, a peer dependency):
 *
 * - `registerOtel()`: the active span becomes the active trace context of the core, and the log records go to the
 *   Logs API.
 * - `createOtelHttpFilter()`: names the server span of auto-instrumentation with the route, or starts one.
 * - `createOtelReceiver()`: a consumer span for each message, with the sender as the parent.
 * - Metrics: `http.server.request.duration`, `messaging.process.duration` and `catalyst.health.status`.
 *
 * It works next to auto-instrumentation, not in place of it. The application sets up the OpenTelemetry SDK.
 *
 * @module
 */
export * from './health.ts'
export * from './http_filter.ts'
export * from './logger.ts'
export * from './receiver.ts'
export * from './register.ts'
export * from './trace_context.ts'
