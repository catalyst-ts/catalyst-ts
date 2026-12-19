import { beforeEach, describe, expect, it } from 'vitest'

import {
  type EventInformation,
  type Logger,
  type LoggerFactory,
  type LoggerFactoryProvider,
  LoggingAPI,
  Severity,
} from './api.ts'

// Mock Logger implementation
class MockLogger implements Logger {
  public logs: Array<{
    severity: Severity
    message: any
    details?: any
    eventInfo?: EventInformation
  }> = []
  private spanContext?: {
    traceId?: string
    spanId?: string
    traceFlags?: number
  }

  setSpanContext(context: { traceId?: string; spanId?: string; traceFlags?: number }): void {
    this.spanContext = context
  }

  clearSpanContext(): void {
    this.spanContext = undefined
  }

  write(severity: Severity, message: any, details?: any, eventInfo?: EventInformation): void {
    this.logs.push({ severity, message, details, eventInfo })
  }

  trace(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.TRACE, message, details, eventInfo)
  }

  debug(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.DEBUG, message, details, eventInfo)
  }

  info(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.INFO, message, details, eventInfo)
  }

  warn(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.WARN, message, details, eventInfo)
  }

  error(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.ERROR, message, details, eventInfo)
  }

  fatal(message: any, details?: any, eventInfo?: EventInformation): void {
    this.write(Severity.FATAL, message, details, eventInfo)
  }
}

// Mock LoggerFactory implementation
class MockLoggerFactory implements LoggerFactory {
  createLogger(): Logger {
    return new MockLogger()
  }
}

// Mock LoggerFactoryProvider implementation
class MockLoggerFactoryProvider implements LoggerFactoryProvider {
  getLoggerFactory(): LoggerFactory {
    return new MockLoggerFactory()
  }
}

describe('LoggingAPI', () => {
  let mockProvider: MockLoggerFactoryProvider

  beforeEach(() => {
    mockProvider = new MockLoggerFactoryProvider()
  })

  describe('provider management', () => {
    it('should set and get provider correctly', () => {
      const result = LoggingAPI.setGlobalFactoryProvider(mockProvider)
      expect(result, 'setGlobalFactoryProvider should return true').toEqual(true)

      const retrievedProvider = LoggingAPI.getFactoryProvider()
      expect(retrievedProvider, 'getFactoryProvider should return the set provider').toBe(mockProvider)
    })
  })

  describe('logger creation and usage', () => {
    beforeEach(() => {
      LoggingAPI.setGlobalFactoryProvider(mockProvider)
    })

    it('should create and use logger correctly', () => {
      const factory = LoggingAPI.getLoggerFactory('test-logger', '1.0.0')
      expect(factory, 'getLoggerFactory should return a logger factory').toBeDefined()

      const logger = factory.createLogger()
      expect(logger, 'createLogger should return a logger').toBeDefined()

      const mockLogger = logger as MockLogger
      logger.info('test message', { detail: 'test' })

      expect(mockLogger.logs[0].severity, 'logger should use correct severity level').toEqual(Severity.INFO)
      expect(mockLogger.logs[0].message, 'logger should record message correctly').toEqual('test message')
      expect(mockLogger.logs[0].details, 'logger should record details correctly').toEqual({ detail: 'test' })
    })

    it('should handle all severity levels', () => {
      const logger = LoggingAPI.getLoggerFactory('test-logger').createLogger() as MockLogger

      const testMessage = 'test message'
      const testDetails = { detail: 'test' }

      logger.trace(testMessage, testDetails)
      logger.debug(testMessage, testDetails)
      logger.info(testMessage, testDetails)
      logger.warn(testMessage, testDetails)
      logger.error(testMessage, testDetails)
      logger.fatal(testMessage, testDetails)

      const expectedSeverities = [
        Severity.TRACE,
        Severity.DEBUG,
        Severity.INFO,
        Severity.WARN,
        Severity.ERROR,
        Severity.FATAL,
      ]

      logger.logs.forEach((log, index) => {
        expect(log.severity, `logger should record ${expectedSeverities[index].toString()} severity correctly`).toEqual(
          expectedSeverities[index],
        )
      })
    })
  })

  describe('span context management', () => {
    let logger: MockLogger

    beforeEach(() => {
      LoggingAPI.setGlobalFactoryProvider(mockProvider)
      logger = LoggingAPI.getLoggerFactory('test-logger').createLogger() as MockLogger
    })

    it('should handle span context operations', () => {
      const testContext = {
        traceId: 'test-trace-id',
        spanId: 'test-span-id',
        traceFlags: 1,
      }

      logger.setSpanContext(testContext)
      logger.info('test with span')

      logger.clearSpanContext()
      logger.info('test without span')

      expect(logger.logs.length, 'should record both logs').toEqual(2)
    })
  })

  describe('disable functionality', () => {
    it('should handle disable operation', () => {
      LoggingAPI.setGlobalFactoryProvider(mockProvider)
      LoggingAPI.disable()

      const provider = LoggingAPI.getFactoryProvider()
      const logger = provider.getLoggerFactory('test').createLogger()

      // No-op logger should exist but not throw errors when used
      logger.info('This should not throw')
    })
  })
})
