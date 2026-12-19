import { describe, expect, it } from 'vitest'

import { DefaultFilterChainBuilder, type Filter, phaseFilter, shortCircuit } from './filter.ts'
import { PredicateFilter } from './predicate_filter.ts'

type Calls = string[]

function recording(calls: Calls): Filter<string, string, Calls> {
  return {
    around: async (event, _context, next) => {
      calls.push(`around:${event}`)
      return `${await next(`${event}+`)}!`
    },
  }
}

function chainOf(filter: Filter<string, string, Calls>) {
  return new DefaultFilterChainBuilder<string, string, Calls>()
    .addFilter(filter)
    .setTarget(async (event) => `ok:${event}`)
    .build()
}

describe('PredicateFilter', () => {
  it('runs the filter when there is no predicate', async () => {
    const calls: Calls = []
    const chain = chainOf(new PredicateFilter(recording(calls)))

    expect(await chain.execute('a', calls)).toBe('ok:a+!')
    expect(calls).toEqual(['around:a'])
  })

  it('skips the filter when the predicate is false, and runs the rest of the chain', async () => {
    const calls: Calls = []
    const chain = chainOf(new PredicateFilter(recording(calls), { when: (event) => event !== 'health' }))

    expect(await chain.execute('health', calls)).toBe('ok:health')
    expect(calls).toEqual([])
    expect(await chain.execute('users', calls)).toBe('ok:users+!')
    expect(calls).toEqual(['around:users'])
  })

  it('accepts constants and async predicates, and gives the context to the predicate', async () => {
    const calls: Calls = []
    expect(await chainOf(new PredicateFilter(recording(calls), { when: false })).execute('a', calls)).toBe('ok:a')

    const async = new PredicateFilter(recording(calls), {
      when: async (_event, context) => context.length === 0,
    })
    expect(await chainOf(async).execute('b', calls)).toBe('ok:b+!')
    expect(calls).toEqual(['around:b'])
  })

  it('passes a short circuit of the wrapped filter to the chain', async () => {
    const reject = new PredicateFilter<string, string, Calls>(
      phaseFilter<string, string, Calls>({ before: async () => shortCircuit('forbidden') }),
      { when: (event) => event.startsWith('admin/') },
    )

    expect(await chainOf(reject).execute('admin/users', [])).toBe('forbidden')
    expect(await chainOf(reject).execute('users', [])).toBe('ok:users')
  })

  it('wraps a filter function', async () => {
    const chain = chainOf(
      new PredicateFilter<string, string, Calls>(async (event, _context, next) => `${await next(event)}?`, {
        when: (event) => event === 'a',
      }),
    )

    expect(await chain.execute('a', [])).toBe('ok:a?')
    expect(await chain.execute('b', [])).toBe('ok:b')
  })
})
