import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createRegistryProvider, RegistryAPI } from './api.ts'
import { type EventContext, type Registry, type RegistryProvider, Scope } from './types.ts'

describe('API', () => {
  describe('RegistryAPI', () => {
    beforeEach(() => {
      RegistryAPI.setGlobalProvider(createRegistryProvider())
    })

    describe('Registry Provider Management', () => {
      it('should give registries from the provider', () => {
        expect(typeof RegistryAPI.getProvider().getRegistry().locate).toBe('function')
      })

      it('should allow setting a custom provider', () => {
        const mockProvider: RegistryProvider = {
          getRegistry: (() => {}) as any,
        }

        RegistryAPI.setGlobalProvider(mockProvider)
        expect(RegistryAPI.getProvider()).toBe(mockProvider)
      })

      it('disable removes the provider and forgets the registries', () => {
        const mockProvider: RegistryProvider = { getRegistry: (() => {}) as any }
        const before = RegistryAPI.getRegistry('disable-test')

        RegistryAPI.setGlobalProvider(mockProvider)
        RegistryAPI.disable()

        expect(RegistryAPI.getProvider()).not.toBe(mockProvider)
        expect(RegistryAPI.getRegistry('disable-test')).not.toBe(before)
      })
    })

    describe('Registry Access', () => {
      it('should return default registry when no name provided', () => {
        const registry = RegistryAPI.getRegistry()
        expect(registry).toBeDefined()
      })

      it('should return named registry', () => {
        const registry = RegistryAPI.getRegistry('test')
        expect(registry).toBeDefined()
      })

      it('should maintain registry instances', () => {
        const registry1 = RegistryAPI.getRegistry('test')
        const registry2 = RegistryAPI.getRegistry('test')
        expect(registry1).toBe(registry2)
      })

      it('should support generic event types', () => {
        interface CustomEvent extends EventContext {
          customData: string
        }

        const registry = RegistryAPI.getRegistry<CustomEvent>('test')
        expect(registry).toBeDefined()
      })
    })
  })

  describe('RegistryAPI.getRegistry', () => {
    it('should create new registry for new names', () => {
      const registry1 = RegistryAPI.getRegistry('test1')
      const registry2 = RegistryAPI.getRegistry('test2')
      expect(registry1).not.toBe(registry2)
    })

    it('should return same registry for same name', () => {
      const registry1 = RegistryAPI.getRegistry('test')
      const registry2 = RegistryAPI.getRegistry('test')
      expect(registry1).toBe(registry2)
    })

    it('should support generic event types', () => {
      interface CustomEvent extends EventContext {
        customData: string
      }

      const registry = RegistryAPI.getRegistry<CustomEvent>('test')
      expect(registry).toBeDefined()
    })

    it('should maintain separate registries', async () => {
      const registry1 = RegistryAPI.getRegistry('test1')
      const registry2 = RegistryAPI.getRegistry('test2')

      registry1.add('service', Scope.Application, async () => ({ value: 1 }))
      registry2.add('service', Scope.Application, async () => ({ value: 2 }))

      const service1 = await registry1.locate<any>('service')
      const service2 = await registry2.locate<any>('service')

      expect(service1.value).toBe(1)
      expect(service2.value).toBe(2)
    })
  })

  describe('createRegistryProvider', () => {
    let provider: RegistryProvider

    beforeEach(() => {
      provider = createRegistryProvider()
    })

    it('should implement RegistryProvider interface', () => {
      const typedProvider: RegistryProvider = provider // Type check
      expect(typedProvider.getRegistry).toBeDefined()
    })

    it('should return a new registry each time', () => {
      const registry = provider.getRegistry()
      expect(typeof registry.locate).toBe('function')
      expect(provider.getRegistry()).not.toBe(registry)
    })

    it('should return a properly typed registry', () => {
      interface CustomEventContext extends EventContext {
        customField: string
      }

      const registry = provider.getRegistry<CustomEventContext>()
      expect(typeof registry.locate).toBe('function')

      // Type check - this is mainly for TypeScript compilation
      const typedRegistry: Registry<CustomEventContext> = registry
      expect(typedRegistry).toBeDefined()
    })
  })

  describe('two copies of the package', () => {
    it('share the provider and the registries', async () => {
      const registry = RegistryAPI.getRegistry('shared')
      const provider = createRegistryProvider()
      RegistryAPI.setGlobalProvider(provider)
      vi.resetModules()
      const copy = await import('./api.ts')
      expect(copy.RegistryAPI).not.toBe(RegistryAPI)
      expect(copy.RegistryAPI.getRegistry('shared')).toBe(registry)
      expect(copy.RegistryAPI.getProvider()).toBe(provider)
    })
  })
})
