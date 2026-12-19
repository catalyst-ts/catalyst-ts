import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type EventInformation, type LoggerFactoryOptions, type LoggerOptions, Severity } from './api.ts'
import { NoopLogger, NoopLoggerFactory, NoopLoggerFactoryProvider } from './noop.ts'
import { _diag } from './internal.ts'

type DiagType = typeof _diag

describe('NoopLoggerFactoryProvider', () => {
  let provider: NoopLoggerFactoryProvider

  beforeEach(() => {
    provider = new NoopLoggerFactoryProvider()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('getLoggerFactory', () => {
    it('should create a NoopLoggerFactory with correct diagnostics', () => {
      const diagTraceSpy = vi.spyOn(_diag, 'trace')
      const diagWarnSpy = vi.spyOn(_diag, 'warn')

      const name = 'test-logger'
      const version = '1.0.0'
      const options: LoggerFactoryOptions = { schemaUrl: 'test-schema' }

      const factory = provider.getLoggerFactory(name, version, options)

      expect(factory).toBeDefined()
      expect(factory instanceof NoopLoggerFactory).toEqual(true)

      // Verify diagnostic logs
      expect(diagTraceSpy).toHaveBeenCalledTimes(1)
      expect(diagTraceSpy).toHaveBeenNthCalledWith(1, 'NoopLoggerFactoryProvider::getLoggerFactory', {
        name,
        version,
        options,
      })
      expect(diagWarnSpy).not.toHaveBeenCalled()
    })

    it('notes the no-op factory at most once, as a debug message', () => {
      const diagDebugSpy = vi.spyOn(_diag, 'debug')
      const diagWarnSpy = vi.spyOn(_diag, 'warn')

      provider.getLoggerFactory('a')
      provider.getLoggerFactory('b')
      new NoopLoggerFactoryProvider().getLoggerFactory('c')

      expect(diagDebugSpy.mock.calls.length).toBeLessThanOrEqual(1)
      expect(diagWarnSpy).not.toHaveBeenCalled()
    })
  })
})

describe('NoopLoggerFactory', () => {
  let factory: NoopLoggerFactory

  beforeEach(() => {
    factory = new NoopLoggerFactory()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('createLogger', () => {
    it('should create a NoopLogger with correct diagnostics', () => {
      const diagTraceSpy = vi.spyOn(_diag, 'trace')

      const options: LoggerOptions = {
        scope: 'test-scope',
        attributes: { key: 'value' },
      }

      const logger = factory.createLogger(options)

      expect(logger).toBeDefined()
      expect(logger instanceof NoopLogger).toEqual(true)

      // Verify diagnostic logs
      expect(diagTraceSpy).toHaveBeenCalledTimes(1)
      expect(diagTraceSpy).toHaveBeenNthCalledWith(1, 'NoopLoggerFactory::createLogger', { options })
    })
  })
})

describe('NoopLogger', () => {
  let logger: NoopLogger

  beforeEach(() => {
    logger = new NoopLogger()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('span context operations', () => {
    it('should handle span context operations with correct diagnostics', () => {
      const diagTraceSpy = vi.spyOn(_diag, 'trace')

      const context = {
        traceId: 'test-trace-id',
        spanId: 'test-span-id',
        traceFlags: 1,
      }

      logger.setSpanContext(context)
      logger.clearSpanContext()

      expect(diagTraceSpy).toHaveBeenCalledTimes(2)
      expect(diagTraceSpy).toHaveBeenNthCalledWith(1, 'NoopLogger::setSpanContext', { context })
      expect(diagTraceSpy).toHaveBeenNthCalledWith(2, 'NoopLogger::clearSpanContext')
    })
  })

  describe('logging methods', () => {
    const testCases = [
      { method: 'trace', severity: Severity.TRACE },
      { method: 'debug', severity: Severity.DEBUG },
      { method: 'info', severity: Severity.INFO },
      { method: 'warn', severity: Severity.WARN },
      { method: 'error', severity: Severity.ERROR },
      { method: 'fatal', severity: Severity.FATAL },
    ] as const

    testCases.forEach(({ method }) => {
      it(`should handle ${method} method with correct diagnostics`, () => {
        const diagTraceSpy = vi.spyOn(_diag, 'trace')

        const message = 'test message'
        const details = { key: 'value' }
        const eventInfo: EventInformation = {
          observedTimestamp: new Date(),
        }

        // Call the logging method
        logger[method](message, details, eventInfo)

        // Verify diagnostic logs
        expect(diagTraceSpy).toHaveBeenCalledTimes(1)
        expect(diagTraceSpy).toHaveBeenNthCalledWith(1, `NoopLogger::${method}`, { message, details, eventInfo })
      })
    })

    it('should handle write method with correct diagnostics', () => {
      const diagTraceSpy = vi.spyOn(_diag, 'trace')

      const severity = Severity.INFO
      const message = 'test message'
      const details = { key: 'value' }
      const eventInfo: EventInformation = {
        observedTimestamp: new Date(),
      }

      logger.write(severity, message, details, eventInfo)

      expect(diagTraceSpy).toHaveBeenCalledTimes(1)
      expect(diagTraceSpy).toHaveBeenNthCalledWith(1, 'NoopLogger::write', { severity, message, details, eventInfo })
    })
  })
})
