/**
 * The health of a connection or a service.
 *
 * - OK: it works.
 * - DEGRADED: it works, but not fully, for example a read-only replica or a slow response.
 * - ERROR: it does not work.
 * - UNKNOWN: it was not checked or the check could not decide.
 */
export type HealthStatus = 'OK' | 'DEGRADED' | 'ERROR' | 'UNKNOWN'

/**
 * The health of a connection or a service.
 */
export const HealthStatus = {
  OK: 'OK',
  DEGRADED: 'DEGRADED',
  ERROR: 'ERROR',
  UNKNOWN: 'UNKNOWN',
} as const satisfies Record<string, HealthStatus>

/**
 * The result of the health check of one connection.
 */
export interface ConnectionHealth {
  readonly status: HealthStatus
  /** A URI that names the dependency, without credentials, for example `postgres://orders-db:5432/orders`. */
  readonly uri?: string
  readonly message?: string
  /** False when the connection can only read, for example during a failover. */
  readonly writable?: boolean
  /** True when the connection goes to a replica. */
  readonly replica?: boolean
}

/**
 * A component that can check its own health, usually a connection.
 */
export interface HealthCheckable {
  healthCheck(): Promise<ConnectionHealth>
}

/**
 * A component that holds resources, for example open connections, and can release them at shutdown.
 */
export interface Cleanable {
  clean(): Promise<void>
}

/**
 * Returns true when the value has a `healthCheck()` method.
 */
export function isHealthCheckable(value: unknown): value is HealthCheckable {
  return typeof (value as HealthCheckable | undefined)?.healthCheck === 'function'
}

/**
 * Returns true when the value has a `clean()` method.
 */
export function isCleanable(value: unknown): value is Cleanable {
  return typeof (value as Cleanable | undefined)?.clean === 'function'
}
