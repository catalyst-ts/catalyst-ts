import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DefaultRegistryProvider, RegistryAPI } from './api.ts'
import { DefaultRegistry } from './registry.ts'
import { type EventContext, type Registry, type RegistryProvider, Scope } from './types.ts'

describe('API', () => {
  describe('RegistryAPI', () => {
    beforeEach(() => {
      RegistryAPI.setGlobalRegistryProvider(new DefaultRegistryProvider())
    })

    describe('Registry Provider Management', () => {
      it('should use DefaultRegistryProvider by default', () => {
        expect(RegistryAPI.getGlobalRegistryProvider()).toBeInstanceOf(DefaultRegistryProvider)
      })

      it('should allow setting a custom provider', () => {
        const mockProvider: RegistryProvider = {
          getRegistry: (() => {}) as any,
        }

        RegistryAPI.setGlobalRegistryProvider(mockProvider)
        expect(RegistryAPI.getGlobalRegistryProvider()).toBe(mockProvider)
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

  describe('DefaultRegistryProvider', () => {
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

  describe('DefaultRegistryProvider', () => {
    let provider: DefaultRegistryProvider

    beforeEach(() => {
      provider = new DefaultRegistryProvider()
    })

    it('should implement RegistryProvider interface', () => {
      expect(provider).toBeInstanceOf(DefaultRegistryProvider)
      const typedProvider: RegistryProvider = provider // Type check
      expect(typedProvider.getRegistry).toBeDefined()
    })

    it('should return a new DefaultRegistry instance', () => {
      const registry = provider.getRegistry()
      expect(registry).toBeInstanceOf(DefaultRegistry)
    })

    it('should return a properly typed registry', () => {
      interface CustomEventContext extends EventContext {
        customField: string
      }

      const registry = provider.getRegistry<CustomEventContext>()
      expect(registry).toBeInstanceOf(DefaultRegistry)

      // Type check - this is mainly for TypeScript compilation
      const typedRegistry: Registry<CustomEventContext> = registry
      expect(typedRegistry).toBeDefined()
    })
  })

  describe('two copies of the package', () => {
    it('share the provider and the registries', async () => {
      const registry = RegistryAPI.getRegistry('shared')
      const provider = new DefaultRegistryProvider()
      RegistryAPI.setGlobalRegistryProvider(provider)
      vi.resetModules()
      const copy = await import('./api.ts')
      expect(copy.RegistryAPI).not.toBe(RegistryAPI)
      expect(copy.RegistryAPI.getRegistry('shared')).toBe(registry)
      expect(copy.RegistryAPI.getGlobalRegistryProvider()).toBe(provider)
    })
  })
})
