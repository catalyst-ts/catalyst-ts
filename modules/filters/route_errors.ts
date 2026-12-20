/**
 * The route of each error that a router target threw. A WeakMap does not change the error object (which belongs to
 * the target, and may be frozen or shared), keeps `instanceof` checks working, and does not keep the error alive.
 * It is kept on globalThis, so that a router and `getErrorRoute` from two copies of this package share it.
 */
const KEY = Symbol.for('@catalyst-ts/filters.errorRoutes')
const store = globalThis as { [KEY]?: WeakMap<object, string> }
store[KEY] ??= new WeakMap()
const errorRoutes: WeakMap<object, string> = store[KEY]

/**
 * Records the route of an error that a router target threw. The first route is kept, so with nested routers the
 * route is the one of the router nearest to the target.
 * @internal
 */
function setErrorRoute(error: object, route: string): void {
  if (!errorRoutes.has(error)) {
    errorRoutes.set(error, route)
  }
}

/**
 * Returns the route of the target that threw the error, when a router from `createContentBasedRouter` or `createDynamicRouter` executed it,
 * or undefined.
 */
export function getErrorRoute(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null ? errorRoutes.get(error) : undefined
}

/**
 * Rethrows an error that a router target threw. An Error is thrown as it is, without changes. Any other value is
 * wrapped in an Error with the value as its cause. The route can be read with `getErrorRoute`.
 * @internal
 */
export function routeTargetError(error: unknown, route: string): Error {
  const thrown =
    error instanceof Error ? error : new Error(`Target execution failed for route: '${route}'`, { cause: error })
  setErrorRoute(thrown, route)
  return thrown
}
