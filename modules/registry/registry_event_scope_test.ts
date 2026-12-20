import { runInEventScope } from '@catalyst-ts/async-context'
import { describe, expect, it } from 'vitest'

import { componentRegistry } from './registry.ts'
import { type LifecycleManager, type Registry, Scope } from './types.ts'

interface Service {
  readonly eventId: string
}

function registryWithLog(): { registry: Registry; log: string[] } {
  const log: string[] = []
  const registry = componentRegistry()
  class Lifecycle implements LifecycleManager<Service> {
    readonly instance: Service
    constructor(instance: Service) {
      this.instance = instance
    }
    async init(): Promise<void> {
      log.push(`init:${this.instance.eventId}`)
    }
    async destroy(): Promise<void> {
      log.push(`destroy:${this.instance.eventId}`)
    }
  }
  registry.add({
    key: 'service',
    scope: Scope.Event,
    factory: async (_registry, event) => ({ eventId: event?.eventId ?? 'none' }),
    lifecycle: Lifecycle,
  })
  return { registry, log }
}

describe('the registry in an event scope', () => {
  it('locates an Event-scoped component without an event, and destroys it when the event ends', async () => {
    const { registry, log } = registryWithLog()
    await runInEventScope({ eventId: 'e-1', trigger: 'http' }, async () => {
      const first = await registry.locate<Service>('service')
      const second = await registry.locate<Service>('service')
      expect(first).toBe(second)
      expect(first.eventId).toBe('e-1')
      expect(log).toEqual(['init:e-1'])
    })
    expect(log).toEqual(['init:e-1', 'destroy:e-1'])
  })

  it('gives each concurrent event its own instance', async () => {
    const { registry } = registryWithLog()
    const handle = (eventId: string) =>
      runInEventScope({ eventId, trigger: 'message' }, async () => (await registry.locate<Service>('service')).eventId)
    expect(await Promise.all([handle('a'), handle('b')])).toEqual(['a', 'b'])
  })

  it('uses an explicit event, and leaves its destruction to the caller', async () => {
    const { registry, log } = registryWithLog()
    await runInEventScope({ eventId: 'e-1', trigger: 'http' }, async () => {
      expect((await registry.locate<Service>('service', { eventId: 'explicit' })).eventId).toBe('explicit')
    })
    expect(log).toEqual(['init:explicit'])
    await registry.destroy({ eventId: 'explicit' })
    expect(log).toEqual(['init:explicit', 'destroy:explicit'])
  })

  it('still needs an event outside an event scope', async () => {
    const { registry } = registryWithLog()
    await expect(registry.locate('service')).rejects.toThrow('Context with eventId is required')
  })

  it('still finds a circular dependency', async () => {
    const registry = componentRegistry()
    registry.add('a', Scope.Prototype, async (r) => await r.locate('b'))
    registry.add('b', Scope.Prototype, async (r) => await r.locate('a'))
    await expect(registry.locate('a')).rejects.toThrow('Circular dependency detected: a -> b -> a')
  })

  it('does not give an Application-scoped component the Event-scoped instance of the current event', async () => {
    const { registry } = registryWithLog()
    registry.add('singleton', Scope.Application, async (r) => ({ service: await r.locate<Service>('service') }))
    await runInEventScope({ eventId: 'e-1', trigger: 'http' }, async () => {
      await expect(registry.locate('singleton')).rejects.toThrow('Context with eventId is required')
      // The handler itself still gets the instance of its event
      expect((await registry.locate<Service>('service')).eventId).toBe('e-1')
    })
  })
})
