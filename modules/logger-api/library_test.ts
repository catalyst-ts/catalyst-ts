import { type TraceContext, TraceContextAPI } from '@catalyst-ts/trace-context'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { type Logger, type LoggerFactoryProvider, LoggingAPI, Severity } from './api.ts'
import { getLibraryLogger } from './library.ts'

function recordingProvider(): { provider: LoggerFactoryProvider; calls: unknown[][]; created: unknown[][] } {
  const calls: unknown[][] = []
  const created: unknown[][] = []
  const record =
    (level: string) =>
    (...args: unknown[]): void => {
      calls.push([level, ...args])
    }
  const provider: LoggerFactoryProvider = {
    getLoggerFactory: (name, version) => ({
      createLogger: (options) => {
        created.push([name, version, options])
        const logger: Logger = {
          trace: record('trace'),
          debug: record('debug'),
          info: record('info'),
          warn: record('warn'),
          error: record('error'),
          fatal: record('fatal'),
          write: record('write'),
        }
        return logger
      },
    }),
  }
  return { provider, calls, created }
}

describe('getLibraryLogger', () => {
  afterEach(() => {
    LoggingAPI.disable()
    vi.restoreAllMocks()
  })

  it('sends logs to the provider that the application sets after the logger was created', () => {
    const logger = getLibraryLogger('@catalyst-ts/example', { version: '1.2.3', attributes: { a: 1 } })
    logger.info('before the provider is set')

    const { provider, calls, created } = recordingProvider()
    LoggingAPI.setGlobalFactoryProvider(provider)
    logger.info('hello', { key: 'value' })
    logger.error('failed')

    expect(created).toEqual([
      ['@catalyst-ts/example', '1.2.3', { attributes: { a: 1 }, scope: '@catalyst-ts/example' }],
    ])
    expect(calls).toEqual([
      ['info', 'hello', { key: 'value' }, undefined],
      ['error', 'failed', undefined, undefined],
    ])
  })

  it('creates the real logger once for each provider', () => {
    const first = recordingProvider()
    LoggingAPI.setGlobalFactoryProvider(first.provider)
    const logger = getLibraryLogger('lib')
    logger.debug('a')
    logger.trace('b')
    expect(first.created).toHaveLength(1)

    const second = recordingProvider()
    LoggingAPI.setGlobalFactoryProvider(second.provider)
    logger.warn('c')
    logger.fatal('d')
    expect(second.created).toHaveLength(1)
    expect(first.calls.map((call) => call[0])).toEqual(['debug', 'trace'])
    expect(second.calls.map((call) => call[0])).toEqual(['warn', 'fatal'])
  })

  it('adds the active trace context at write time, unless the caller gives one', () => {
    const logger = getLibraryLogger('lib')
    const { provider, calls } = recordingProvider()
    LoggingAPI.setGlobalFactoryProvider(provider)
    let active: TraceContext | undefined = { traceId: 't1', spanId: 's1', traceFlags: 1, traceState: 'a=b' }
    TraceContextAPI.setGlobalProvider({ active: () => active })
    try {
      logger.info('m', { k: 1 })
      logger.write(Severity.WARN, 'n', undefined, { attributes: { a: 1 } })
      logger.error('o', undefined, { context: { traceId: 'own' } })
      active = undefined
      logger.debug('p')
    } finally {
      TraceContextAPI.disable()
    }

    const context = { traceId: 't1', spanId: 's1', traceFlags: 1 }
    expect(calls).toEqual([
      ['info', 'm', { k: 1 }, { context }],
      ['write', Severity.WARN, 'n', undefined, { attributes: { a: 1 }, context }],
      ['error', 'o', undefined, { context: { traceId: 'own' } }],
      ['debug', 'p', undefined, undefined],
    ])
  })
})
