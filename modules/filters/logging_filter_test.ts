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

  describe('Default Logging', () => {
    it('should use console.log/error by default', async () => {
      const originalLog = console.log
      const originalError = console.error
      const logs: [string, unknown][] = []
      const errors: [string, unknown][] = []

      try {
        console.log = (...args: [string, unknown]) => logs.push(args)
        console.error = (...args: [string, unknown]) => errors.push(args)

        const filter = new LoggingFilter<TestEvent, TestResult, TestContext>()

        // Test before handler
        await filter.before(testEvent, testContext)
        expect(logs.length).toBe(1)
        const [beforeMsg, beforeDetails] = logs[0]
        expect(beforeMsg).toBe('Incoming event')
        expect(beforeDetails).toEqual({ event: testEvent, context: testContext })

        // Test success handler
        await filter.success(testEvent, testResult, testContext)
        expect(logs.length).toBe(2)
        const [successMsg, successDetails] = logs[1]
        expect(successMsg).toBe('Successful result')
        expect(successDetails).toEqual({ event: testEvent, result: testResult, context: testContext })

        // Test failure handler
        try {
          await filter.failure(testEvent, testError, testContext)
        } catch {
          // Expected
        }
        expect(errors.length).toBe(1)
        const [errorMsg, errorDetails] = errors[0]
        expect(errorMsg).toBe('Error occurred')
        expect(errorDetails).toEqual({ event: testEvent, error: testError, context: testContext })
      } finally {
        console.log = originalLog
        console.error = originalError
      }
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

      // Test before handler
      await filter.before(testEvent, testContext)
      expect(logs.length).toBe(1)
      expect(logs[0].message).toBe('Incoming event')
      expect(logs[0].details).toEqual({ event: testEvent, context: testContext })

      // Test success handler
      await filter.success(testEvent, testResult, testContext)
      expect(logs.length).toBe(2)
      expect(logs[1].message).toBe('Successful result')
      expect(logs[1].details).toEqual({ event: testEvent, result: testResult, context: testContext })

      // Test failure handler
      try {
        await filter.failure(testEvent, testError, testContext)
      } catch {
        // Expected
      }
      expect(logs.length).toBe(3)
      expect(logs[2].message).toBe('Error occurred')
      expect(logs[2].details).toEqual({ event: testEvent, error: testError, context: testContext })
    })

    it('should handle missing handlers gracefully', async () => {
      const logs: { message: string; details: unknown }[] = []
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>({
        // Only provide success handler
        success: (message, details) => logs.push({ message, details }),
      })

      // Test before handler (should be no-op)
      await filter.before(testEvent, testContext)
      expect(logs.length).toBe(0)

      // Test success handler (should log)
      await filter.success(testEvent, testResult, testContext)
      expect(logs.length).toBe(1)
      expect(logs[0].message).toBe('Successful result')

      // Test failure handler (should be no-op)
      try {
        await filter.failure(testEvent, testError, testContext)
      } catch {
        // Expected
      }
      expect(logs.length).toBe(1) // Still 1, no new logs
    })
  })

  describe('Filter Behavior', () => {
    it('should pass through events and results unmodified', async () => {
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>()

      // Test before handler
      const resultEvent = await filter.before(testEvent, testContext)
      expect(resultEvent).toBe(testEvent)

      // Test success handler
      const resultResult = await filter.success(testEvent, testResult, testContext)
      expect(resultResult).toBe(testResult)
    })

    it('should rethrow errors', async () => {
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>()

      await expect(filter.failure(testEvent, testError, testContext)).rejects.toBe(testError)
    })

    it('should log and rethrow values that are not errors', async () => {
      const logs: { message: string; details: unknown }[] = []
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>({
        failure: (message, details) => logs.push({ message, details }),
      })

      await expect(filter.failure(testEvent, 'plain string', testContext)).rejects.toBe('plain string')
      expect(logs).toEqual([
        { message: 'Error occurred', details: { event: testEvent, error: 'plain string', context: testContext } },
      ])
    })
  })

  describe('Error Handling', () => {
    it('should handle logging handler errors gracefully', async () => {
      const handlerError = new Error('Handler error')
      const filter = new LoggingFilter<TestEvent, TestResult, TestContext>({
        before: () => {
          throw handlerError
        },
      })

      // Should not throw even if logging handler fails
      const result = await filter.before(testEvent, testContext)
      expect(result).toBe(testEvent)
    })
  })
})
