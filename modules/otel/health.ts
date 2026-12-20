import { type MeterProvider, metrics } from '@opentelemetry/api'
import { INSTRUMENTATION_SCOPE } from './scope.ts'

/** The health states, as in `@catalyst-ts/repository`. */
const STATES = ['OK', 'DEGRADED', 'ERROR', 'UNKNOWN'] as const

/**
 * Options of {@link observeHealth}.
 */
export interface ObserveHealthOptions {
  /** The meter provider. The default is the global provider. */
  readonly meterProvider?: MeterProvider
}

/**
 * Reports the health of the service as the `catalyst.health.status` metric, each time the metrics are collected: one
 * series for each state (`catalyst.health.status` attribute `OK`, `DEGRADED`, `ERROR` or `UNKNOWN`), 1 for the
 * current state and 0 for the others. A check that throws reports `UNKNOWN`.
 *
 * The check runs at each collection, so give one that is cheap or cached, for example `aggregateHealth()` of
 * `@catalyst-ts/repository` behind its health-check filter state.
 *
 * @returns A function that stops the reports
 */
export function observeHealth(
  check: () => Promise<{ readonly status: string }> | { readonly status: string },
  options: ObserveHealthOptions = {},
): () => void {
  const gauge = (options.meterProvider ?? metrics.getMeterProvider())
    .getMeter(INSTRUMENTATION_SCOPE)
    .createObservableGauge('catalyst.health.status', {
      description: 'The health of the service: 1 for the current state, 0 for the others.',
    })
  const callback = async (result: { observe(value: number, attributes: Record<string, string>): void }) => {
    let status: string
    try {
      status = (await check()).status
    } catch {
      status = 'UNKNOWN'
    }
    for (const state of STATES) {
      result.observe(state === status ? 1 : 0, { 'catalyst.health.status': state })
    }
  }
  gauge.addCallback(callback)
  return () => gauge.removeCallback(callback)
}
