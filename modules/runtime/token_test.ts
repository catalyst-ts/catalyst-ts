import { describe, expect, it } from 'vitest'

import { constantToken, createCachedToken, isAsyncToken, resolveToken } from './token.ts'

describe('tokens', () => {
  it('resolves values and tokens', async () => {
    expect(await resolveToken('plain')).toBe('plain')
    expect(await resolveToken(constantToken(42))).toBe(42)
    expect(await resolveToken<object>({ get: async () => 'not a token' })).toEqual({ get: expect.any(Function) })
    expect(isAsyncToken(constantToken(1))).toBe(true)
    expect(isAsyncToken(createCachedToken(async () => 1))).toBe(true)
    expect(isAsyncToken(new Map())).toBe(false)
  })

  it('loads a cached token once, also for concurrent calls', async () => {
    let loads = 0
    const token = createCachedToken(async () => {
      loads++
      await new Promise((resolve) => setTimeout(resolve, 5))
      return `secret ${loads}`
    })
    expect(await Promise.all([token.get(), token.get()])).toEqual(['secret 1', 'secret 1'])
    expect(await token.get()).toBe('secret 1')
    expect(loads).toBe(1)
  })

  it('does not keep a load error', async () => {
    let loads = 0
    const token = createCachedToken(async () => {
      loads++
      if (loads === 1) throw new Error('throttled')
      return 'secret'
    })
    await expect(token.get()).rejects.toThrow('throttled')
    expect(await token.get()).toBe('secret')
  })

  it('loads again after the TTL and after invalidate', async () => {
    let now = 0
    let loads = 0
    const token = createCachedToken(async () => ++loads, { ttlMs: 100, now: () => now })
    expect(await token.get()).toBe(1)
    now = 99
    expect(await token.get()).toBe(1)
    now = 100
    expect(await token.get()).toBe(2)
    token.invalidate()
    expect(await token.get()).toBe(3)
    expect(() => createCachedToken(async () => 1, { ttlMs: 0 })).toThrow("Invalid token TTL: '0'")
  })

  it('does not use a load that was running when the token was invalidated', async () => {
    let release: (value: string) => void = () => {}
    let loads = 0
    const token = createCachedToken(async () => {
      loads++
      if (loads === 1) {
        return await new Promise<string>((resolve) => {
          release = resolve
        })
      }
      return 'rotated'
    })
    const old = token.get()
    token.invalidate()
    expect(await token.get()).toBe('rotated')
    release('old')
    expect(await old).toBe('old')
    expect(await token.get()).toBe('rotated')
  })
})
