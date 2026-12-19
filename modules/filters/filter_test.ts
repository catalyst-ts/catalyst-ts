import { describe, expect, it } from 'vitest'
import {
  DefaultFilterChainBuilder,
  type Filter,
  FilterChainConfigError,
  FilterOperationError,
  TargetExecutionError,
} from './filter.ts'

// Test interfaces
interface TestEvent {
  value: number
}

interface TestResult {
  value: number
}

interface TestContext {
  multiplier: number
}

describe('Filter Chain', () => {
  // Test fixtures
  const multiplyFilter: Filter<TestEvent, TestResult, TestContext> = {
    before: async (event, context) => {
      return { value: event.value * context.multiplier }
    },
    success: async (event, result, context) => {
      return { value: result.value * context.multiplier }
    },
    failure: async (event, error, context) => {
      throw error
    },
  }

  const addFilter: Filter<TestEvent, TestResult, TestContext> = {
    before: async (event, context) => {
      return { value: event.value + context.multiplier }
    },
    success: async (event, result, context) => {
      return { value: result.value + context.multiplier }
    },
    failure: async (event, error, context) => {
      throw error
    },
  }

  const errorFilter: Filter<TestEvent, TestResult, TestContext> = {
    before: async () => {
      throw new Error('Before error')
    },
    success: async () => {
      throw new Error('Success error')
    },
    failure: async () => {
      throw new Error('Failure error')
    },
  }

  const testTarget = async (event: TestEvent): Promise<TestResult> => {
    return { value: event.value }
  }

  const errorTarget = async (): Promise<TestResult> => {
    throw new Error('Target error')
  }

  describe('Basic Operations', () => {
    it('should transform events through the filter chain', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(multiplyFilter)
        .addFilter(addFilter)
        .setTarget(testTarget)
        .build()

      const result = await chain.execute({ value: 2 }, { multiplier: 3 })
      expect(result.value).toBe(36) // ((2 * 3 + 3) + 3) * 3
    })

    it('should handle optional handlers gracefully', async () => {
      const passthrough: Filter<TestEvent, TestResult, TestContext> = {}
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(passthrough)
        .setTarget(testTarget)
        .build()

      const result = await chain.execute({ value: 5 }, { multiplier: 2 })
      expect(result.value).toBe(5)
    })
  })

  describe('Configuration Validation', () => {
    it('should require at least one filter', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>().setTarget(testTarget).build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(FilterChainConfigError)
    })

    it('should require a target to be set', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(multiplyFilter)
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(FilterChainConfigError)
    })
  })

  describe('Error Handling', () => {
    it('should handle errors in before handlers', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(Object.assign(errorFilter, { failure: undefined }))
        .setTarget(testTarget)
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(FilterOperationError)
    })

    it('should handle target execution errors', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(multiplyFilter)
        .setTarget(errorTarget)
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(TargetExecutionError)
    })

    it('should handle errors in success handlers', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(multiplyFilter)
        .addFilter(Object.assign(errorFilter, { before: undefined }))
        .setTarget(testTarget as any)
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(FilterOperationError)
    })

    it('should propagate unhandled errors', async () => {
      const unhandledError = new Error('Unhandled error')
      const throwingFilter: Filter<TestEvent, TestResult, TestContext> = {
        before: async () => {
          throw unhandledError
        },
      }

      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(throwingFilter)
        .setTarget(testTarget)
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(FilterOperationError)
    })
  })

  describe('Error Recovery', () => {
    it('should recover from errors using failure handlers', async () => {
      const recoveryFilter: Filter<TestEvent, TestResult, TestContext> = {
        before: async (event) => event,
        success: async (event) => ({ value: event.value }),
        failure: async (event) => ({ value: -event.value }), // Recovers by negating the value
      }

      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(recoveryFilter)
        .setTarget(errorTarget)
        .build()

      const result = await chain.execute({ value: 5 }, { multiplier: 1 })
      expect(result.value).toBe(-5) // Value is negated due to error recovery
    })

    it('should handle cascading error recovery', async () => {
      const firstRecovery: Filter<TestEvent, TestResult, TestContext> = {
        failure: async (event) => {
          return { value: -event.value }
        },
      }

      const secondRecovery: Filter<TestEvent, TestResult, TestContext> = {
        failure: async (event) => {
          return { value: event.value * 2 }
        },
      }

      const chain1 = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(secondRecovery)
        .addFilter(firstRecovery)
        .setTarget(errorTarget)
        .build()

      const result1 = await chain1.execute({ value: 5 }, { multiplier: 1 })
      expect(result1.value).toBe(-5)

      const chain2 = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(firstRecovery)
        .addFilter(secondRecovery)
        .setTarget(errorTarget)
        .build()

      const result2 = await chain2.execute({ value: 5 }, { multiplier: 1 })
      expect(result2.value).toBe(10)
    })

    it('should pass a rethrown error on to outer failure handlers', async () => {
      const seen: unknown[] = []
      const outer: Filter<TestEvent, TestResult, TestContext> = {
        failure: async (event, error) => {
          seen.push(error)
          return { value: -event.value }
        },
      }
      const rethrowing: Filter<TestEvent, TestResult, TestContext> = {
        failure: async (_event, error) => {
          throw error
        },
      }

      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(outer)
        .addFilter(rethrowing)
        .setTarget(errorTarget)
        .build()

      const result = await chain.execute({ value: 5 }, { multiplier: 1 })
      expect(result.value).toBe(-5)
      expect(seen.length).toBe(1)
      expect(seen[0]).toBeInstanceOf(TargetExecutionError)
    })

    it('should throw the original error when every failure handler rethrows it', async () => {
      const rethrowing: Filter<TestEvent, TestResult, TestContext> = {
        failure: async (_event, error) => {
          throw error
        },
      }

      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(rethrowing)
        .addFilter(rethrowing)
        .setTarget(errorTarget)
        .build()

      await expect(chain.execute({ value: 5 }, { multiplier: 1 })).rejects.toThrow(TargetExecutionError)
    })
  })

  describe('Builder', () => {
    it('should not change a chain that was already built when the builder changes', async () => {
      const calls: string[] = []
      const builder = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter({
          before: async (event) => {
            calls.push('first')
            return event
          },
        })
        .setTarget(async (event) => ({ value: event.value }))
      const chain = builder.build()

      builder.addFilter({
        before: async (event) => {
          calls.push('second')
          return event
        },
      })

      await chain.execute({ value: 1 }, { multiplier: 1 })
      expect(calls).toEqual(['first'])
    })
  })

  describe('Type Transformation', () => {
    it('should support transforming event and result types', async () => {
      interface StringEvent {
        text: string
      }

      interface NumberResult {
        value: number
      }

      const transformFilter: Filter<StringEvent, NumberResult, TestContext, TestEvent, TestResult> = {
        before: async (event) => ({ value: event.text.length }),
        success: async (event, result) => ({ value: result.value }),
        failure: async () => ({ value: -1 }),
      }

      const chain = new DefaultFilterChainBuilder<StringEvent, NumberResult, TestContext>()
        .addFilter(transformFilter)
        .setTarget(testTarget)
        .build()

      const result = await chain.execute({ text: 'hello' }, { multiplier: 1 })
      expect(result.value).toBe(5) // Length of "hello"
    })
  })
})
