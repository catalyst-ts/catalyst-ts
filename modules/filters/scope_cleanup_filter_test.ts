import { componentRegistry, type LifecycleManager, type Registry, Scope } from '@catalyst-ts/registry'
import { describe, expect, it } from 'vitest'

import { createFilterChain } from './filter.ts'
import { createScopeCleanupFilter } from './scope_cleanup_filter.ts'

function trackedRegistry(): { registry: Registry; destroyed: string[] } {
  const destroyed: string[] = []
  class Tracked implements LifecycleManager<string> {
    readonly instance: string
    constructor(instance: string) {
      this.instance = instance
    }
    async init(): Promise<void> {}
    async destroy(): Promise<void> {
      destroyed.push(this.instance)
    }
  }
  const registry = componentRegistry()
  registry.add({
    key: 'request-state',
    scope: Scope.Event,
    factory: async (_registry, event) => `state of ${event?.eventId}`,
    lifecycle: Tracked,
  })
  return { registry, destroyed }
}

describe('createScopeCleanupFilter', () => {
  it('destroys the Event-scoped instances after a success', async () => {
    const { registry, destroyed } = trackedRegistry()
    const chain = createFilterChain<string, string, unknown>()
      .use<string, string>(
        createScopeCleanupFilter<string, string, unknown>({ registry, registryEvent: (event) => ({ eventId: event }) }),
      )
      .to(async (event) => await registry.locate<string>('request-state', { eventId: event }))

    expect(await chain.execute('e1', undefined)).toBe('state of e1')
    expect(destroyed).toEqual(['state of e1'])
    expect(await registry.locate('request-state', { eventId: 'e1' })).toBe('state of e1')
    expect(destroyed).toEqual(['state of e1'])
  })

  it('destroys the Event-scoped instances after a failure and rethrows', async () => {
    const { registry, destroyed } = trackedRegistry()
    const error = new Error('target failed')
    const chain = createFilterChain<string, string, unknown>()
      .use<string, string>(
        createScopeCleanupFilter<string, string, unknown>({ registry, registryEvent: (event) => ({ eventId: event }) }),
      )
      .to(async (event) => {
        await registry.locate('request-state', { eventId: event })
        throw error
      })

    await expect(chain.execute('e2', undefined)).rejects.toMatchObject({ cause: error })
    expect(destroyed).toEqual(['state of e2'])
  })

  it('does not change the outcome when destroy fails', async () => {
    const failing = {
      destroy: async (): Promise<void> => {
        throw new Error('destroy failed')
      },
    }
    const filter = createScopeCleanupFilter<string, string, unknown>({
      registry: failing,
      registryEvent: (event) => ({ eventId: event }),
    })
    const error = new Error('original')

    expect(await filter.around('e', undefined, async () => 'result')).toBe('result')
    await expect(
      filter.around('e', undefined, async () => {
        throw error
      }),
    ).rejects.toBe(error)
  })
})
