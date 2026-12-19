import { describe, expect, it } from 'vitest'

import { parseContentType } from './http_content_type.ts'
import { parseParameter, unquote } from './http_parameters.ts'
import { parseAccept } from './request_accept.ts'

describe('Media type parameters', () => {
  it('should parse a name and value', () => {
    expect(parseParameter(' Charset = UTF-8 ')).toEqual(['charset', 'UTF-8'])
  })

  it('should unquote a quoted value and keep = in the value', () => {
    expect(parseParameter('profile="https://example.com/a?b=c"')).toEqual(['profile', 'https://example.com/a?b=c'])
  })

  it('should require the = (RFC 9110 Section 5.6.6)', () => {
    expect(() => parseParameter('flag')).toThrow('Parameter must be a key=value pair')
  })

  it('should reject an empty parameter, an empty name and a name that is not a token', () => {
    expect(() => parseParameter('  ')).toThrow('Parameter string cannot be empty')
    expect(() => parseParameter('=x')).toThrow('Parameter name cannot be empty')
    expect(() => parseParameter('a b=x')).toThrow("Invalid parameter name: 'a b'")
  })

  it('should not unquote a single quote character', () => {
    expect(unquote('"')).toBe('"')
    expect(unquote('""')).toBe('')
  })

  it('should apply the same rules to Content-Type and Accept', () => {
    expect(() => parseContentType('text/plain; flag')).toThrow('Parameter must be a key=value pair')
    expect(() => parseAccept(['text/html;level'])).toThrow('Parameter must be a key=value pair')
  })
})
