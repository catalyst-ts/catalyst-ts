import { getLibraryLogger } from '@catalyst-ts/logger-api'

import { type Cleanable, type ConnectionHealth, type HealthCheckable, HealthStatus } from './health.ts'

const logger = getLibraryLogger('@catalyst-ts/repository')

/**
 * Runs code with a client of a connection.
 */
export interface ConnectionTemplate<Client> extends HealthCheckable, Cleanable {
  /**
   * Runs the function with the client. The first call opens the connection.
   */
  execute<Result>(fn: (client: Client) => Promise<Result>): Promise<Result>
}

/**
 * The parts of a connection for {@link createConnectionTemplate}.
 */
export interface ConnectionTemplateOptions<Client> {
  /** Opens the connection and returns the client. Read secrets here, for example with a `CachedToken`. */
  readonly connect: () => Promise<Client>
  /** Closes the client. The default does nothing. */
  readonly disconnect?: (client: Client) => Promise<void>
  /**
   * Checks the connection, for example with `SELECT 1`. It can throw: that is an ERROR. The default reports OK when
   * the connection opens.
   */
  readonly check?: (client: Client) => Promise<ConnectionHealth | undefined>
  /**
   * Decides if an error from `execute()` means that the connection is broken, for example a closed socket or a
   * refused password after a rotation. Then the client is closed, and the next call opens a new connection. The
   * default is false.
   */
  readonly isConnectionError?: (error: unknown) => boolean
  /** A URI that names the dependency in health checks, without credentials. */
  readonly uri?: string
}

/**
 * A connection that opens lazily, once, when it is first used. Concurrent calls share one open, a failed open is not
 * kept, and a broken connection is opened again. It is a component for the registry: register it with Application
 * scope, and its `healthCheck()` and `clean()` are found by {@link aggregateHealth} and at shutdown.
 *
 * @example
 * ```typescript
 * const password = createCachedToken(async () => await secrets.get('orders-db'))
 * const ordersDb = createConnectionTemplate({
 *   connect: async () => await pg.connect({ host, password: await password.get() }),
 *   disconnect: async (client) => await client.end(),
 *   check: async (client) => (await client.query('SELECT 1'), undefined),
 *   isConnectionError: (error) => isAuthError(error),
 *   uri: 'postgres://orders-db/orders',
 * })
 * registry.add('connection/orders-db', Scope.Application, async () => ordersDb)
 * ```
 *
 * @param options - How to open, close and check the connection
 * @returns The connection template
 */
export function createConnectionTemplate<Client>(
  options: ConnectionTemplateOptions<Client>,
): ConnectionTemplate<Client> {
  let client: { readonly value: Client } | undefined
  let opening: Promise<Client> | undefined

  const open = async (): Promise<Client> => {
    if (client !== undefined) {
      return client.value
    }
    if (opening === undefined) {
      opening = (async () => {
        try {
          const value = await options.connect()
          client = { value }
          logger.debug('Connection opened', { uri: options.uri })
          return value
        } finally {
          opening = undefined
        }
      })()
    }
    return await opening
  }

  const close = async (): Promise<void> => {
    const current = client
    client = undefined
    if (current !== undefined) {
      await options.disconnect?.(current.value)
    }
  }

  return {
    async execute<Result>(fn: (client: Client) => Promise<Result>): Promise<Result> {
      const value = await open()
      try {
        return await fn(value)
      } catch (error: unknown) {
        if (options.isConnectionError?.(error) === true && client?.value === value) {
          logger.warn('Connection broken, it opens again on the next call', { uri: options.uri })
          await close().catch((closeError: unknown) => {
            logger.debug('Failed to close a broken connection', { uri: options.uri, error: closeError })
          })
        }
        throw error
      }
    },

    async healthCheck(): Promise<ConnectionHealth> {
      try {
        const value = await open()
        const health = await options.check?.(value)
        return health ?? { status: HealthStatus.OK, uri: options.uri }
      } catch (error: unknown) {
        return {
          status: HealthStatus.ERROR,
          uri: options.uri,
          message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        }
      }
    },

    async clean(): Promise<void> {
      await close()
    },
  }
}
