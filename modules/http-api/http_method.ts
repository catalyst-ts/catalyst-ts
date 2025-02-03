export type HttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE' | 'CONNECT' | 'OPTIONS' | 'TRACE' | 'PATCH'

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
}

const _validMethods = new Set<string>(Object.values(HttpMethod))

export function validateHttpMethod(method: string): HttpMethod {
  if (typeof method !== 'string') {
    throw new Error('Not a valid http method.')
  }
  const value = method.toUpperCase()
  if (!_validMethods.has(value)) {
    throw new Error('Not a valid http method.')
  }
  return value as HttpMethod
}
