import { AsyncLocalStorage } from 'node:async_hooks'

import { describe, expect, it } from 'vitest'
import {
  asFilter,
  DefaultFilterChainBuilder,
  type Filter,
  type FilterFn,
  FilterChainConfigError,
  FilterOperationError,
  type PhaseHandlers,
  phaseFilter,
  TargetExecutionError,
  unwrap,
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
  const multiplyFilter: PhaseHandlers<TestEvent, TestResult, TestContext> = {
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

  const addFilter: PhaseHandlers<TestEvent, TestResult, TestContext> = {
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

  const errorFilter: PhaseHandlers<TestEvent, TestResult, TestContext> = {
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
        .addFilter(phaseFilter(multiplyFilter))
        .addFilter(phaseFilter(addFilter))
        .setTarget(testTarget)
        .build()

      const result = await chain.execute({ value: 2 }, { multiplier: 3 })
      expect(result.value).toBe(36) // ((2 * 3 + 3) + 3) * 3
    })

    it('should handle optional handlers gracefully', async () => {
      const passthrough: PhaseHandlers<TestEvent, TestResult, TestContext> = {}
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(phaseFilter(passthrough))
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
        .addFilter(phaseFilter(multiplyFilter))
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(FilterChainConfigError)
    })
  })

  describe('Error Handling', () => {
    it('should handle errors in before handlers', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(phaseFilter(Object.assign(errorFilter, { failure: undefined })))
        .setTarget(testTarget)
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(FilterOperationError)
    })

    it('should handle target execution errors', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(phaseFilter(multiplyFilter))
        .setTarget(errorTarget)
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(TargetExecutionError)
    })

    it('should handle errors in success handlers', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(phaseFilter(multiplyFilter))
        .addFilter(phaseFilter(Object.assign(errorFilter, { before: undefined })))
        .setTarget(testTarget as any)
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(FilterOperationError)
    })

    it('should propagate unhandled errors', async () => {
      const unhandledError = new Error('Unhandled error')
      const throwingFilter: PhaseHandlers<TestEvent, TestResult, TestContext> = {
        before: async () => {
          throw unhandledError
        },
      }

      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(phaseFilter(throwingFilter))
        .setTarget(testTarget)
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 2 })).rejects.toThrow(FilterOperationError)
    })
  })

  describe('Error Recovery', () => {
    it('should recover from errors using failure handlers', async () => {
      const recoveryFilter: PhaseHandlers<TestEvent, TestResult, TestContext> = {
        before: async (event) => event,
        success: async (event) => ({ value: event.value }),
        failure: async (event) => ({ value: -event.value }), // Recovers by negating the value
      }

      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(phaseFilter(recoveryFilter))
        .setTarget(errorTarget)
        .build()

      const result = await chain.execute({ value: 5 }, { multiplier: 1 })
      expect(result.value).toBe(-5) // Value is negated due to error recovery
    })

    it('should handle cascading error recovery', async () => {
      const firstRecovery: PhaseHandlers<TestEvent, TestResult, TestContext> = {
        failure: async (event) => {
          return { value: -event.value }
        },
      }

      const secondRecovery: PhaseHandlers<TestEvent, TestResult, TestContext> = {
        failure: async (event) => {
          return { value: event.value * 2 }
        },
      }

      const chain1 = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(phaseFilter(secondRecovery))
        .addFilter(phaseFilter(firstRecovery))
        .setTarget(errorTarget)
        .build()

      const result1 = await chain1.execute({ value: 5 }, { multiplier: 1 })
      expect(result1.value).toBe(-5)

      const chain2 = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(phaseFilter(firstRecovery))
        .addFilter(phaseFilter(secondRecovery))
        .setTarget(errorTarget)
        .build()

      const result2 = await chain2.execute({ value: 5 }, { multiplier: 1 })
      expect(result2.value).toBe(10)
    })

    it('should pass a rethrown error on to outer failure handlers', async () => {
      const seen: unknown[] = []
      const outer: PhaseHandlers<TestEvent, TestResult, TestContext> = {
        failure: async (event, error) => {
          seen.push(error)
          return { value: -event.value }
        },
      }
      const rethrowing: PhaseHandlers<TestEvent, TestResult, TestContext> = {
        failure: async (_event, error) => {
          throw error
        },
      }

      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(phaseFilter(outer))
        .addFilter(phaseFilter(rethrowing))
        .setTarget(errorTarget)
        .build()

      const result = await chain.execute({ value: 5 }, { multiplier: 1 })
      expect(result.value).toBe(-5)
      expect(seen.length).toBe(1)
      expect(seen[0]).toBeInstanceOf(TargetExecutionError)
    })

    it('should throw the original error when every failure handler rethrows it', async () => {
      const rethrowing: PhaseHandlers<TestEvent, TestResult, TestContext> = {
        failure: async (_event, error) => {
          throw error
        },
      }

      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(phaseFilter(rethrowing))
        .addFilter(phaseFilter(rethrowing))
        .setTarget(errorTarget)
        .build()

      await expect(chain.execute({ value: 5 }, { multiplier: 1 })).rejects.toThrow(TargetExecutionError)
    })
  })

  describe('Builder', () => {
    it('should not change a chain that was already built when the builder changes', async () => {
      const calls: string[] = []
      const builder = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(
          phaseFilter({
            before: async (event) => {
              calls.push('first')
              return event
            },
          }),
        )
        .setTarget(async (event) => ({ value: event.value }))
      const chain = builder.build()

      builder.addFilter(
        phaseFilter({
          before: async (event) => {
            calls.push('second')
            return event
          },
        }),
      )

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

      const transformFilter: PhaseHandlers<StringEvent, NumberResult, TestContext, TestEvent, TestResult> = {
        before: async (event) => ({ value: event.text.length }),
        success: async (event, result) => ({ value: result.value }),
        failure: async () => ({ value: -1 }),
      }

      const chain = new DefaultFilterChainBuilder<StringEvent, NumberResult, TestContext>()
        .addFilter(phaseFilter(transformFilter))
        .setTarget(testTarget)
        .build()

      const result = await chain.execute({ text: 'hello' }, { multiplier: 1 })
      expect(result.value).toBe(5) // Length of "hello"
    })
  })

  describe('around', () => {
    const target = async (event: TestEvent): Promise<TestResult> => ({ value: event.value })

    it('keeps the filter on the stack, so an async context reaches the rest of the chain', async () => {
      const storage = new AsyncLocalStorage<string>()
      const seen: (string | undefined)[] = []
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter({ around: (event, _context, next) => storage.run('span', () => next(event)) })
        .addFilter(
          phaseFilter({
            before: async (event) => {
              seen.push(storage.getStore())
              return event
            },
          }),
        )
        .setTarget(async (event) => {
          await Promise.resolve()
          seen.push(storage.getStore())
          return { value: event.value }
        })
        .build()

      await chain.execute({ value: 1 }, { multiplier: 1 })
      expect(seen).toEqual(['span', 'span'])
      expect(storage.getStore()).toBeUndefined()
    })

    it('transforms the event and the result', async () => {
      const filter: Filter<{ text: string }, string, TestContext, TestEvent, TestResult> = {
        around: async (event, _context, next) => `length ${(await next({ value: event.text.length })).value}`,
      }
      const chain = new DefaultFilterChainBuilder<{ text: string }, string, TestContext>()
        .addFilter(filter)
        .setTarget(target)
        .build()

      expect(await chain.execute({ text: 'hello' }, { multiplier: 1 })).toBe('length 5')
    })

    it('stops the chain when the filter does not call next', async () => {
      let ran = false
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter({ around: async () => ({ value: 42 }) })
        .setTarget(async () => {
          ran = true
          return { value: 0 }
        })
        .build()

      expect(await chain.execute({ value: 1 }, { multiplier: 1 })).toEqual({ value: 42 })
      expect(ran).toBe(false)
    })

    it('passes an error from next on unchanged, and wraps an error of the filter itself', async () => {
      const own = new Error('own')
      let fromNext: unknown
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter({
          around: async (event, _context, next) => {
            try {
              return await next(event)
            } catch (error) {
              fromNext = error
              throw error
            }
          },
        })
        .addFilter({
          around: async () => {
            throw own
          },
        })
        .setTarget(target)
        .build()

      const error = await chain.execute({ value: 1 }, { multiplier: 1 }).catch((e: unknown) => e)
      expect(error).toBe(fromNext)
      expect(error).toBeInstanceOf(FilterOperationError)
      expect((error as FilterOperationError).filterIndex).toBe(1)
      expect((error as Error).message).toBe('Filter 1 failed')
      expect(unwrap(error)).toBe(own)
    })

    it('rejects a second call to next', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter({
          around: async (event, _context, next) => {
            await next(event)
            return await next(event)
          },
        })
        .setTarget(target)
        .build()

      const error = await chain.execute({ value: 1 }, { multiplier: 1 }).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(FilterOperationError)
      expect((unwrap(error) as Error).message).toBe('Filter 0 called next more than once')
    })

    it('rejects a call to next after the filter ended', async () => {
      let saved: ((event: TestEvent) => Promise<TestResult>) | undefined
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter({
          around: async (_event, _context, next) => {
            saved = next
            return { value: 0 }
          },
        })
        .setTarget(target)
        .build()

      await chain.execute({ value: 1 }, { multiplier: 1 })
      await expect(saved?.({ value: 1 })).rejects.toThrow('Filter 0 called next after it ended')
    })

    it('refuses a filter without an around method', () => {
      const builder = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
      const phases = { before: async (event: TestEvent) => event } as unknown as Filter<
        TestEvent,
        TestResult,
        TestContext
      >

      expect(() => builder.addFilter(phases)).toThrow(FilterChainConfigError)
    })
  })

  describe('filter functions', () => {
    it('accepts a plain function as a filter, with the types of the chain', async () => {
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(async (event, context, next) => {
          const result = await next({ value: event.value * context.multiplier })
          return { value: result.value + 1 }
        })
        .setTarget(testTarget)
        .build()

      expect(await chain.execute({ value: 2 }, { multiplier: 3 })).toEqual({ value: 7 })
    })

    it('changes types with a typed filter function', async () => {
      const length: FilterFn<{ text: string }, string, TestContext, TestEvent, TestResult> = async (event, _c, next) =>
        `length ${(await next({ value: event.text.length })).value}`
      const chain = new DefaultFilterChainBuilder<{ text: string }, string, TestContext>()
        .addFilter(length)
        .setTarget(testTarget)
        .build()

      expect(await chain.execute({ text: 'abc' }, { multiplier: 1 })).toBe('length 3')
    })

    it('asFilter keeps a filter object and wraps a function', () => {
      const object: Filter<TestEvent, TestResult, TestContext> = { around: (event, _context, next) => next(event) }
      expect(asFilter(object)).toBe(object)
      expect(typeof asFilter<TestEvent, TestResult, TestContext>(async (e, _c, next) => next(e)).around).toBe(
        'function',
      )
      expect(() => asFilter({} as Filter<TestEvent, TestResult, TestContext>)).toThrow(FilterChainConfigError)
    })
  })

  describe('phaseFilter', () => {
    it('does not give an error of its own before handler to its failure handler', async () => {
      const failures: unknown[] = []
      const chain = new DefaultFilterChainBuilder<TestEvent, TestResult, TestContext>()
        .addFilter(
          phaseFilter({
            before: async () => {
              throw new Error('before')
            },
            failure: async (_event, error) => {
              failures.push(error)
              return { value: -1 }
            },
          }),
        )
        .setTarget(testTarget)
        .build()

      await expect(chain.execute({ value: 1 }, { multiplier: 1 })).rejects.toThrow(FilterOperationError)
      expect(failures).toEqual([])
    })
  })
})
