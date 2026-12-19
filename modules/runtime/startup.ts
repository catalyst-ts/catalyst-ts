/**
 * A deferred, once-only initialization. See {@link startup}.
 *
 * @template T - The value of the initialization
 */
export interface Startup<T> {
  /**
   * Runs the initialization on the first call, and returns the same result on later calls. Concurrent calls share
   * one run. When the initialization fails, the callers get the error, and the next call runs it again.
   */
  (): Promise<T>

  /**
   * True when the initialization finished without an error.
   */
  readonly done: boolean
}

/**
 * Defines an initialization that runs once, when it is first needed. Use it for the work that a function handler
 * must do before the first event, for example registering components and opening connections. The definition
 * does nothing at import time, so a cold start only pays for it when an event arrives, and a failure is retried
 * on the next event instead of breaking the instance until it is replaced.
 *
 * @example
 * ```typescript
 * const ready = startup(async () => {
 *   registerComponents(registry)
 *   return appConfig()
 * })
 *
 * export async function handler(event: unknown) {
 *   const config = await ready()
 *   // ...
 * }
 * ```
 *
 * @param init - The initialization
 * @returns A function that runs the initialization once
 */
export function startup<T>(init: () => Promise<T>): Startup<T> {
  let result: { readonly value: T } | undefined
  let running: Promise<T> | undefined

  const run = async (): Promise<T> => {
    if (result !== undefined) {
      return result.value
    }
    if (running === undefined) {
      running = (async () => {
        try {
          const value = await init()
          result = { value }
          return value
        } finally {
          running = undefined
        }
      })()
    }
    return await running
  }

  return Object.defineProperty(run, 'done', { get: () => result !== undefined, enumerable: true }) as Startup<T>
}
