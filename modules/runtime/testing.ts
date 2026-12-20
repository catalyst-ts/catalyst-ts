/**
 * Test doubles for application tests.
 *
 * @module
 */
import type { Config } from './config.ts'
import { createEnvironment, type Environment } from './environment.ts'

/**
 * Returns an environment with the given values only, so a test does not depend on the real environment.
 *
 * @example
 * ```typescript
 * const appConfig = defineConfig(load, { environment: () => createFakeEnvironment({ TABLE_NAME: 'test' }) })
 * ```
 */
export function createFakeEnvironment(values: Readonly<Record<string, string>> = {}): Environment {
  return createEnvironment({ ...values })
}

/**
 * Sets a fake configuration, and returns a function that removes it. The next read after the removal loads the
 * configuration again.
 *
 * @example
 * ```typescript
 * let restore: () => void
 * beforeEach(() => {
 *   restore = fakeConfig(appConfig, { tableName: 'test', pageSize: 10 })
 * })
 * afterEach(() => restore())
 * ```
 */
export function fakeConfig<T>(config: Config<T>, value: T): () => void {
  config.set(value)
  return () => config.reset()
}

/**
 * Loads a configuration from the given values, without the real environment. Use it to test the load function.
 *
 * @example
 * ```typescript
 * expect(() => loadConfig(load, {})).toThrow("Missing environment variable 'TABLE_NAME'")
 * ```
 */
export function loadConfig<T>(load: (env: Environment) => T, values: Readonly<Record<string, string>> = {}): T {
  return load(createFakeEnvironment(values))
}
