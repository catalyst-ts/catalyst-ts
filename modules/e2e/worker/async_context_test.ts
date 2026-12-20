import { activeEventScope, asyncContextSupported, runInEventScope } from '@catalyst-ts/async-context'
import { describe, expect, it } from 'vitest'

describe('async context in workerd', () => {
  it('finds AsyncLocalStorage through process.getBuiltinModule', () => {
    expect(asyncContextSupported).toBe(true)
  })

  it('keeps concurrent events apart, also after await', async () => {
    const handle = (eventId: string, ms: number) =>
      runInEventScope({ eventId, trigger: 'http' }, async () => {
        await new Promise((resolve) => setTimeout(resolve, ms))
        return activeEventScope()?.eventId
      })
    expect(await Promise.all([handle('a', 10), handle('b', 1)])).toEqual(['a', 'b'])
  })
})
