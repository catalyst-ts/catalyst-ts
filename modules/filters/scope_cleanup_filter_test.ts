import { DefaultRegistry, type LifecycleManager, Scope } from '@catalyst-ts/registry'
import { describe, expect, it } from 'vitest'

import { DefaultFilterChainBuilder } from './filter.ts'
import { ScopeCleanupFilter } from './scope_cleanup_filter.ts'

function trackedRegistry(): { registry: DefaultRegistry; destroyed: string[] } {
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
  const registry = new DefaultRegistry()
  registry.add({
    key: 'request-state',
    scope: Scope.Event,
    factory: async (_registry, event) => `state of ${event?.eventId}`,
    lifecycle: Tracked,
  })
  return { registry, destroyed }
}

describe('ScopeCleanupFilter', () => {
  it('destroys the Event-scoped instances after a success', async () => {
    const { registry, destroyed } = trackedRegistry()
    const chain = new DefaultFilterChainBuilder<string, string, unknown>()
      .addFilter<string, string>(
        new ScopeCleanupFilter<string, string, unknown>({ registry, registryEvent: (event) => ({ eventId: event }) }),
      )
      .setTarget(async (event) => await registry.locate<string>('request-state', { eventId: event }))
      .build()

    expect(await chain.execute('e1', undefined)).toBe('state of e1')
    expect(destroyed).toEqual(['state of e1'])
    expect(await registry.locate('request-state', { eventId: 'e1' })).toBe('state of e1')
    expect(destroyed).toEqual(['state of e1'])
  })

  it('destroys the Event-scoped instances after a failure and rethrows', async () => {
    const { registry, destroyed } = trackedRegistry()
    const error = new Error('target failed')
    const chain = new DefaultFilterChainBuilder<string, string, unknown>()
      .addFilter<string, string>(
        new ScopeCleanupFilter<string, string, unknown>({ registry, registryEvent: (event) => ({ eventId: event }) }),
      )
      .setTarget(async (event) => {
        await registry.locate('request-state', { eventId: event })
        throw error
      })
      .build()

    await expect(chain.execute('e2', undefined)).rejects.toMatchObject({ cause: error })
    expect(destroyed).toEqual(['state of e2'])
  })

  it('does not change the outcome when destroy fails', async () => {
    const failing = {
      destroy: async (): Promise<void> => {
        throw new Error('destroy failed')
      },
    }
    const filter = new ScopeCleanupFilter<string, string, unknown>({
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
