import { describe, expect, it } from 'vitest'

import { startup } from './startup.ts'

describe('startup', () => {
  it('does nothing until the first call, then runs once', async () => {
    let runs = 0
    const ready = startup(async () => {
      runs++
      return 'config'
    })
    expect(runs).toBe(0)
    expect(ready.done).toBe(false)

    expect(await ready()).toBe('config')
    expect(await ready()).toBe('config')
    expect(runs).toBe(1)
    expect(ready.done).toBe(true)
  })

  it('shares one run between concurrent calls', async () => {
    let runs = 0
    const ready = startup(async () => {
      runs++
      await new Promise((resolve) => setTimeout(resolve, 5))
      return runs
    })
    expect(await Promise.all([ready(), ready(), ready()])).toEqual([1, 1, 1])
    expect(runs).toBe(1)
  })

  it('runs again after a failure', async () => {
    let runs = 0
    const ready = startup(async () => {
      runs++
      if (runs === 1) {
        throw new Error('connection refused')
      }
      return 'ok'
    })
    const first = Promise.all([ready(), ready()])
    await expect(first).rejects.toThrow('connection refused')
    expect(ready.done).toBe(false)
    expect(await ready()).toBe('ok')
    expect(runs).toBe(2)
  })
})
