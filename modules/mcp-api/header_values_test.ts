import { describe, expect, it } from 'vitest'
import { decodeMcpHeaderValue, encodeMcpHeaderValue } from './header_values.ts'

describe('MCP header values', () => {
  it('keeps plain ASCII values', () => {
    expect(encodeMcpHeaderValue('us-west1')).toBe('us-west1')
    expect(encodeMcpHeaderValue('a b\tc')).toBe('a b\tc')
    expect(decodeMcpHeaderValue('us-west1')).toBe('us-west1')
  })

  it('encodes other values as base64', () => {
    expect(encodeMcpHeaderValue('Hello, 世界')).toBe('=?base64?SGVsbG8sIOS4lueVjA==?=')
    expect(encodeMcpHeaderValue(' padded ')).toBe('=?base64?IHBhZGRlZCA=?=')
    expect(encodeMcpHeaderValue('line1\nline2')).toBe('=?base64?bGluZTEKbGluZTI=?=')
    expect(encodeMcpHeaderValue('')).toBe('=?base64??=')
    // A value that looks like the sentinel is encoded, so that it decodes to itself
    expect(encodeMcpHeaderValue('=?base64?literal?=')).toBe('=?base64?PT9iYXNlNjQ/bGl0ZXJhbD89?=')
  })

  it('decodes what it encodes', () => {
    for (const value of [
      'plain',
      'Hello, 世界',
      ' padded ',
      'line1\nline2',
      '',
      '=?base64?literal?=',
      '😀'.repeat(20),
    ]) {
      expect(decodeMcpHeaderValue(encodeMcpHeaderValue(value))).toBe(value)
    }
  })

  it('rejects invalid values', () => {
    expect(decodeMcpHeaderValue('=?base64?not base64?=')).toBeUndefined()
    expect(decodeMcpHeaderValue('=?base64?A?=')).toBeUndefined()
    expect(decodeMcpHeaderValue('bad\u0001value')).toBeUndefined()
    expect(decodeMcpHeaderValue('caf\u00e9')).toBeUndefined()
    // Valid base64, but not UTF-8
    expect(decodeMcpHeaderValue('=?base64?/w==?=')).toBeUndefined()
  })
})
