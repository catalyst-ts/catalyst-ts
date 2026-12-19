import { describe, expect, it } from 'vitest'

import { DefaultFilterChainBuilder, type Filter, shortCircuit } from './filter.ts'
import { PredicateFilter } from './predicate_filter.ts'

type Calls = string[]

function recording(calls: Calls): Filter<string, string, Calls> {
  return {
    before: async (event) => {
      calls.push(`before:${event}`)
      return `${event}+`
    },
    success: async (_event, result) => {
      calls.push(`success:${result}`)
      return `${result}!`
    },
    failure: async () => {
      calls.push('failure')
      return 'recovered'
    },
  }
}

describe('PredicateFilter', () => {
  it('runs every phase when there are no predicates', async () => {
    const calls: Calls = []
    const filter = new PredicateFilter(recording(calls))

    expect(await filter.before('a', calls)).toBe('a+')
    expect(await filter.success('a', 'r', calls)).toBe('r!')
    expect(await filter.failure('a', new Error('x'), calls)).toBe('recovered')
    expect(calls).toEqual(['before:a', 'success:r', 'failure'])
  })

  it('uses when for all phases', async () => {
    const calls: Calls = []
    const filter = new PredicateFilter(recording(calls), { when: (event) => event !== 'health' })
    const error = new Error('x')

    expect(await filter.before('health', calls)).toBe('health')
    expect(await filter.success('health', 'r', calls)).toBe('r')
    await expect(filter.failure('health', error, calls)).rejects.toBe(error)
    expect(calls).toEqual([])

    expect(await filter.before('users', calls)).toBe('users+')
    expect(calls).toEqual(['before:users'])
  })

  it('lets a phase predicate replace when, and accepts constants and async predicates', async () => {
    const calls: Calls = []
    const filter = new PredicateFilter(recording(calls), {
      when: false,
      success: async (_event, result) => result === 'yes',
      failure: true,
    })

    expect(await filter.before('a', calls)).toBe('a')
    expect(await filter.success('a', 'no', calls)).toBe('no')
    expect(await filter.success('a', 'yes', calls)).toBe('yes!')
    expect(await filter.failure('a', new Error('x'), calls)).toBe('recovered')
    expect(calls).toEqual(['success:yes', 'failure'])
  })

  it('passes values on when the wrapped filter does not have the phase', async () => {
    const filter = new PredicateFilter<string, string, unknown>({})
    const error = new Error('x')

    expect(await filter.before('a', undefined)).toBe('a')
    expect(await filter.success('a', 'r', undefined)).toBe('r')
    await expect(filter.failure('a', error, undefined)).rejects.toBe(error)
  })

  it('passes a short circuit of the wrapped filter to the chain', async () => {
    const reject = new PredicateFilter<string, string, unknown>(
      { before: async () => shortCircuit('forbidden') },
      { when: (event) => event.startsWith('admin/') },
    )
    const chain = new DefaultFilterChainBuilder<string, string, unknown>()
      .addFilter(reject)
      .setTarget(async (event) => `ok:${event}`)
      .build()

    expect(await chain.execute('admin/users', undefined)).toBe('forbidden')
    expect(await chain.execute('users', undefined)).toBe('ok:users')
  })
})
