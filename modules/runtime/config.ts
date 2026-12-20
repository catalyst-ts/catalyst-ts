import { createEnvironment, type Environment } from './environment.ts'

/**
 * A typed configuration that is loaded once, when it is first read. See {@link defineConfig}.
 *
 * @template T - The configuration type
 */
export interface Config<T> {
  /**
   * Returns the configuration. The first call loads it, and a load error is thrown to the caller and not kept, so
   * the next call loads it again.
   */
  (): T

  /**
   * Sets the configuration, for example a fake configuration in a test. It replaces a loaded configuration.
   */
  set(value: T): void

  /**
   * Forgets the configuration, so the next call loads it again.
   */
  reset(): void
}

/**
 * Options for {@link defineConfig}.
 */
export interface ConfigOptions {
  /**
   * Gives the environment to load from. The default is `createEnvironment()` on `process.env`, made at load time.
   */
  readonly environment?: () => Environment
}

/**
 * Defines a typed configuration, loaded from the environment when it is first read. Read all values in the load
 * function, so a missing or invalid value fails at the first read, with the name of the variable, and not later
 * in the middle of an event. The configuration is frozen.
 *
 * @example
 * ```typescript
 * export const appConfig = defineConfig((env) => ({
 *   tableName: env.string('TABLE_NAME'),
 *   pageSize: env.int('PAGE_SIZE', 50),
 * }))
 *
 * const { tableName } = appConfig()
 * ```
 *
 * @param load - Reads the configuration from the environment
 * @param options - The environment to load from
 * @returns The configuration getter
 */
export function defineConfig<T extends object>(load: (env: Environment) => T, options: ConfigOptions = {}): Config<T> {
  let current: { readonly value: T } | undefined

  const get = (): T => {
    if (current === undefined) {
      const env = options.environment?.() ?? createEnvironment()
      current = { value: Object.freeze(load(env)) }
    }
    return current.value
  }

  return Object.assign(get, {
    set(value: T): void {
      current = { value: Object.freeze(value) }
    },
    reset(): void {
      current = undefined
    },
  })
}
