import { describe, expect, it } from 'vitest'

import { _parseLevel } from './internal.ts'

describe('_parseLevel', () => {
  it('should order the levels from TRACE to OFF', () => {
    const names = ['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL', 'OFF']
    const values = names.map(_parseLevel)
    expect(values).toEqual([...values].sort((a, b) => a - b))
    expect(new Set(values).size).toBe(names.length)
  })

  it('should ignore case and whitespace', () => {
    expect(_parseLevel('debug')).toBe(_parseLevel('DEBUG'))
    expect(_parseLevel(' Info ')).toBe(_parseLevel('INFO'))
    expect(_parseLevel('off')).toBe(_parseLevel('OFF'))
  })

  it('should use WARN for a missing or unknown value', () => {
    expect(_parseLevel(undefined)).toBe(_parseLevel('WARN'))
    expect(_parseLevel('')).toBe(_parseLevel('WARN'))
    expect(_parseLevel('verbose')).toBe(_parseLevel('WARN'))
    expect(_parseLevel('toString')).toBe(_parseLevel('WARN'))
  })
})
