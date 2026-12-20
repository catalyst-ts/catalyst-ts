import { describe, expect, it } from 'vitest'

import {
  createFilterChain,
  createPhaseFilter,
  FilterChainError,
  FilterOperationError,
  isShortCircuit,
  type PhaseHandlers,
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
    const chain = createFilterChain<string, string, Calls>()
      .use(createPhaseFilter(tracing('outer', calls)))
      .use(
        createPhaseFilter(
          tracing('stop', calls, async () => {
            calls.push('stop.before')
            return shortCircuit('cached')
          }),
        ),
      )
      .use(createPhaseFilter(tracing('inner', calls)))
      .to(async () => {
        calls.push('target')
        return 'target'
      })

    expect(await chain.execute('event', calls)).toBe('outer(cached)')
    expect(calls).toEqual(['outer.before', 'stop.before', 'outer.success'])
  })

  it('returns the result directly when the first filter stops the chain', async () => {
    const calls: Calls = []
    const chain = createFilterChain<string, string, Calls>()
      .use(createPhaseFilter(tracing('first', calls, async () => shortCircuit('early'))))
      .to(async () => 'target')

    expect(await chain.execute('event', calls)).toBe('early')
    expect(calls).toEqual([])
  })

  it('lets an outer success handler change the short circuit result', async () => {
    const chain = createFilterChain<string, number, unknown>()
      .use<string, string>(createPhaseFilter({ success: async (_event, result) => result.length }))
      .use(createPhaseFilter<string, string, unknown>({ before: async () => shortCircuit('four') }))
      .to(async () => 'target')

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
    const chain = createFilterChain<string, string, unknown>()
      .use(
        createPhaseFilter({
          failure: async (_event, error) => {
            seen = error
            return 'recovered'
          },
        }),
      )
      .to(async () => {
        throw original
      })

    expect(await chain.execute('event', undefined)).toBe('recovered')
    expect(seen).toBeInstanceOf(TargetExecutionError)
    expect(seen).toBeInstanceOf(FilterChainError)
    expect(unwrap(seen)).toBe(original)
  })

  it('follows the causes through nested chains', async () => {
    const original = { code: 'not-an-error' }
    const inner = createFilterChain<string, string, unknown>()
      .use(
        createPhaseFilter({
          before: async () => {
            throw original
          },
        }),
      )
      .to(async () => 'target')
    const outer = createFilterChain<string, string, unknown>().use<string, string>(createPhaseFilter({})).to(inner)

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
