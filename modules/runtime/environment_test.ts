import { describe, expect, it } from 'vitest'

import { createEnvironment, EnvironmentError } from './environment.ts'

const env = createEnvironment({
  NAME: 'orders',
  EMPTY: '  ',
  PORT: '8080',
  NEGATIVE: '-3',
  BAD_INT: '8080abc',
  FLOAT: '1.5',
  HUGE: '9007199254740993',
  TRUE: 'Yes',
  FALSE: 'off',
  BAD_BOOL: 'maybe',
  LIST: ' a, b ,,c ',
  URL: 'https://example.com/path',
  BAD_URL: 'not a url',
  LEVEL: 'debug',
})

describe('environment', () => {
  it('reads strings, and treats an empty value as missing', () => {
    expect(env.string('NAME')).toBe('orders')
    expect(env.optional('EMPTY')).toBeUndefined()
    expect(env.has('EMPTY')).toBe(false)
    expect(env.has('NAME')).toBe(true)
    expect(env.string('EMPTY', 'default')).toBe('default')
    expect(() => env.string('MISSING')).toThrow(
      new EnvironmentError('MISSING', "Missing environment variable 'MISSING'"),
    )
  })

  it('reads integers and numbers', () => {
    expect(env.int('PORT')).toBe(8080)
    expect(env.int('NEGATIVE')).toBe(-3)
    expect(env.int('MISSING', 5)).toBe(5)
    expect(() => env.int('BAD_INT')).toThrow("Environment variable 'BAD_INT' must be an integer: '8080abc'")
    expect(() => env.int('FLOAT')).toThrow("Environment variable 'FLOAT' must be an integer: '1.5'")
    expect(() => env.int('HUGE')).toThrow('must be an integer')
    expect(env.number('FLOAT')).toBe(1.5)
    expect(() => env.number('NAME')).toThrow("Environment variable 'NAME' must be a number: 'orders'")
  })

  it('reads booleans', () => {
    expect(env.boolean('TRUE')).toBe(true)
    expect(env.boolean('FALSE')).toBe(false)
    expect(env.boolean('MISSING', true)).toBe(true)
    expect(() => env.boolean('BAD_BOOL')).toThrow("Environment variable 'BAD_BOOL' must be a boolean: 'maybe'")
  })

  it('reads lists, URLs and allowed values', () => {
    expect(env.array('LIST')).toEqual(['a', 'b', 'c'])
    expect(env.array('NAME', undefined, ';')).toEqual(['orders'])
    expect(env.array('MISSING', ['x'])).toEqual(['x'])
    expect(env.url('URL').pathname).toBe('/path')
    expect(() => env.url('BAD_URL')).toThrow("Environment variable 'BAD_URL' must be a URL: 'not a url'")
    expect(env.oneOf('LEVEL', ['debug', 'info'])).toBe('debug')
    expect(env.oneOf('MISSING', ['debug', 'info'], 'info')).toBe('info')
    expect(() => env.oneOf('NAME', ['debug', 'info'])).toThrow(
      "Environment variable 'NAME' must be one of 'debug', 'info': 'orders'",
    )
  })

  it('uses process.env by default', () => {
    process.env.CATALYST_RUNTIME_TEST = 'from-process'
    try {
      expect(createEnvironment().string('CATALYST_RUNTIME_TEST')).toBe('from-process')
    } finally {
      delete process.env.CATALYST_RUNTIME_TEST
    }
  })
})
