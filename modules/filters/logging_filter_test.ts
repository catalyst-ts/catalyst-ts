import { type Logger, LoggingAPI } from '@catalyst-ts/logger-api'
import { describe, expect, it } from 'vitest'

import { LoggingFilter } from './logging_filter.ts'

// Test interfaces
interface TestEvent {
  type: string
  value: number
}

interface TestResult {
  processed: boolean
  value: number
}

interface TestContext {
  userId: string
}

describe('LoggingFilter', () => {
  // Test fixtures
  const testEvent: TestEvent = { type: 'test', value: 42 }
  const testResult: TestResult = { processed: true, value: 84 }
  const testContext: TestContext = { userId: '123' }
  const testError = new Error('Test error')

  type Filter = LoggingFilter<TestEvent, TestResult, TestContext>
  const succeed = (filter: Filter) => filter.around(testEvent, testContext, async () => testResult)
  const fail = (filter: Filter, error: unknown = testError) =>
    filter.around(testEvent, testContext, async () => {
      throw error
    })

  describe('Default Logging', () => {
    it('uses the library logger by default', async () => {
      const calls: unknown[][] = []
      const record =
        (level: string) =>
        (...args: unknown[]): void => {
          calls.push([level, ...args])
        }
      const logger: Logger = {
        setSpanContext: record('setSpanContext'),
        clearSpanContext: record('clearSpanContext'),
        trace: record('trace'),
        debug: record('debug'),
        info: record('info'),
        warn: record('warn'),
        error: record('error'),
        fatal: record('fatal'),
        write: record('write'),
      }
      LoggingAPI.setGlobalFactoryProvider({
        getLoggerFactory: (name) => ({
          createLogger: () => {
            calls.push(['create', name])
            return logger
          },
        }),
      })
      try {
        const filter = new LoggingFilter<TestEvent, TestResult, TestContext>()
        await succeed(filter)
        await expect(fail(filter)).rejects.toBe(testError)

        expect(calls).toEqual([
          ['create', '@catalyst-ts/filters'],
          ['info', 'Incoming event', { event: testEvent, context: testContext }, undefined],
          ['info', 'Successful result', { event: testEvent, result: testResult, context: testContext }, undefined],
          ['info', 'Incoming event', { event: testEvent, context: testContext }, undefined],
          ['error', 'Error occurred', { event: testEvent, error: testError, context: testContext }, undefined],
        ])
      } finally {
        LoggingAPI.disable()
      }
    })

    it('uses the given logger, and a handler replaces the logger for its log entry', async () => {
      const calls: unknown[][] = []
      const record =
        (level: string) =>
        (...args: unknown[]): void => {
          calls.push([level, ...args])
        }
      const logger = {
        info: record('info'),
        error: record('error'),
      } as unknown as Logger
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>({
        logger,
        success: record('handler'),
      })
      await succeed(filter)
      await expect(fail(filter)).rejects.toBe(testError)

      expect(calls.map((call) => call[0])).toEqual(['info', 'handler', 'info', 'error'])
    })
  })

  describe('Custom Logging', () => {
    it('should use custom logging handlers when provided', async () => {
      const logs: { message: string; details: unknown }[] = []
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>({
        before: (message, details) => logs.push({ message, details }),
        success: (message, details) => logs.push({ message, details }),
        failure: (message, details) => logs.push({ message, details }),
      })

      await succeed(filter)
      expect(logs).toEqual([
        { message: 'Incoming event', details: { event: testEvent, context: testContext } },
        { message: 'Successful result', details: { event: testEvent, result: testResult, context: testContext } },
      ])

      await expect(fail(filter)).rejects.toBe(testError)
      expect(logs.slice(2)).toEqual([
        { message: 'Incoming event', details: { event: testEvent, context: testContext } },
        { message: 'Error occurred', details: { event: testEvent, error: testError, context: testContext } },
      ])
    })

    it('should handle missing handlers gracefully', async () => {
      const logs: { message: string; details: unknown }[] = []
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>({
        // Only provide success handler
        success: (message, details) => logs.push({ message, details }),
      })

      await succeed(filter)
      await expect(fail(filter)).rejects.toBe(testError)
      expect(logs.map((log) => log.message)).toEqual(['Successful result'])
    })
  })

  describe('Filter Behavior', () => {
    it('should pass the event and the result through unmodified', async () => {
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>({ before: () => {} })
      let seen: TestEvent | undefined

      const result = await filter.around(testEvent, testContext, async (event) => {
        seen = event
        return testResult
      })
      expect(seen).toBe(testEvent)
      expect(result).toBe(testResult)
    })

    it('should log and rethrow values that are not errors', async () => {
      const logs: { message: string; details: unknown }[] = []
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>({
        failure: (message, details) => logs.push({ message, details }),
      })

      await expect(fail(filter, 'plain string')).rejects.toBe('plain string')
      expect(logs).toEqual([
        { message: 'Error occurred', details: { event: testEvent, error: 'plain string', context: testContext } },
      ])
    })
  })

  describe('Error Handling', () => {
    it('should handle logging handler errors gracefully', async () => {
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>({
        before: () => {
          throw new Error('Handler error')
        },
        success: () => {
          throw new Error('Handler error')
        },
      })

      expect(await succeed(filter)).toBe(testResult)
    })
  })
})
