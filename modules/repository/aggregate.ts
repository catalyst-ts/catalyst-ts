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
 * The part of a registry of `@catalyst-ts/registry` that {@link aggregateHealth} uses. The shape is the contract, so
 * this package does not depend on `@catalyst-ts/registry`.
 *
 * @template E - The event type of the registry
 */
export interface HealthRegistry<E = never> {
  list(prefix?: string): (string | symbol)[]
  scopeOf(key: string | symbol): string | undefined
  locate(options: { readonly key: string | symbol; readonly event?: E }): Promise<unknown>
}

/**
 * Options for {@link aggregateHealth}.
 */
export interface AggregateHealthOptions<E = never> {
  /**
   * The keys to check in a registry. The default is all keys that start with `prefix`.
   */
  readonly keys?: readonly (string | symbol)[]
  /** The prefix of the keys to check in a registry. The default is `connection/`. */
  readonly prefix?: string
  /** The event for Event-scoped dependencies. Without it, Event-scoped keys are skipped. */
  readonly event?: E
  /** Gives the current time. The default is `new Date()`. */
  readonly now?: () => Date
}

function isRegistry<E>(source: unknown): source is HealthRegistry<E> {
  const candidate = source as Partial<HealthRegistry<E>>
  return typeof candidate.locate === 'function' && typeof candidate.list === 'function'
}

/**
 * Checks the health of the dependencies and aggregates them. The dependencies are named components
 * (`{ orders: ordersDb, cache }`), or the components of a registry (by default the keys that start with
 * `connection/`). A dependency without `healthCheck()` is not included. A dependency that cannot be located, or
 * whose check throws, is ERROR. The checks run at the same time.
 *
 * @example
 * ```ts
 * const health = await aggregateHealth({ orders: ordersConnection, payments: paymentsConnection })
 * const fromRegistry = await aggregateHealth(registry, { prefix: 'connection/' })
 * ```
 *
 * @param source - The named components, or a registry
 * @param options - For a registry: the keys or prefix, and the event
 * @returns The service health
 */
export async function aggregateHealth<E = never>(
  source: HealthRegistry<E> | Readonly<Record<string, unknown>>,
  options: AggregateHealthOptions<E> = {},
): Promise<ServiceHealth> {
  const entries: [string, () => Promise<unknown>][] = []
  if (isRegistry<E>(source)) {
    for (const key of options.keys ?? source.list(options.prefix ?? 'connection/')) {
      if (source.scopeOf(key) === 'Event' && options.event === undefined) {
        continue
      }
      entries.push([String(key), () => source.locate({ key, event: options.event })])
    }
  } else {
    for (const [name, component] of Object.entries(source)) {
      entries.push([name, async () => component])
    }
  }
  const checked = await Promise.all(
    entries.map(async ([name, locate]): Promise<DependencyHealth | undefined> => {
      try {
        const component = await locate()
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
