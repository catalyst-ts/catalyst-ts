const FROM_ENV: unique symbol = Symbol.for('@catalyst-ts/runtime-cloudflare.fromEnv')

/**
 * A handler or receiver that is made from the bindings of the Worker. Make one with {@link fromEnv}.
 */
export interface FromEnv<Env, T> {
  readonly [FROM_ENV]: (env: Env) => T
}

/**
 * Makes a handler or a receiver from the bindings (`env`) of the Worker. Give the result to `createWorkerFetchHandler`,
 * `createWorkerScheduledHandler` or `createWorkerQueueHandler` in place of the handler or receiver.
 *
 * This keeps the application free of Workers imports: the application gets its ports (repositories, senders,
 * settings) as arguments, and only the entry file of the Worker knows the bindings. The factory runs once for each
 * `env` object, and its result is used again for the next calls with that object.
 *
 * @example
 * ```ts
 * export default {
 *   fetch: createWorkerFetchHandler(fromEnv((env: Env) => createApp(portsOf(env)).http)),
 *   queue: createWorkerQueueHandler(fromEnv((env: Env) => createApp(portsOf(env)).receiver)),
 * }
 * ```
 */
export function fromEnv<Env, T>(factory: (env: Env) => T): FromEnv<Env, T> {
  const objects = new WeakMap<object, T>()
  const values = new Map<unknown, T>()
  return {
    [FROM_ENV]: (env) => {
      const cache = typeof env === 'object' && env !== null ? objects : values
      const key = env as object
      if (cache.has(key)) {
        return cache.get(key) as T
      }
      const made = factory(env)
      cache.set(key, made)
      return made
    },
  }
}

/** Returns the handler or receiver for `env`: from the factory of {@link fromEnv}, or the value itself. */
export function resolveFromEnv<Env, T>(value: T | FromEnv<Env, T>, env: Env): T {
  return typeof value === 'object' && value !== null && FROM_ENV in value ? value[FROM_ENV](env) : value
}
