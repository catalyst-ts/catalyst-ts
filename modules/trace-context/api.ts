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
}

const NOOP: TraceContextProvider = { active: () => undefined }

// The provider is kept on globalThis, so that two copies of this package in one process share it
const KEY = Symbol.for('@catalyst-ts/trace-context.provider')
const store = globalThis as { [KEY]?: TraceContextProvider }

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
   * Returns the active trace context of the global provider. A provider that throws counts as no active context.
   *
   * @returns The active trace context, or undefined
   */
  active(): TraceContext | undefined {
    try {
      return TraceContextAPI.getProvider().active()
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
