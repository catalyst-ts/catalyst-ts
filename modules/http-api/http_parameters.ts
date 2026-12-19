/**
 * Helpers for media type parameters (`; name=value`), shared by the Content-Type and Accept parsers.
 * Internal: not exported from mod.ts.
 */

const TOKEN = /^[!#$%&'*+.^_`|~0-9a-z-]+$/

/**
 * Parses a media type parameter into a lowercase name and its value.
 * See RFC 9110 Section 5.6.6: a parameter is `name=value`, so the '=' is required.
 * Handles quoted values and trims whitespace.
 *
 * @throws Error if the parameter is empty, has no '=', or has a name that is not a valid token.
 */
export function parseParameter(param: string): [string, string] {
  const trimmedParam = param.trim()
  if (trimmedParam === '') {
    throw new Error('Parameter string cannot be empty')
  }
  if (!trimmedParam.includes('=')) {
    throw new Error(`Parameter must be a key=value pair: '${trimmedParam}'`)
  }

  const [key, ...valueParts] = trimmedParam.split('=')
  if (key === undefined || key.trim().length === 0) {
    throw new Error(`Parameter name cannot be empty: '${trimmedParam}'`)
  }
  const trimmedKey = key.trim().toLowerCase()
  if (!TOKEN.test(trimmedKey)) {
    throw new Error(`Invalid parameter name: '${trimmedKey}'`)
  }

  // Join the remainder in case the value contains '=' characters.
  const value = valueParts.join('=').trim()
  return [trimmedKey, unquote(value)]
}

/**
 * Removes surrounding quotes from a string value, if present.
 */
export function unquote(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1)
  }
  return value
}
