/**
 * A value for one chain of async work: the value that `run()` sets is the value of `get()` in all the code that
 * `fn` starts, also after `await`, in timers and in promise callbacks. Concurrent chains do not see each other's
 * values. It has the shape of `AsyncContext.Variable` of the TC39 proposal.
 *
 * @template T - The value type
 */
export interface ContextVariable<T> {
  /**
   * Runs the function with the value. When the function returns, the value before is active again.
   *
   * @param value - The value for the code that the function starts
   * @param fn - The function
   * @returns The result of the function
   */
  run<R>(value: T, fn: () => R): R
  /**
   * Returns the value of the current chain, or undefined outside `run()`.
   */
  get(): T | undefined
}

/** The part of `AsyncLocalStorage` and of `AsyncContext.Variable` that this package uses. */
interface Storage<T> {
  run<R>(value: T, fn: () => R): R
  get(): T | undefined
}

type StorageFactory = <T>() => Storage<T> | undefined

interface AsyncContextVariableConstructor {
  new <T>(): { run<R>(value: T, fn: () => R): R; get(): T | undefined }
}

interface AsyncLocalStorageConstructor {
  new <T>(): { run<R>(store: T, fn: () => R): R; getStore(): T | undefined }
}

/**
 * Finds the async context of the runtime: `AsyncContext.Variable` when the runtime has the TC39 proposal, otherwise
 * `AsyncLocalStorage` from `node:async_hooks` (Node, Deno, Bun, and Cloudflare Workers with `nodejs_compat` or
 * `nodejs_als`). It uses `process.getBuiltinModule()`, so the import of this package never fails on a runtime
 * without `node:async_hooks`.
 */
function findStorage(): StorageFactory | undefined {
  const AsyncContext = (globalThis as { AsyncContext?: { Variable?: AsyncContextVariableConstructor } }).AsyncContext
  const Variable = AsyncContext?.Variable
  if (typeof Variable === 'function') {
    return <T>() => new Variable<T>()
  }
  let AsyncLocalStorage: AsyncLocalStorageConstructor | undefined
  try {
    const process = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process
    const hooks = process?.getBuiltinModule?.('node:async_hooks') as
      | { AsyncLocalStorage?: AsyncLocalStorageConstructor }
      | undefined
    AsyncLocalStorage = hooks?.AsyncLocalStorage
  } catch {
    AsyncLocalStorage = undefined
  }
  if (typeof AsyncLocalStorage !== 'function') {
    return undefined
  }
  const Storage = AsyncLocalStorage
  return <T>(): Storage<T> => {
    const storage = new Storage<T>()
    return {
      run: <R>(value: T, fn: () => R): R => storage.run(value, fn),
      get: (): T | undefined => storage.getStore(),
    }
  }
}

const storageFactory = findStorage()

/**
 * True when the runtime has an async context. When it is false, `run()` only calls the function, and `get()` always
 * gives undefined: the values are not available, but nothing fails. There is no fallback that works only for
 * synchronous code, because it would give the values of one event to another.
 */
export const asyncContextSupported: boolean = storageFactory !== undefined

/**
 * Makes a context variable from a storage, or one that keeps no value.
 * @internal
 */
export function _variableOf<T>(storage: Storage<T> | undefined): ContextVariable<T> {
  if (storage === undefined) {
    return Object.freeze({ run: <R>(_value: T, fn: () => R): R => fn(), get: (): T | undefined => undefined })
  }
  return Object.freeze({
    run: <R>(value: T, fn: () => R): R => storage.run(value, fn),
    get: (): T | undefined => storage.get(),
  })
}

/**
 * Creates a context variable for one module or one object, for example the state of one registry.
 *
 * @template T - The value type
 * @returns A new variable
 */
export function createContextVariable<T>(): ContextVariable<T> {
  return _variableOf(storageFactory?.<T>())
}

// The shared variables are kept on globalThis, so that two copies of a package in one process share them
const KEY = Symbol.for('@catalyst-ts/async-context.variables')
const store = globalThis as { [KEY]?: Map<string, ContextVariable<unknown>> }
store[KEY] ??= new Map()
const shared: Map<string, ContextVariable<unknown>> = store[KEY]

/**
 * Returns the context variable with this name, and creates it on the first call. Two copies of a package in one
 * process get the same variable, so a value that one copy sets is the value that the other copy reads. Use the
 * package name in the name, for example `@catalyst-ts/audit.record`.
 *
 * All callers with one name must use one value type: the type parameter is not checked.
 *
 * @template T - The value type
 * @param name - The name of the variable
 * @returns The variable
 */
export function sharedContextVariable<T>(name: string): ContextVariable<T> {
  let variable = shared.get(name)
  if (variable === undefined) {
    variable = createContextVariable<unknown>()
    shared.set(name, variable)
  }
  return variable as ContextVariable<T>
}
