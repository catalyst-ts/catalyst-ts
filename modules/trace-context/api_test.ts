import { afterEach, describe, expect, it } from 'vitest'

import { TraceContextAPI } from './api.ts'

const context = { traceId: '0af7651916cd43dd8448eb211c80319c', spanId: 'b7ad6b7169203331', traceFlags: 1 }

describe('TraceContextAPI', () => {
  afterEach(() => TraceContextAPI.disable())

  it('has no active trace context without a provider', () => {
    expect(TraceContextAPI.active()).toBeUndefined()
  })

  it('gives the active trace context of the global provider', () => {
    TraceContextAPI.setGlobalProvider({ active: () => context })
    expect(TraceContextAPI.active()).toBe(context)

    TraceContextAPI.disable()
    expect(TraceContextAPI.active()).toBeUndefined()
  })

  it('gives the carrier of the provider, or none when it is missing, empty or throws', () => {
    TraceContextAPI.setGlobalProvider({ active: () => context })
    expect(TraceContextAPI.carrier()).toBeUndefined()
    TraceContextAPI.setGlobalProvider({ active: () => context, carrier: () => ({}) })
    expect(TraceContextAPI.carrier()).toBeUndefined()
    TraceContextAPI.setGlobalProvider({ active: () => context, carrier: () => ({ baggage: 'k=v' }) })
    expect(TraceContextAPI.carrier()).toEqual({ baggage: 'k=v' })
    TraceContextAPI.setGlobalProvider({
      active: () => context,
      carrier: () => {
        throw new Error('broken')
      },
    })
    expect(TraceContextAPI.carrier()).toBeUndefined()
  })

  it('treats a provider that throws as no active context', () => {
    TraceContextAPI.setGlobalProvider({
      active: () => {
        throw new Error('broken')
      },
    })
    expect(TraceContextAPI.active()).toBeUndefined()
  })

  it('shares the provider between copies of the package', () => {
    TraceContextAPI.setGlobalProvider({ active: () => context })
    const store = globalThis as Record<symbol, { active(): unknown } | undefined>
    expect(store[Symbol.for('@catalyst-ts/trace-context.provider')]?.active()).toBe(context)
  })
})
