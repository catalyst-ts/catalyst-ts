import { beforeEach, describe, expect, it } from 'vitest'

import { DefaultRegistry } from './registry.ts'
import {
  $required,
  type ComponentBuilder,
  type EventContext,
  type LifecycleManager,
  type Registry,
  Scope,
} from './types.ts'
import { locate, parameters } from './decorators.ts'

describe('DefaultRegistry', () => {
  let registry: DefaultRegistry

  beforeEach(() => {
    registry = new DefaultRegistry()
  })

  describe('add', () => {
    describe('Basic Registration', () => {
      it('should register a component with factory function', async () => {
        const factory = async () => ({ value: 'test' })
        registry.add('test-service', Scope.Application, factory)

        const instance = await registry.locate<any>('test-service')
        expect(instance).toBeDefined()
        expect(instance.value).toBe('test')
      })

      it('should register a component with builder class', async () => {
        class TestBuilder implements ComponentBuilder<{ value: string }> {
          async build() {
            return { value: 'builder-test' }
          }
        }

        registry.add('test-builder', Scope.Application, TestBuilder)

        const instance = await registry.locate<any>('test-builder')
        expect(instance).toBeDefined()
        expect(instance.value).toBe('builder-test')
      })

      it('should register using registration options', async () => {
        const factory = async () => ({ value: 'options-test' })
        registry.add({
          key: 'test-options',
          scope: Scope.Application,
          factory,
        })

        const instance = await registry.locate<any>('test-options')
        expect(instance).toBeDefined()
        expect(instance.value).toBe('options-test')
      })
    })

    describe('Key Validation', () => {
      it('should accept valid component keys', () => {
        const factory = async () => ({})
        const validKeys = [
          'myService',
          'my-service',
          'my:service',
          'my/service',
          'my.service',
          'service{param}',
          'a123',
        ]

        for (const key of validKeys) {
          expect(() => {
            registry.add(key, Scope.Application, factory)
          }).not.toThrow()
        }
      })

      it('should reject invalid component keys', () => {
        const factory = async () => ({})
        const invalidKeys = ['', '123service', 'my service', 'my@service', 'my#service', '_service']

        for (const key of invalidKeys) {
          expect(() => {
            registry.add(key, Scope.Application, factory)
          }).toThrow('Invalid key:')
        }
      })

      it('should support symbol keys', async () => {
        const r = new DefaultRegistry()
        const originalKey = Symbol('original')
        const aliasKey = Symbol('alias')

        r.add(originalKey, Scope.Application, async () => ({ value: 42 }))
        r.alias(aliasKey, originalKey)

        const originalInstance = await r.locate<{ value: number }>(originalKey)
        const aliasInstance = await r.locate<{ value: number }>(aliasKey)

        expect(aliasInstance).toBe(originalInstance)
        expect(aliasInstance.value).toBe(42)
      })
    })

    describe('Error Cases', () => {
      it('should throw on duplicate key registration', () => {
        const factory = async () => ({})
        registry.add('test-service', Scope.Application, factory)

        expect(() => {
          registry.add('test-service', Scope.Application, factory)
        }).toThrow('Key already in use')
      })

      it('should throw when registering with undefined scope', () => {
        const factory = async () => ({})
        expect(() => {
          registry.add('test-service', undefined as any, factory)
        }).toThrow('Scope and provider must be provided')
      })

      it('should throw when registering with undefined provider', () => {
        expect(() => {
          registry.add('test-service', Scope.Application, undefined as any)
        }).toThrow('Scope and provider must be provided')
      })

      it('should throw when neither factory nor builder is provided in options', () => {
        expect(() => {
          registry.add({
            key: 'test-service',
            scope: Scope.Application,
          } as any)
        }).toThrow("Registration 'test-service' needs exactly one of a factory, a builder or a component")
      })
    })

    describe('Registration Options', () => {
      it('should register with lifecycle manager', async () => {
        let initialized = false
        let destroyed = false
        class TestLifecycle {
          readonly instance: any

          constructor(instance: any) {
            this.instance = instance
          }
          async init() {
            initialized = true
          }
          async destroy() {
            destroyed = true
          }
        }

        registry.add({
          key: 'test-lifecycle',
          scope: Scope.Application,
          factory: async () => ({ value: 'test' }),
          lifecycle: TestLifecycle,
        })

        const instance = await registry.locate('test-lifecycle')
        expect(instance).toBeDefined()
        expect(initialized).toBe(true)
        expect(destroyed).toBe(false)

        await registry.destroy()
        expect(destroyed).toBe(true)
      })

      it('should register with late binding function', async () => {
        let factoryCalled = false
        let bindingCalled = false
        let theInstance: any

        registry.add({
          key: 'test-binding',
          scope: Scope.Application,
          factory: async () => {
            factoryCalled = true
            return { value: 'bound' }
          },
          binding: async (instance) => {
            bindingCalled = true
            theInstance = instance
          },
        })

        const instance = await registry.locate<any>('test-binding')
        expect(factoryCalled).toBe(true)
        expect(theInstance).toBeDefined()
        expect(theInstance).toBeInstanceOf(Object)

        expect(instance).toBeDefined()
        expect(instance.value).toBe('bound')
        expect(bindingCalled).toBe(true)
      })
    })

    describe('Circular Dependencies', () => {
      it('should detect simple circular dependency', async () => {
        // Register service A that depends on B
        registry.add('service-a', Scope.Application, async (reg) => {
          await reg.locate('service-b')
          return { name: 'A' }
        })

        // Register service B that depends on A
        registry.add('service-b', Scope.Application, async (reg) => {
          await reg.locate('service-a')
          return { name: 'B' }
        })

        // Attempting to resolve either service should detect the circular dependency
        await expect(registry.locate('service-a')).rejects.toThrow(
          'Circular dependency detected: service-a -> service-b -> service-a',
        )
      })

      it('should detect indirect circular dependency', async () => {
        // Register service A that depends on B
        registry.add('service-a', Scope.Application, async (reg) => {
          await reg.locate('service-b')
          return { name: 'A' }
        })

        // Register service B that depends on C
        registry.add('service-b', Scope.Application, async (reg) => {
          await reg.locate('service-c')
          return { name: 'B' }
        })

        // Register service C that depends on A
        registry.add('service-c', Scope.Application, async (reg) => {
          await reg.locate('service-a')
          return { name: 'C' }
        })

        // Attempting to resolve any service should detect the circular dependency
        await expect(registry.locate('service-a')).rejects.toThrow(
          'Circular dependency detected: service-a -> service-b -> service-c -> service-a',
        )
      })

      it('should handle self-referential dependencies for factory', async () => {
        registry.add('service-a', Scope.Application, async (reg) => {
          await reg.locate('service-a')
          return { name: 'A' }
        })

        // Attempting to resolve any service should detect the circular dependency
        await expect(registry.locate('service-a')).rejects.toThrow(
          'Circular dependency detected: service-a -> service-a',
        )
      })

      it('should handle self-referential dependencies for builder', () => {
        const r = new DefaultRegistry()

        class ServiceABuilder implements ComponentBuilder<any> {
          @locate('service-a')
          private readonly a: any = $required()

          async build(): Promise<any> {
            return {}
          }
        }

        expect(() => {
          r.add('service-a', Scope.Application, ServiceABuilder)
        }).toThrow('Circular dependency detected: service-a -> service-a')
      })
    })
  })

  describe('alias', () => {
    describe('Basic Aliasing', () => {
      it('should allow locating a component through an alias', async () => {
        const factory = async () => ({ value: 'test' })
        registry.add('original-service', Scope.Application, factory)
        registry.alias('alias-service', 'original-service')

        const instance = await registry.locate<any>('alias-service')
        expect(instance).toBeDefined()
        expect(instance.value).toBe('test')
      })

      it('should allow chained aliases (alias to an alias)', async () => {
        const factory = async () => ({ value: 'test', id: Math.random() })
        registry.add('original-service', Scope.Application, factory)

        // Create first level alias
        registry.alias('first-alias', 'original-service')

        // Create second level alias (alias to an alias)
        registry.alias('second-alias', 'first-alias')

        // All should resolve to the same instance
        const original = await registry.locate<any>('original-service')
        const firstAlias = await registry.locate<any>('first-alias')
        const secondAlias = await registry.locate<any>('second-alias')

        expect(original.id).toBe(firstAlias.id)
        expect(original.id).toBe(secondAlias.id)
        expect(original.value).toBe('test')
      })

      it('should allow multiple aliases for the same target', async () => {
        const factory = async () => ({ value: 'test' })
        registry.add('original-service', Scope.Application, factory)
        registry.alias('alias-1', 'original-service')
        registry.alias('alias-2', 'original-service')

        const instance1 = await registry.locate<any>('alias-1')
        const instance2 = await registry.locate<any>('alias-2')
        expect(instance1).toBeDefined()
        expect(instance2).toBeDefined()
        expect(instance1.value).toBe('test')
        expect(instance2.value).toBe('test')
      })

      it('should share the same instance for Application scope', async () => {
        const factory = async () => ({ value: 'test', id: Math.random() })
        registry.add('original-service', Scope.Application, factory)
        registry.alias('alias-service', 'original-service')

        const instance1 = await registry.locate<any>('original-service')
        const instance2 = await registry.locate<any>('alias-service')
        expect(instance1.id).toBe(instance2.id)
      })
    })

    describe('Key Validation', () => {
      it('should reject invalid alias keys', () => {
        const invalidKeys = ['', '123service', 'my service', 'my@service', 'my#service', '_service']

        registry.add('original-service', Scope.Application, async () => ({}))

        for (const key of invalidKeys) {
          expect(() => {
            registry.alias(key, 'original-service')
          }).toThrow('Invalid alias key:')
        }
      })

      it('should reject invalid target keys', () => {
        const invalidKeys = ['', '123service', 'my service', 'my@service', 'my#service', '_service']

        registry.add('original-service', Scope.Application, async () => ({}))

        for (const key of invalidKeys) {
          expect(() => {
            registry.alias('valid-alias', key)
          }).toThrow('Invalid target key:')
        }
      })
    })

    describe('Error Cases', () => {
      it('should throw when target does not exist', () => {
        expect(() => {
          registry.alias('alias-service', 'non-existent-service')
        }).toThrow("No registration found for target key: 'non-existent-service'")
      })

      it('should throw when alias key is already in use as a registration', () => {
        registry.add('service-1', Scope.Application, async () => ({}))
        registry.add('service-2', Scope.Application, async () => ({}))

        expect(() => {
          registry.alias('service-2', 'service-1')
        }).toThrow('Key already in use')
      })

      it('should throw when alias key is already in use as an alias', () => {
        registry.add('service-1', Scope.Application, async () => ({}))
        registry.add('service-2', Scope.Application, async () => ({}))
        registry.alias('alias-service', 'service-1')

        expect(() => {
          registry.alias('alias-service', 'service-2')
        }).toThrow('Key already in use')
      })
    })

    describe('Advanced Cases', () => {
      it('should support path parameters in aliases', async () => {
        const factory = async () => ({ value: 'test' })
        registry.add('usersvc/{id}', Scope.Application, factory)
        registry.alias('user-service/{id}', 'usersvc/{id}')

        const instance = await registry.locate<any>({
          key: 'user-service/{id}',
          parameters: { id: '123' },
        })
        expect(instance).toBeDefined()
        expect(instance.value).toBe('test')
      })

      it('should maintain scope behavior through aliases', async () => {
        const factory = async () => ({ value: 'test', id: Math.random() })

        // Test Prototype scope
        registry.add('proto-service', Scope.Prototype, factory)
        registry.alias('alias-proto', 'proto-service')
        const proto1 = await registry.locate<any>('alias-proto')
        const proto2 = await registry.locate<any>('alias-proto')
        const proto3 = await registry.locate<any>('proto-service')
        expect(proto1.id).not.toBe(proto2.id)
        expect(proto1.id).not.toBe(proto3.id)

        // Test Event scope
        registry.add('event-service', Scope.Event, factory)
        registry.alias('alias-event', 'event-service')
        const event = { eventId: '123' }
        const event1 = await registry.locate<any>('alias-event', event)
        const event2 = await registry.locate<any>('alias-event', event)
        const event3 = await registry.locate<any>('event-service', event)
        expect(event1.id).toBe(event2.id)
        expect(event1.id).toBe(event3.id)

        // Test Application scope
        registry.add('app-service', Scope.Application, factory)
        registry.alias('alias-app', 'app-service')
        const app1 = await registry.locate<any>('alias-app')
        const app2 = await registry.locate<any>('alias-app')
        const app3 = await registry.locate<any>('app-service')
        expect(app1.id).toBe(app2.id)
        expect(app1.id).toBe(app3.id)
      })

      it('should support circular dependency detection through aliases', async () => {
        // Register service A that depends on alias-b
        registry.add('service-a', Scope.Application, async (reg) => {
          await reg.locate('service-b')
          return { name: 'A' }
        })

        // Create an alias for service-b
        registry.alias('alias-a', 'service-a')

        // Register service B that depends on service-a
        registry.add('service-b', Scope.Application, async (reg) => {
          await reg.locate('alias-a')
          return { name: 'B' }
        })

        // Attempting to resolve should detect the circular dependency
        await expect(registry.locate('service-a')).rejects.toThrow(
          'Circular dependency detected: service-a -> service-b -> service-a',
        )
        await expect(registry.locate('alias-a')).rejects.toThrow(
          'Circular dependency detected: service-a -> service-b -> service-a',
        )
        await expect(registry.locate('service-b')).rejects.toThrow(
          'Circular dependency detected: service-b -> service-a -> service-b',
        )
      })
    })
  })

  describe('locate', () => {
    describe('Basic Resolution', () => {
      it('should resolve a simple registration', async () => {
        const factory = async () => ({ value: 'test' })
        registry.add('my-service', Scope.Application, factory)

        const instance = await registry.locate<any>('my-service')
        expect(instance).toBeDefined()
        expect(instance.value).toBe('test')
      })

      it('should resolve using both key and options format', async () => {
        const factory = async () => ({ value: 'test' })
        registry.add('my-service', Scope.Application, factory)

        const instance1 = await registry.locate('my-service')
        const instance2 = await registry.locate({ key: 'my-service' })

        expect(instance1).toBeDefined()
        expect(instance2).toBeDefined()
        expect(instance1).toBe(instance2)
      })

      it('should pass the event context to the factory', async () => {
        const factory = async (_reg: Registry, event?: any) => ({
          eventId: event?.eventId,
        })
        registry.add('my-service', Scope.Event, factory)

        const event = { eventId: '123' }
        const instance = await registry.locate<any>('my-service', event)
        expect(instance.eventId).toBe('123')
      })
    })

    describe('Path Parameters', () => {
      it('should resolve path parameters in key', async () => {
        class BuilderA implements ComponentBuilder<any> {
          @parameters()
          private params: any = $required()

          async build(): Promise<any> {
            return { id: this.params?.id }
          }
        }
        registry.add('user/{id}', Scope.Application, BuilderA)

        const factory = async (_reg: Registry, _event?: any, params?: any) => ({
          id: params?.id,
        })
        registry.add('profile/{id}', Scope.Application, factory)

        const instance1 = await registry.locate<any>({
          key: 'user/{id}',
          parameters: { id: '123' },
        })
        const instance2 = await registry.locate<any>({
          key: 'profile/{id}',
          parameters: { id: '321' },
        })

        expect(instance1.id).toBe('123')
        expect(instance2.id).toBe('321')
      })

      it('should throw if required path parameters are missing', async () => {
        const factory = async () => ({ value: 'test' })
        registry.add('user/{id}/profile/{type}', Scope.Application, factory)

        await expect(
          registry.locate({
            key: 'user/{id}/profile/{type}',
            parameters: { id: '123' }, // missing type parameter
          }),
        ).rejects.toThrow("Key 'user/{id}/profile/{type}' requires the path parameters: 'type'")
      })

      it('should throw if extra path parameters are passed', async () => {
        const factory = async () => ({ value: 'test' })
        registry.add('profile/{type}', Scope.Application, factory)

        await expect(
          registry.locate({
            key: 'profile/{type}',
            parameters: { type: '123', extra: '456' },
          }),
        ).rejects.toThrow("Key 'profile/{type}' does not contain the path parameters: 'extra'")
      })

      it('should handle multiple path parameters', async () => {
        const factory = async (_reg: Registry, _event?: any, params?: any) => ({
          userId: params?.userId,
          profileId: params?.profileId,
        })
        registry.add('user/{userId}/profile/{profileId}', Scope.Application, factory)

        const instance = await registry.locate<any>({
          key: 'user/{userId}/profile/{profileId}',
          parameters: { userId: '123', profileId: '456' },
        })
        expect(instance.userId).toBe('123')
        expect(instance.profileId).toBe('456')
      })
    })

    describe('Optional Dependencies', () => {
      it('should return undefined for optional dependencies that do not exist', async () => {
        const instance = await registry.locate({
          key: 'non-existent-service',
          optional: true,
        })
        expect(instance).toBeUndefined()
      })

      it('should throw for non-optional dependencies that do not exist', async () => {
        await expect(registry.locate('non-existent-service')).rejects.toThrow('No registration found for key')
      })
    })

    describe('Scope Behavior', () => {
      it('should create new instances for Prototype scope', async () => {
        const factory = async () => ({ id: Math.random() })
        registry.add('proto-service', Scope.Prototype, factory)

        const instance1 = await registry.locate<any>('proto-service')
        const instance2 = await registry.locate<any>('proto-service')
        expect(instance1.id).not.toBe(instance2.id)
      })

      it('should reuse instances for Application scope', async () => {
        const factory = async () => ({ id: Math.random() })
        registry.add('app-service', Scope.Application, factory)

        const instance1 = await registry.locate<any>('app-service')
        const instance2 = await registry.locate<any>('app-service')
        expect(instance1.id).toBe(instance2.id)
      })

      it('should reuse instances for Event scope within same event', async () => {
        const factory = async () => ({ id: Math.random() })
        registry.add('event-service', Scope.Event, factory)

        const event1 = { eventId: '123' }
        const event2 = { eventId: '456' }

        const instance1 = await registry.locate<any>('event-service', event1)
        const instance2 = await registry.locate<any>('event-service', event1)
        const instance3 = await registry.locate<any>('event-service', event2)

        expect(instance1.id).toBe(instance2.id)
        expect(instance1.id).not.toBe(instance3.id)
      })

      it('should throw when Event scope is used without eventId', async () => {
        const factory = async () => ({ value: 'test' })
        registry.add('event-service', Scope.Event, factory)

        await expect(registry.locate('event-service')).rejects.toThrow(
          'Context with eventId is required for Event-scoped component',
        )
      })
    })

    describe('Error Cases', () => {
      it('should handle circular dependencies', async () => {
        registry.add('service-a', Scope.Application, async (reg) => {
          await reg.locate('service-b')
          return { name: 'A' }
        })

        registry.add('service-b', Scope.Application, async (reg) => {
          await reg.locate('service-a')
          return { name: 'B' }
        })

        await expect(registry.locate('service-a')).rejects.toThrow('Circular dependency detected')
      })
    })
  })

  describe('scopes', () => {
    // Test components
    class EventScopedService {
      getValue(): string {
        return 'event'
      }
    }

    class PrototypeScopedService {
      getValue(): string {
        return 'prototype'
      }
    }

    class SingletonScopedService {
      getValue(): string {
        return 'singleton'
      }
    }

    let r: Registry
    const event: EventContext = { eventId: 'test-event' }

    beforeEach(() => {
      r = new DefaultRegistry()

      // Register base services
      r.add('singletonService', Scope.Application, async () => new SingletonScopedService())
      r.add('eventService', Scope.Event, async () => new EventScopedService())
      r.add('protoService', Scope.Prototype, async () => new PrototypeScopedService())
    })

    describe('Event scope dependencies', () => {
      it('should allow Event components to depend on Prototype components', async () => {
        class TestServiceBuilder implements ComponentBuilder<any> {
          @locate('protoService')
          private readonly dep: any = $required()

          async build(): Promise<object> {
            return {}
          }
        }
        r.add('service', Scope.Event, TestServiceBuilder)
        await expect(r.locate('service', event)).resolves.toBeDefined()
      })

      it('should allow Event components to depend on Application components', async () => {
        class TestServiceBuilder implements ComponentBuilder<any> {
          @locate('singletonService')
          private readonly dep: any = $required()

          async build(): Promise<object> {
            return {}
          }
        }
        r.add('service', Scope.Event, TestServiceBuilder)
        await expect(r.locate('service', event)).resolves.toBeDefined()
      })

      it('should allow Event components to depend on Event components', async () => {
        class TestServiceBuilder implements ComponentBuilder<any> {
          @locate('eventService')
          private readonly dep: any = $required()

          async build(): Promise<object> {
            return {}
          }
        }
        r.add('service', Scope.Event, TestServiceBuilder)
        await expect(r.locate('service', event)).resolves.toBeDefined()
      })
    })

    describe('Application scope dependencies', () => {
      it('should allow Application components to depend on Prototype components', async () => {
        class TestServiceBuilder implements ComponentBuilder<any> {
          @locate('protoService')
          private readonly dep: any = $required()

          async build(): Promise<object> {
            return {}
          }
        }
        r.add('service', Scope.Application, TestServiceBuilder)
        await expect(r.locate('service')).resolves.toBeDefined()
      })

      it('should allow Application components to depend on Application components', async () => {
        class TestServiceBuilder implements ComponentBuilder<any> {
          @locate('singletonService')
          private readonly dep: any = $required()

          async build(): Promise<object> {
            return {}
          }
        }
        r.add('service', Scope.Application, TestServiceBuilder)
        await expect(r.locate('service')).resolves.toBeDefined()
      })

      it('should not allow Application components to depend on Event components', async () => {
        class TestServiceBuilder implements ComponentBuilder<any> {
          @locate('eventService')
          private readonly dep: any = $required()

          async build(): Promise<object> {
            return {}
          }
        }
        r.add('service', Scope.Application, TestServiceBuilder)
        await expect(r.locate('service')).rejects.toThrow(
          /Invalid dependency: 'eventService' \(Event\) cannot be injected into an Application-scoped component/,
        )
      })
    })

    describe('Prototype scope dependencies', () => {
      it('should allow Prototype components to depend on Prototype components', async () => {
        class TestServiceBuilder implements ComponentBuilder<any> {
          @locate('protoService')
          private readonly dep: any = $required()

          async build(): Promise<object> {
            return {}
          }
        }
        r.add('service', Scope.Prototype, TestServiceBuilder)
        await expect(r.locate('service')).resolves.toBeDefined()
      })

      it('should allow Prototype components to depend on Application components', async () => {
        class TestServiceBuilder implements ComponentBuilder<any> {
          @locate('singletonService')
          private readonly dep: any = $required()

          async build(): Promise<object> {
            return {}
          }
        }
        r.add('service', Scope.Prototype, TestServiceBuilder)
        await expect(r.locate('service')).resolves.toBeDefined()
      })

      it('should allow Prototype components to depend on Event components', async () => {
        class TestServiceBuilder implements ComponentBuilder<any> {
          @locate('eventService')
          private readonly dep: any = $required()

          async build(): Promise<object> {
            return {}
          }
        }
        r.add('service', Scope.Prototype, TestServiceBuilder)
        await expect(r.locate('service', event)).resolves.toBeDefined()
      })
    })
  })

  describe('providers', () => {
    describe('factories', () => {
      it('should receive registry parameter', async () => {
        const r = new DefaultRegistry()
        let receivedRegistry: Registry<EventContext> | undefined

        r.add('service', Scope.Application, async (registry) => {
          receivedRegistry = registry
          return { value: 42 }
        })

        await r.locate<any>('service')
        expect(receivedRegistry).toBe(r)
      })

      it('should receive event parameter when provided', async () => {
        const r = new DefaultRegistry()
        let receivedEvent: EventContext | undefined
        const testEvent: EventContext = {
          eventId: 'test-event',
          customData: 'test-value',
        }

        r.add('service', Scope.Event, async (registry, event) => {
          receivedEvent = event
          return { value: 42 }
        })

        await r.locate<any>('service', testEvent)
        expect(receivedEvent).toBe(testEvent)
        expect(receivedEvent?.eventId).toBe('test-event')
        expect(receivedEvent?.customData).toBe('test-value')
      })

      it('should receive path parameters when provided', async () => {
        let receivedParams: any
        const r = new DefaultRegistry()

        r.add('service/{id}', Scope.Application, async (registry, event, params) => {
          receivedParams = params
          return { value: 42 }
        })

        await r.locate<any>({
          key: 'service/{id}',
          parameters: { id: '123' },
        })
        expect(receivedParams.id).toBe('123')
      })

      it('should handle undefined event parameter for non-Event scopes', async () => {
        const r = new DefaultRegistry()
        let receivedEvent: EventContext | undefined

        r.add('service', Scope.Application, async (registry, event) => {
          receivedEvent = event
          return { value: 42 }
        })

        await r.locate<any>('service')
        expect(receivedEvent).toBeUndefined()
      })

      it('should allow using registry to locate dependencies', async () => {
        const r = new DefaultRegistry()

        // Register a dependency first
        r.add('dependency', Scope.Application, async () => ({ value: 'dep-value' }))

        // Register a service that uses the registry to locate the dependency
        r.add('service', Scope.Application, async (registry) => {
          const dep = await registry.locate<any>('dependency')
          return {
            depValue: dep.value,
          }
        })

        const instance = await r.locate<any>('service')
        expect(instance.depValue).toBe('dep-value')
      })

      it('should allow using registry and event together', async () => {
        const r = new DefaultRegistry()
        const testEvent: EventContext = { eventId: 'test-event' }

        // Register a dependency that uses the event
        r.add('eventDep', Scope.Event, async (registry, event) => ({
          eventId: event?.eventId,
        }))

        // Register a service that uses both registry and event
        r.add('service', Scope.Event, async (registry, event) => {
          const dep = await registry.locate<any>('eventDep', event)
          return {
            eventId: event?.eventId,
            depEventId: dep.eventId,
          }
        })

        const instance = await r.locate<any>('service', testEvent)
        expect(instance.eventId).toBe('test-event')
        expect(instance.depEventId).toBe('test-event')
      })
    })

    describe('builders', () => {
      // Application components - clean of any registry knowledge
      class Connection {
        connect(): string {
          return 'connected'
        }
      }

      class UserRepository {
        private readonly db: Connection

        constructor(db: Connection) {
          this.db = db
        }

        getDb(): Connection {
          return this.db
        }
      }

      class UserService {
        private readonly userRepo: UserRepository

        constructor(userRepo: UserRepository) {
          this.userRepo = userRepo
        }

        getRepo(): UserRepository {
          return this.userRepo
        }
      }

      // Builders that handle dependency injection
      class ConnectionBuilder implements ComponentBuilder<Connection> {
        async build(): Promise<Connection> {
          return new Connection()
        }
      }

      class UserRepositoryBuilder implements ComponentBuilder<UserRepository> {
        @locate('connection')
        private readonly connection: Connection = $required()

        async build(): Promise<UserRepository> {
          return new UserRepository(this.connection)
        }
      }

      class UserServiceBuilder implements ComponentBuilder<UserService> {
        @locate('repository')
        private readonly repository: UserRepository = $required()

        async build(): Promise<UserService> {
          return new UserService(this.repository)
        }
      }

      it('should properly inject dependencies using builders', async () => {
        const r = new DefaultRegistry()

        // Register components with their builders
        r.add('connection', Scope.Application, ConnectionBuilder)
        r.add('repository', Scope.Prototype, UserRepositoryBuilder)
        r.add('userService', Scope.Prototype, UserServiceBuilder)

        const userService = await r.locate<UserService>('userService')
        expect(userService).toBeInstanceOf(UserService)

        const repo1 = userService.getRepo()
        const repo2 = await r.locate<UserRepository>('repository')
        expect(repo1).toBeInstanceOf(UserRepository)
        expect(repo2).toBeInstanceOf(UserRepository)
        expect(repo1).not.toBe(repo2)

        const db1 = repo1.getDb()
        const db2 = repo2.getDb()
        expect(db1).toBeInstanceOf(Connection)
        expect(db2).toBeInstanceOf(Connection)
        expect(db1).toBe(db2)

        expect(db1.connect()).toBe('connected')
      })

      it('should support both factory functions and constructor-based builders', async () => {
        const r = new DefaultRegistry()

        // Register a mix of factory functions and constructor-based builders
        r.add('connection', Scope.Application, ConnectionBuilder)
        r.add('repository', Scope.Prototype, UserRepositoryBuilder)
        r.add('counter', Scope.Prototype, async () => ({ value: 42 }))

        const repo = await r.locate<UserRepository>('repository')
        const counter = await r.locate<{ value: number }>('counter')

        expect(repo).toBeInstanceOf(UserRepository)
        expect(repo.getDb()).toBeInstanceOf(Connection)
        expect(counter.value).toBe(42)
      })
    })
  })

  describe('lifecycles', () => {
    it('should handle lifecycle for factory-created instances', async () => {
      const r = new DefaultRegistry()
      const lifecycleEvents: string[] = []

      class TestLifecycle implements LifecycleManager<any> {
        instance: any

        constructor(instance: any) {
          this.instance = instance
        }

        async init(): Promise<void> {
          lifecycleEvents.push(`init:${String(this.instance.value)}`)
        }

        async destroy(): Promise<void> {
          lifecycleEvents.push(`destroy:${String(this.instance.value)}`)
        }
      }

      r.add({
        key: 'service',
        scope: Scope.Application,
        factory: async () => ({ value: 42 }),
        lifecycle: TestLifecycle,
      })

      const instance = await r.locate<any>('service')
      expect(instance.value).toBe(42)
      expect(lifecycleEvents).toEqual(['init:42'])

      await r.destroy()
      expect(lifecycleEvents).toEqual(['init:42', 'destroy:42'])
    })

    it('should handle lifecycle for builder-created instances', async () => {
      const r = new DefaultRegistry()
      const lifecycleEvents: string[] = []

      class TestServiceBuilder implements ComponentBuilder<any> {
        async build(): Promise<any> {
          return { value: 'test' }
        }
      }

      class TestLifecycle implements LifecycleManager<any> {
        instance: any

        constructor(instance: any) {
          this.instance = instance
        }

        async init(): Promise<void> {
          lifecycleEvents.push(`init:${String(this.instance.value)}`)
        }

        async destroy(): Promise<void> {
          lifecycleEvents.push(`destroy:${String(this.instance.value)}`)
        }
      }

      r.add({
        key: 'service',
        scope: Scope.Event,
        builder: TestServiceBuilder,
        lifecycle: TestLifecycle,
      })

      const event: EventContext = { eventId: 'test' }
      const instance = await r.locate<any>('service', event)
      expect(instance.value).toBe('test')
      expect(lifecycleEvents).toEqual(['init:test'])

      await r.destroy(event)
      expect(lifecycleEvents).toEqual(['init:test', 'destroy:test'])
    })

    it('should handle lifecycle for multiple instances', async () => {
      const r = new DefaultRegistry()
      const lifecycleEvents: string[] = []

      class TestLifecycle implements LifecycleManager<any> {
        instance: any

        constructor(instance: any) {
          this.instance = instance
        }

        async init(): Promise<void> {
          lifecycleEvents.push(`init:${String(this.instance.value)}`)
        }

        async destroy(): Promise<void> {
          lifecycleEvents.push(`destroy:${String(this.instance.value)}`)
        }
      }

      r.add({
        key: 'service1',
        scope: Scope.Event,
        factory: async () => ({ value: 'one' }),
        lifecycle: TestLifecycle,
      })

      r.add({
        key: 'service2',
        scope: Scope.Event,
        factory: async () => ({ value: 'two' }),
        lifecycle: TestLifecycle,
      })

      const event: EventContext = { eventId: 'test' }
      await r.locate('service1', event)
      await r.locate('service2', event)

      expect(lifecycleEvents).toEqual(['init:one', 'init:two'])

      await r.destroy(event)
      // Order of destroy is not guaranteed
      expect(lifecycleEvents).toHaveLength(4)
      expect(lifecycleEvents).toContain('destroy:one')
      expect(lifecycleEvents).toContain('destroy:two')
    })
  })

  describe('late binding', () => {
    it('should apply late binding to factory-created instances', async () => {
      const r = new DefaultRegistry()
      const bindingEvents: string[] = []

      r.add({
        key: 'service',
        scope: Scope.Application,
        factory: async () => ({ value: 42 }),
        binding: async (instance: any, registry) => {
          bindingEvents.push(`bound:${String(instance.value)}`)
          instance.bound = true
        },
      })

      const instance = await r.locate<any>('service')
      expect(instance.value).toBe(42)
      expect(instance.bound).toBe(true)
      expect(bindingEvents).toEqual(['bound:42'])
    })

    it('should apply late binding to builder-created instances', async () => {
      const r = new DefaultRegistry()
      const bindingEvents: string[] = []

      class TestServiceBuilder implements ComponentBuilder<any> {
        async build(): Promise<any> {
          return { value: 'test' }
        }
      }

      r.add({
        key: 'service',
        scope: Scope.Application,
        builder: TestServiceBuilder,
        binding: async (instance: any, registry) => {
          bindingEvents.push(`bound:${String(instance.value)}`)
          instance.bound = true
        },
      })

      const instance = await r.locate<any>('service')
      expect(instance.value).toBe('test')
      expect(instance.bound).toBe(true)
      expect(bindingEvents).toEqual(['bound:test'])
    })

    it('should provide registry, event and parameters to late binding', async () => {
      const r = new DefaultRegistry()
      const bindingEvents: string[] = []

      r.add({
        key: 'dependency',
        scope: Scope.Application,
        factory: async () => ({ dep: true }),
      })

      r.add({
        key: 'service/{timeout}',
        scope: Scope.Event,
        factory: async () => ({ value: 'test' }),
        binding: async (instance: any, registry, event, params) => {
          const dep = await registry.locate<any>('dependency')
          instance.hasDep = dep.dep
          instance.eventId = event?.eventId
          instance.timeout = params?.timeout
          bindingEvents.push('bound')
        },
      })

      const event: EventContext = { eventId: 'test-event' }
      const instance = await r.locate<any>({
        key: 'service/{timeout}',
        event,
        parameters: { timeout: 2000 },
      })

      expect(instance.hasDep).toBe(true)
      expect(instance.eventId).toBe('test-event')
      expect(instance.timeout).toBe(2000)
      expect(bindingEvents).toEqual(['bound'])
    })

    it('should handle both lifecycle and late binding', async () => {
      const r = new DefaultRegistry()
      const events: string[] = []

      class TestLifecycle implements LifecycleManager<any> {
        instance: any

        constructor(instance: any) {
          this.instance = instance
        }

        async init(): Promise<void> {
          events.push('init')
        }

        async destroy(): Promise<void> {
          events.push('destroy')
        }
      }

      r.add({
        key: 'service',
        scope: Scope.Application,
        factory: async () => ({ value: 'test' }),
        lifecycle: TestLifecycle,
        binding: async (instance) => {
          events.push('binding')
          instance.bound = true
        },
      })

      const instance = await r.locate<any>('service')
      expect(instance.bound).toBe(true)
      expect(events).toEqual(['binding', 'init'])

      await r.destroy()
      expect(events).toEqual(['binding', 'init', 'destroy'])
    })
  })
})

describe('DefaultRegistry concurrency', () => {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  it('should not report a circular dependency for concurrent locates that share a dependency', async () => {
    const r = new DefaultRegistry()
    r.add('shared', Scope.Application, async () => {
      await sleep(20)
      return { name: 'shared' }
    })
    r.add('a', Scope.Prototype, async (reg) => ({ dep: await reg.locate<any>('shared') }))
    r.add('b', Scope.Prototype, async (reg) => {
      await sleep(5)
      return { dep: await reg.locate<any>('shared') }
    })

    const [a, b] = await Promise.all([r.locate<any>('a'), r.locate<any>('b')])
    expect(a.dep).toBe(b.dep)
  })

  it('should create an Application instance once for concurrent locates', async () => {
    const r = new DefaultRegistry()
    let created = 0
    r.add('service', Scope.Application, async () => {
      created++
      await sleep(10)
      return { id: created }
    })

    const instances = await Promise.all([r.locate<any>('service'), r.locate<any>('service'), r.locate<any>('service')])
    expect(created).toBe(1)
    expect(instances[0]).toBe(instances[1])
    expect(instances[1]).toBe(instances[2])
  })

  it('should still detect a real circular dependency', async () => {
    const r = new DefaultRegistry()
    r.add('x', Scope.Prototype, async (reg) => ({ y: await reg.locate<any>('y') }))
    r.add('y', Scope.Prototype, async (reg) => ({ x: await reg.locate<any>('x') }))

    await expect(r.locate('x')).rejects.toThrow('Circular dependency detected: x -> y -> x')
  })

  it('should not cache an instance whose lifecycle init failed', async () => {
    const r = new DefaultRegistry()
    let attempts = 0
    class FlakyLifecycle implements LifecycleManager<any> {
      instance: any

      constructor(instance: any) {
        this.instance = instance
      }
      async init(): Promise<void> {
        attempts++
        if (attempts === 1) throw new Error('init failed')
      }
      async destroy(): Promise<void> {}
    }
    r.add({ key: 'flaky', scope: Scope.Application, factory: async () => ({ ok: true }), lifecycle: FlakyLifecycle })

    await expect(r.locate('flaky')).rejects.toThrow('init failed')
    const instance = await r.locate<any>('flaky')
    expect(instance.ok).toBe(true)
    expect(attempts).toBe(2)
  })

  it('should treat a plain function provider as a factory, not a builder', async () => {
    const r = new DefaultRegistry()
    // A non-async `function` has a prototype, so the old check treated it as a builder class
    r.add('fn', Scope.Application, function factory() {
      return Promise.resolve({ kind: 'factory' })
    })
    const instance = await r.locate<any>('fn')
    expect(instance.kind).toBe('factory')
  })
})

describe('DefaultRegistry has and scopeOf', () => {
  it('report the registration of a key or an alias', () => {
    const r = new DefaultRegistry()
    r.add('app-service', Scope.Application, async () => ({}))
    r.add('event-service', Scope.Event, async () => ({}))
    r.alias('app-alias', 'app-service')
    r.alias('alias-of-alias', 'app-alias')

    expect(r.has('app-service')).toBe(true)
    expect(r.has('alias-of-alias')).toBe(true)
    expect(r.has('missing')).toBe(false)
    expect(r.scopeOf('app-service')).toBe(Scope.Application)
    expect(r.scopeOf('event-service')).toBe(Scope.Event)
    expect(r.scopeOf('alias-of-alias')).toBe(Scope.Application)
    expect(r.scopeOf('missing')).toBeUndefined()
  })
})
