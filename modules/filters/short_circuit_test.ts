import { describe, expect, it } from 'vitest'

import {
  DefaultFilterChainBuilder,
  FilterChainError,
  FilterOperationError,
  isShortCircuit,
  type PhaseHandlers,
  phaseFilter,
  shortCircuit,
  TargetExecutionError,
  unwrap,
} from './filter.ts'

type Calls = string[]

function tracing(
  name: string,
  calls: Calls,
  before?: PhaseHandlers<string, string, Calls>['before'],
): PhaseHandlers<string, string, Calls> {
  return {
    before:
      before ??
      (async (event) => {
        calls.push(`${name}.before`)
        return event
      }),
    success: async (_event, result) => {
      calls.push(`${name}.success`)
      return `${name}(${result})`
    },
    failure: async (_event, error) => {
      calls.push(`${name}.failure`)
      throw error
    },
  }
}

describe('shortCircuit', () => {
  it('stops the chain: later filters and the target do not run, outer filters see a success', async () => {
    const calls: Calls = []
    const chain = new DefaultFilterChainBuilder<string, string, Calls>()
      .addFilter(phaseFilter(tracing('outer', calls)))
      .addFilter(
        phaseFilter(
          tracing('stop', calls, async () => {
            calls.push('stop.before')
            return shortCircuit('cached')
          }),
        ),
      )
      .addFilter(phaseFilter(tracing('inner', calls)))
      .setTarget(async () => {
        calls.push('target')
        return 'target'
      })
      .build()

    expect(await chain.execute('event', calls)).toBe('outer(cached)')
    expect(calls).toEqual(['outer.before', 'stop.before', 'outer.success'])
  })

  it('returns the result directly when the first filter stops the chain', async () => {
    const calls: Calls = []
    const chain = new DefaultFilterChainBuilder<string, string, Calls>()
      .addFilter(phaseFilter(tracing('first', calls, async () => shortCircuit('early'))))
      .setTarget(async () => 'target')
      .build()

    expect(await chain.execute('event', calls)).toBe('early')
    expect(calls).toEqual([])
  })

  it('lets an outer success handler change the short circuit result', async () => {
    const chain = new DefaultFilterChainBuilder<string, number, unknown>()
      .addFilter<string, string>(phaseFilter({ success: async (_event, result) => result.length }))
      .addFilter(phaseFilter<string, string, unknown>({ before: async () => shortCircuit('four') }))
      .setTarget(async () => 'target')
      .build()

    expect(await chain.execute('event', undefined)).toBe(4)
  })

  it('is recognized only for values from shortCircuit()', () => {
    expect(isShortCircuit(shortCircuit(undefined))).toBe(true)
    expect(isShortCircuit({ result: 1 })).toBe(false)
    expect(isShortCircuit(null)).toBe(false)
    expect(Object.isFrozen(shortCircuit(1))).toBe(true)
  })
})

describe('unwrap', () => {
  it('returns the value that the target threw', async () => {
    const original = new RangeError('not found')
    let seen: unknown
    const chain = new DefaultFilterChainBuilder<string, string, unknown>()
      .addFilter(
        phaseFilter({
          failure: async (_event, error) => {
            seen = error
            return 'recovered'
          },
        }),
      )
      .setTarget(async () => {
        throw original
      })
      .build()

    expect(await chain.execute('event', undefined)).toBe('recovered')
    expect(seen).toBeInstanceOf(TargetExecutionError)
    expect(seen).toBeInstanceOf(FilterChainError)
    expect(unwrap(seen)).toBe(original)
  })

  it('follows the causes through nested chains', async () => {
    const original = { code: 'not-an-error' }
    const inner = new DefaultFilterChainBuilder<string, string, unknown>()
      .addFilter(
        phaseFilter({
          before: async () => {
            throw original
          },
        }),
      )
      .setTarget(async () => 'target')
      .build()
    const outer = new DefaultFilterChainBuilder<string, string, unknown>()
      .addFilter<string, string>(phaseFilter({}))
      .setTarget(inner)
      .build()

    const error = await outer.execute('event', undefined).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(TargetExecutionError)
    expect((error as Error).cause).toBeInstanceOf(FilterOperationError)
    expect(unwrap(error)).toBe(original)
  })

  it('returns other values as they are', () => {
    const error = new Error('plain', { cause: new Error('inner') })
    expect(unwrap(error)).toBe(error)
    expect(unwrap('text')).toBe('text')
    expect(unwrap(undefined)).toBeUndefined()
  })
})
