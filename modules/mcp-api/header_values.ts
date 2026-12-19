import { decodeBase64, encodeBase64 } from './base64.ts'

const BASE64_SENTINEL = /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/
const SENTINEL_LIKE = /^=\?base64\?.*\?=$/s
// Visible ASCII with inner spaces and tabs, and no whitespace at the start or the end
const PLAIN_VALUE = /^[\x21-\x7E](?:[\x20-\x7E\t]*[\x21-\x7E])?$/
const HEADER_VALUE = /^[\x20-\x7E\t]*$/

const utf8Decoder = new TextDecoder('utf-8', { fatal: true })

/**
 * Encodes a value for the `Mcp-Name` and `Mcp-Param-{Name}` headers of the Streamable HTTP transport. A value that is
 * not plain ASCII, or that looks like the sentinel, becomes `=?base64?{value}?=`.
 */
export function encodeMcpHeaderValue(value: string): string {
  if (PLAIN_VALUE.test(value) && !SENTINEL_LIKE.test(value)) {
    return value
  }
  return `=?base64?${encodeBase64(new TextEncoder().encode(value))}?=`
}

/**
 * Decodes an `Mcp-Name` or `Mcp-Param-{Name}` header value.
 *
 * @returns the value, or undefined when it has characters that are not allowed, a malformed base64 sentinel, or
 * base64 that is not UTF-8
 */
export function decodeMcpHeaderValue(value: string): string | undefined {
  const encoded = BASE64_SENTINEL.exec(value)
  if (encoded !== null) {
    try {
      return utf8Decoder.decode(decodeBase64(encoded[1]))
    } catch {
      return undefined
    }
  }
  if (SENTINEL_LIKE.test(value) || !HEADER_VALUE.test(value)) {
    return undefined
  }
  return value
}
