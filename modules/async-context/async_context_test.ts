import { describe, expect, it, vi } from 'vitest'

import { activeEventScope, activeSignal, onEventScopeEnd, runInEventScope } from './event_scope.ts'
import { _variableOf, asyncContextSupported, createContextVariable, sharedContextVariable } from './variable.ts'

const tick = (ms = 1): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('context variables', () => {
  it('are supported on Node', () => {
    expect(asyncContextSupported).toBe(true)
  })

  it('keep the value of each chain, also after await and in timers', async () => {
    const variable = createContextVariable<string>()
    const read = async (): Promise<(string | undefined)[]> => {
      const before = variable.get()
      await tick(5)
      const timer = await new Promise<string | undefined>((resolve) => setTimeout(() => resolve(variable.get()), 1))
      return [before, variable.get(), timer]
    }
    const [a, b] = await Promise.all([variable.run('a', read), variable.run('b', read)])
    expect(a).toEqual(['a', 'a', 'a'])
    expect(b).toEqual(['b', 'b', 'b'])
    expect(variable.get()).toBeUndefined()
  })

  it('give the outer value again after a nested run', () => {
    const variable = createContextVariable<number>()
    variable.run(1, () => {
      expect(variable.run(2, () => variable.get())).toBe(2)
      expect(variable.get()).toBe(1)
    })
  })

  it('are separate when created separately', () => {
    const first = createContextVariable<string>()
    const second = createContextVariable<string>()
    first.run('x', () => expect(second.get()).toBeUndefined())
  })

  it('are shared by name, also by a second copy of the package', async () => {
    const variable = sharedContextVariable<string>('test.shared')
    expect(sharedContextVariable<string>('test.shared')).toBe(variable)
    vi.resetModules()
    const copy = await import('./variable.ts')
    expect(copy.sharedContextVariable).not.toBe(sharedContextVariable)
    await variable.run('value', async () => {
      await tick()
      expect(copy.sharedContextVariable<string>('test.shared').get()).toBe('value')
    })
  })

  it('without an async context, only call the function', () => {
    const variable = _variableOf<string>(undefined)
    expect(variable.run('x', () => variable.get())).toBeUndefined()
    expect(variable.run('x', () => 42)).toBe(42)
  })
})

describe('event scope', () => {
  it('is active in the event, after await, and not outside it', async () => {
    expect(activeEventScope()).toBeUndefined()
    const seen = await runInEventScope({ eventId: 'e-1', trigger: 'http', correlationId: 'c-1' }, async () => {
      await tick()
      return activeEventScope()
    })
    expect(seen).toEqual({ eventId: 'e-1', trigger: 'http', correlationId: 'c-1' })
    expect(Object.isFrozen(seen)).toBe(true)
    expect(activeEventScope()).toBeUndefined()
  })

  it('gives the signal of the event with activeSignal', async () => {
    const controller = new AbortController()
    expect(activeSignal()).toBeUndefined()
    const seen = await runInEventScope({ eventId: 'e-1', trigger: 'http', signal: controller.signal }, async () => {
      await tick()
      return activeSignal()
    })
    expect(seen).toBe(controller.signal)
    expect(await runInEventScope({ eventId: 'e-2', trigger: 'http' }, async () => activeSignal())).toBeUndefined()
  })

  it('keeps concurrent events apart', async () => {
    const handle = (id: string) =>
      runInEventScope({ eventId: id, trigger: 'message' }, async () => {
        await tick(id === 'a' ? 5 : 1)
        return activeEventScope()?.eventId
      })
    expect(await Promise.all([handle('a'), handle('b')])).toEqual(['a', 'b'])
  })

  it('runs the end callbacks after the event, the last one first, also when the event fails', async () => {
    const calls: string[] = []
    await expect(
      runInEventScope({ eventId: 'e-1', trigger: 'http' }, async () => {
        expect(onEventScopeEnd(() => void calls.push('first'))).toBe(true)
        expect(
          onEventScopeEnd(async () => {
            await tick()
            calls.push('second')
          }),
        ).toBe(true)
        calls.push('handler')
        throw new Error('failed')
      }),
    ).rejects.toThrow('failed')
    expect(calls).toEqual(['handler', 'second', 'first'])
  })

  it('does not fail the event when an end callback throws', async () => {
    const calls: string[] = []
    const result = await runInEventScope({ eventId: 'e-1', trigger: 'http' }, async () => {
      onEventScopeEnd(() => void calls.push('runs'))
      onEventScopeEnd(() => {
        throw new Error('cleanup failed')
      })
      return 'ok'
    })
    expect(result).toBe('ok')
    expect(calls).toEqual(['runs'])
  })

  it('refuses an end callback outside an event and after its end', async () => {
    expect(onEventScopeEnd(() => undefined)).toBe(false)
    let late: Promise<boolean> | undefined
    await runInEventScope({ eventId: 'e-1', trigger: 'http' }, async () => {
      late = tick(5).then(() => onEventScopeEnd(() => undefined))
    })
    expect(await late).toBe(false)
  })

  it('gives the inner scope in a nested event', async () => {
    await runInEventScope({ eventId: 'outer', trigger: 'http' }, async () => {
      const inner = await runInEventScope({ eventId: 'inner', trigger: 'message' }, async () => activeEventScope())
      expect(inner?.eventId).toBe('inner')
      expect(activeEventScope()?.eventId).toBe('outer')
    })
  })
})
