import { afterEach, describe, expect, it, vi } from 'vitest'

import { _diag, _parseLevel, _warnWithoutAsyncContext } from './internal.ts'

describe('_warnWithoutAsyncContext', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('warns only when the runtime has no async context', () => {
    const warn = vi.spyOn(_diag, 'warn').mockImplementation(() => {})
    _warnWithoutAsyncContext(true)
    expect(warn).not.toHaveBeenCalled()
    _warnWithoutAsyncContext(false)
    expect(warn).toHaveBeenCalledOnce()
    expect(warn.mock.calls[0]?.[0]).toContain('nodejs_compat')
  })
})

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
