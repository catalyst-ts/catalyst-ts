import type { ComponentKey, EventContext, Registry } from '@catalyst-ts/registry'

import { type HealthStatus, HealthStatus as Status, isHealthCheckable } from './health.ts'

/**
 * The health of one dependency in a {@link ServiceHealth}.
 */
export interface DependencyHealth {
  /** The registry key of the dependency. */
  readonly key: string
  readonly status: HealthStatus
  readonly uri?: string
  readonly message?: string
  readonly writable?: boolean
  readonly replica?: boolean
}

/**
 * The health of a service, from the health of its dependencies.
 *
 * - OK: all dependencies are OK (or there are none).
 * - DEGRADED: some dependencies are not OK.
 * - ERROR: no dependency is OK.
 */
export interface ServiceHealth {
  readonly status: Exclude<HealthStatus, 'UNKNOWN'>
  /** False when a dependency is not writable; undefined when no dependency reports it. */
  readonly writable?: boolean
  readonly checkedAt: string
  readonly dependencies: readonly DependencyHealth[]
}

/**
 * Options for {@link aggregateHealth}.
 */
export interface AggregateHealthOptions<E extends EventContext = EventContext> {
  /**
   * The keys to check. The default is all keys that start with `prefix`.
   */
  readonly keys?: readonly ComponentKey[]
  /** The prefix of the keys to check. The default is `connection/`. */
  readonly prefix?: string
  /** The event for Event-scoped dependencies. Without it, Event-scoped keys are skipped. */
  readonly event?: E
  /** Gives the current time. The default is `new Date()`. */
  readonly now?: () => Date
}

/**
 * Checks the health of the dependencies in a registry (by default the keys that start with `connection/`) and
 * aggregates them. A dependency without `healthCheck()` is not included. A dependency that cannot be located, or
 * whose check throws, is ERROR. The checks run at the same time.
 *
 * @param registry - The registry
 * @param options - The keys or prefix, and the event
 * @returns The service health
 */
export async function aggregateHealth<E extends EventContext = EventContext>(
  registry: Registry<E>,
  options: AggregateHealthOptions<E> = {},
): Promise<ServiceHealth> {
  const keys = options.keys ?? registry.list(options.prefix ?? 'connection/')
  const checked = await Promise.all(
    keys.map(async (key): Promise<DependencyHealth | undefined> => {
      const name = String(key)
      if (registry.scopeOf(key) === 'Event' && options.event === undefined) {
        return undefined
      }
      try {
        const component = await registry.locate({ key, event: options.event })
        if (!isHealthCheckable(component)) {
          return undefined
        }
        const health = await component.healthCheck()
        return { key: name, ...health }
      } catch (error: unknown) {
        return {
          key: name,
          status: Status.ERROR,
          message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        }
      }
    }),
  )
  const dependencies = checked.filter((dependency) => dependency !== undefined)

  const failed = dependencies.filter((dependency) => dependency.status !== Status.OK).length
  const status = failed === 0 ? Status.OK : failed === dependencies.length ? Status.ERROR : Status.DEGRADED
  const writableValues = dependencies.map((d) => d.writable).filter((w) => w !== undefined)
  return {
    status,
    ...(writableValues.length === 0 ? {} : { writable: writableValues.every(Boolean) }),
    checkedAt: (options.now?.() ?? new Date()).toISOString(),
    dependencies,
  }
}
