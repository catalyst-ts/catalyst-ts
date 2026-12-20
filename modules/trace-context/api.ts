import { sharedContextVariable } from '@catalyst-ts/async-context'

import type { TraceContext } from './trace_context.ts'

/**
 * Gives the active trace context: the span that the current code runs in. An OpenTelemetry adapter gives the
 * context of the active span. Set it with {@link TraceContextAPI.setGlobalProvider}.
 */
export interface TraceContextProvider {
  /**
   * Returns the active trace context, or undefined when there is no active span.
   */
  active(): TraceContext | undefined

  /**
   * Returns the propagation fields of the active context, for example `traceparent`, `tracestate` and `baggage` from
   * an OpenTelemetry propagator. Optional: without it, a sender writes `traceparent` and `tracestate` from
   * {@link TraceContextProvider.active}.
   */
  carrier?(): Readonly<Record<string, string>> | undefined
}

const NOOP: TraceContextProvider = { active: () => undefined }

// The provider is kept on globalThis, so that two copies of this package in one process share it
const KEY = Symbol.for('@catalyst-ts/trace-context.provider')
const store = globalThis as { [KEY]?: TraceContextProvider }

// The trace context of the caller of the current event, set by the runtime entry points
const incoming = sharedContextVariable<TraceContext>('@catalyst-ts/trace-context.incoming')

/**
 * Access to the global {@link TraceContextProvider}. The core modules use it to get the active trace context for
 * log records, outgoing messages, audit records and error responses, with no dependency on a tracing library.
 * Without a provider, there is no active trace context.
 *
 * @example
 * ```typescript
 * import { trace } from '@opentelemetry/api'
 *
 * TraceContextAPI.setGlobalProvider({
 *   active: () => {
 *     const context = trace.getActiveSpan()?.spanContext()
 *     return context === undefined || !trace.isSpanContextValid(context)
 *       ? undefined
 *       : { ...context, traceState: context.traceState?.serialize() }
 *   },
 * })
 * ```
 */
export const TraceContextAPI = {
  /**
   * Sets the global provider. It replaces the current provider.
   *
   * @param provider The provider of the active trace context
   */
  setGlobalProvider(provider: TraceContextProvider): void {
    store[KEY] = provider
  },

  /**
   * Gets the global provider.
   *
   * @returns The provider. Without a provider, one that has no active trace context.
   */
  getProvider(): TraceContextProvider {
    return store[KEY] ?? NOOP
  },

  /**
   * Returns the active trace context of the global provider. When the provider has none (or there is no provider),
   * it returns the trace context of the caller of the current event (see {@link TraceContextAPI.run}). A provider
   * that throws counts as no active context.
   *
   * @returns The active trace context, or undefined
   */
  active(): TraceContext | undefined {
    let active: TraceContext | undefined
    try {
      active = TraceContextAPI.getProvider().active()
    } catch {
      active = undefined
    }
    return active ?? incoming.get()
  },

  /**
   * Runs a function with the trace context of the caller (from `traceparent` of a request or the propagation fields
   * of a message) as the active trace context, when the provider has none. So logs, audit records and outgoing
   * messages keep the trace id of the caller without OpenTelemetry. The runtime entry points (`createHttpHandler` and
   * `processBatch`) call it for each event.
   *
   * @param traceContext - The trace context of the caller. When it is undefined, the function runs without one.
   * @param fn - The function
   * @returns The result of the function
   */
  run<R>(traceContext: TraceContext | undefined, fn: () => R): R {
    return traceContext === undefined ? fn() : incoming.run(traceContext, fn)
  },

  /**
   * Returns the propagation fields of the active context from the global provider, when it gives them. A provider
   * that throws, or that gives no fields, counts as none.
   *
   * @returns The fields, or undefined
   */
  carrier(): Readonly<Record<string, string>> | undefined {
    try {
      const carrier = TraceContextAPI.getProvider().carrier?.()
      return carrier === undefined || Object.keys(carrier).length === 0 ? undefined : carrier
    } catch {
      return undefined
    }
  },

  /**
   * Removes the global provider.
   */
  disable(): void {
    delete store[KEY]
  },
}
