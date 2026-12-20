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

describe('TraceContextAPI.with', () => {
  const caller = { traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), traceFlags: 1 }

  afterEach(() => {
    TraceContextAPI.disable()
  })

  it('makes the trace context of the caller active without a provider, also after await', async () => {
    expect(TraceContextAPI.active()).toBeUndefined()
    const seen = await TraceContextAPI.with(caller, async () => {
      await new Promise((resolve) => setTimeout(resolve, 1))
      return TraceContextAPI.active()
    })
    expect(seen).toEqual(caller)
    expect(TraceContextAPI.active()).toBeUndefined()
  })

  it('gives the context of the provider first', () => {
    const span = { traceId: 'c'.repeat(32), spanId: 'd'.repeat(16), traceFlags: 1 }
    TraceContextAPI.setGlobalProvider({ active: () => span })
    expect(TraceContextAPI.with(caller, () => TraceContextAPI.active())).toEqual(span)
  })

  it('gives the context of the caller when the provider has no active span', () => {
    TraceContextAPI.setGlobalProvider({ active: () => undefined })
    expect(TraceContextAPI.with(caller, () => TraceContextAPI.active())).toEqual(caller)
  })

  it('runs the function without a context when it gets none', () => {
    expect(TraceContextAPI.with(undefined, () => TraceContextAPI.active())).toBeUndefined()
  })
})
