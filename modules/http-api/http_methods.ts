/**
 * HTTP methods.
 */
export type HttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE' | 'CONNECT' | 'OPTIONS' | 'TRACE' | 'PATCH'

/**
 * HTTP methods.
 */
export const HttpMethod = {
  Get: 'GET',
  Head: 'HEAD',
  Post: 'POST',
  Put: 'PUT',
  Delete: 'DELETE',
  Connect: 'CONNECT',
  Options: 'OPTIONS',
  Trace: 'TRACE',
  Patch: 'PATCH',
} as const satisfies Record<string, HttpMethod>

const _validMethods = new Set<string>(Object.values(HttpMethod))

/**
 * Parses a string into an HTTP method.
 * @throws Error if the method is not a valid HTTP method.
 */
export function parseHttpMethod(method: string): HttpMethod {
  if (typeof method !== 'string') {
    throw new Error(`Invalid HTTP method: '${String(method)}'`)
  }
  const value = method.toUpperCase()
  if (!_validMethods.has(value)) {
    throw new Error(`Invalid HTTP method: '${method}'`)
  }
  return value as HttpMethod
}
