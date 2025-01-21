import { expect } from '@std/expect'
import { describe, it } from '@std/testing/bdd'

import { RegistryAPI } from '../lib/api.ts'
import {
  _getEventFieldName,
  _getKeyFieldName,
  _getLocateFieldMetadata,
  _getParametersFieldName,
  _getRegistryFieldName,
  builder,
  event,
  key,
  locate,
  parameters,
  registry,
} from '../lib/decorators.ts'
import {
  $optional,
  $required,
  Builder,
  EventContext,
  LateBindingFn,
  LifecycleManager,
  LifecycleManagerCtor,
  Registry,
  Scope,
} from '../lib/types.ts'
import { DefaultRegistry } from '../lib/registry.ts'

describe('Decorators', () => {
  describe('@key', () => {
    it('should work on instance fields assigned $required()', () => {
      class TestClass {
        @key()
        private testKey = $required()
      }

      const keyFieldName = _getKeyFieldName(TestClass)
      expect(keyFieldName).toBeDefined()
      expect(keyFieldName).toBe('testKey')
    })

    it('should throw error when field is assigned $optional()', () => {
      expect(() => {
        class TestClass {
          @key()
          private testKey = $optional()
        }
        new TestClass()
      }).toThrow('fields with a @key decorator must be assigned $required()')
    })

    it('should throw error when used on static fields', () => {
      expect(() => {
        class TestClass {
          @key()
          static testKey = $required()
        }
        new TestClass()
      }).toThrow('@key can only be used on class instance fields')
    })

    it('should throw error when field is not assigned a token symbol', () => {
      expect(() => {
        class TestClass {
          @key()
          private testKey = 'some value'
        }
        new TestClass()
      }).toThrow('fields with a @key decorator must be assigned $required()')
    })

    it('should throw error when used on methods', () => {
      expect(() => {
        class TestClass {
          @key()
          testMethod() {}
        }
        new TestClass()
      }).toThrow('@key can only be used on class instance fields')
    })
  })

  describe('@parameters', () => {
    it('should work on instance fields assigned $required()', () => {
      class TestClass {
        @parameters()
        private opts = $required()
      }

      const optionsFieldName = _getParametersFieldName(TestClass)
      expect(optionsFieldName).toBeDefined()
      expect(optionsFieldName).toBe('opts')
    })

    it('should throw error when field is assigned $optional()', () => {
      expect(() => {
        class TestClass {
          @parameters()
          private opts = $optional()
        }
        new TestClass()
      }).toThrow('fields with a @parameters decorator must be assigned $required()')
    })

    it('should throw error when used on static fields', () => {
      expect(() => {
        class TestClass {
          @parameters()
          static opts = $required()
        }
        new TestClass()
      }).toThrow('@parameters can only be used on class instance fields')
    })

    it('should throw error when field is not assigned a token symbol', () => {
      expect(() => {
        class TestClass {
          @parameters()
          private opts = 'some value'
        }
        new TestClass()
      }).toThrow('fields with a @parameters decorator must be assigned $required()')
    })

    it('should throw error when used on methods', () => {
      expect(() => {
        class TestClass {
          @parameters()
          testMethod() {}
        }
        new TestClass()
      }).toThrow('@parameters can only be used on class instance fields')
    })
  })

  describe('@registry', () => {
    it('should work on instance fields assigned $required()', () => {
      class TestClass {
        @registry()
        private reg = $required()
      }

      const registryFieldName = _getRegistryFieldName(TestClass)
      expect(registryFieldName).toBeDefined()
      expect(registryFieldName).toBe('reg')
    })

    it('should throw error when field is assigned $optional()', () => {
      expect(() => {
        class TestClass {
          @registry()
          private reg = $optional()
        }
        new TestClass()
      }).toThrow('fields with a @registry decorator must be assigned $required()')
    })

    it('should throw error when used on static fields', () => {
      expect(() => {
        class TestClass {
          @registry()
          static reg = $required()
        }
        new TestClass()
      }).toThrow('@registry can only be used on class instance fields')
    })

    it('should throw error when field is not assigned a token symbol', () => {
      expect(() => {
        class TestClass {
          @registry()
          private reg = 'some value'
        }
        new TestClass()
      }).toThrow('fields with a @registry decorator must be assigned $required()')
    })

    it('should throw error when used on methods', () => {
      expect(() => {
        class TestClass {
          @registry()
          testMethod() {}
        }
        new TestClass()
      }).toThrow('@registry can only be used on class instance fields')
    })
  })

  describe('@event', () => {
    it('should work on instance fields assigned $required()', () => {
      class TestClass {
        @event()
        private evt = $required()
      }

      const eventFieldName = _getEventFieldName(TestClass)
      expect(eventFieldName).toBeDefined()
      expect(eventFieldName).toBe('evt')
    })

    it('should work on instance fields assigned $optional()', () => {
      class TestClass {
        @event()
        private evt = $optional()
      }

      const eventFieldName = _getEventFieldName(TestClass)
      expect(eventFieldName).toBeDefined()
      expect(eventFieldName).toBe('evt')
    })

    it('should throw error when used on static fields', () => {
      expect(() => {
        class TestClass {
          @event()
          static evt = $required()
        }
        new TestClass()
      }).toThrow('@event can only be used on class instance fields')
    })

    it('should throw error when field is not assigned a token symbol', () => {
      expect(() => {
        class TestClass {
          @event()
          private evt = 'some value'
        }
        new TestClass()
      }).toThrow('fields with a @event decorator must be assigned $required()')
    })

    it('should throw error when used on methods', () => {
      expect(() => {
        class TestClass {
          @event()
          testMethod() {}
        }
        new TestClass()
      }).toThrow('@event can only be used on class instance fields')
    })

    it('should allow event injection only in EVENT scope', async () => {
      const r = new DefaultRegistry()
      const testContext: EventContext = { eventId: 'test' }

      class ServiceWithContextBuilder implements Builder<any> {
        @event()
        private readonly e: EventContext = $required()

        async build(): Promise<object> {
          return { eventId: this.e.eventId }
        }
      }

      // Should work in EVENT scope
      r.add('eventService', Scope.EVENT, ServiceWithContextBuilder)
      expect((await r.locate<any>('eventService', testContext)).eventId).toBe('test')

      // Should fail in PROTOTYPE scope
      r.add('protoService', Scope.PROTOTYPE, ServiceWithContextBuilder)
      await expect(r.locate('protoService'))
        .rejects.toThrow('Event context is required for @event injection')

      // Should fail in APPLICATION scope
      r.add('singletonService', Scope.APPLICATION, ServiceWithContextBuilder)
      await expect(r.locate('singletonService'))
        .rejects.toThrow('Event context is required for @event injection')
    })
  })

  describe('@locate', () => {
    it('should work on instance fields assigned $required()', () => {
      class TestClass {
        @locate('config')
        private cfg = $required()
      }

      const metadata = _getLocateFieldMetadata(TestClass)
      expect(metadata).toBeDefined()
      expect(metadata.length).toBe(1)
      expect(metadata[0].field).toBe('cfg')
      expect(metadata[0].key).toBe('config')
      expect(metadata[0].parameters).toBeUndefined()
    })

    it('should work on instance fields assigned $optional()', () => {
      class TestClass {
        @locate('config')
        private cfg = $optional()
      }

      const metadata = _getLocateFieldMetadata(TestClass)
      expect(metadata).toBeDefined()
      expect(metadata.length).toBe(1)
      expect(metadata[0].field).toBe('cfg')
      expect(metadata[0].key).toBe('config')
      expect(metadata[0].parameters).toBeUndefined()
    })

    it('should support optional configuration options', () => {
      const opts = { version: '1.0' }
      class TestClass {
        @locate('config', opts)
        private cfg = $required()
      }

      const metadata = _getLocateFieldMetadata(TestClass)
      expect(metadata).toBeDefined()
      expect(metadata.length).toBe(1)
      expect(metadata[0].field).toBe('cfg')
      expect(metadata[0].key).toBe('config')
      expect(metadata[0].parameters).toBe(opts)
    })

    it('should support multiple locate decorators in the same class', () => {
      class TestClass {
        @locate('config')
        private cfg = $required()
        @locate('logger')
        private log = $optional()
        @locate('db', { pool: 5 })
        private db = $required()
      }

      const metadata = _getLocateFieldMetadata(TestClass)
      expect(metadata).toBeDefined()
      expect(metadata.length).toBe(3)

      // Config dependency
      expect(metadata[0].field).toBe('cfg')
      expect(metadata[0].key).toBe('config')
      expect(metadata[0].parameters).toBeUndefined()

      // Logger dependency
      expect(metadata[1].field).toBe('log')
      expect(metadata[1].key).toBe('logger')
      expect(metadata[1].parameters).toBeUndefined()

      // DB dependency with options
      expect(metadata[2].field).toBe('db')
      expect(metadata[2].key).toBe('db')
      expect(metadata[2].parameters).toEqual({ pool: 5 })
    })

    it('should throw error when used on static fields', () => {
      expect(() => {
        class TestClass {
          @locate('config')
          static cfg = $required()
        }
        new TestClass()
      }).toThrow('@locate can only be used on class instance fields')
    })

    it('should throw error when field is not assigned a token symbol', () => {
      expect(() => {
        class TestClass {
          @locate('config')
          private cfg = 'some value'
        }
        new TestClass()
      }).toThrow('fields with a @locate decorator must be assigned $required() or $optional()')
    })

    it('should throw error when used on methods', () => {
      expect(() => {
        class TestClass {
          @locate('config')
          testMethod() {}
        }
        new TestClass()
      }).toThrow('@locate can only be used on class instance fields')
    })
  })

  describe('@builder', () => {
    describe('key-scope signature', () => {
      it('should register builder with default registry when using key and scope', () => {
        const defaultRegistry = RegistryAPI.getRegistry()
        const registered = new Set<string>()
        const originalRegister = defaultRegistry.add
        defaultRegistry.add = (options: any) => {
          registered.add(options.key)
        }

        @builder('test-service', Scope.APPLICATION)
        class TestBuilder implements Builder<unknown> {
          async build() {
            return {}
          }
        }

        expect(registered.has('test-service')).toBe(true)
        defaultRegistry.add = originalRegister
      })

      it('should throw error when scope is not provided', () => {
        expect(() => {
          @builder('test-service')
          class TestBuilder implements Builder<unknown> {
            async build() {
              return {}
            }
          }
        }).toThrow('Scope must be provided when using key-scope signature')
      })

      it('should support all scope types', () => {
        const registered = new Map<string, Scope>()
        const defaultRegistry = RegistryAPI.getRegistry()
        const originalRegister = defaultRegistry.add
        defaultRegistry.add = (options: any) => {
          registered.set(options.key, options.scope)
        }

        @builder('app-service', Scope.APPLICATION)
        class AppBuilder implements Builder<unknown> {
          async build() {
            return {}
          }
        }

        @builder('event-service', Scope.EVENT)
        class EventBuilder implements Builder<unknown> {
          async build() {
            return {}
          }
        }

        @builder('proto-service', Scope.PROTOTYPE)
        class ProtoBuilder implements Builder<unknown> {
          async build() {
            return {}
          }
        }

        expect(registered.get('app-service')).toBe(Scope.APPLICATION)
        expect(registered.get('event-service')).toBe(Scope.EVENT)
        expect(registered.get('proto-service')).toBe(Scope.PROTOTYPE)
        defaultRegistry.add = originalRegister
      })
    })

    describe('options signature', () => {
      it('should register builder with custom registry when provided', () => {
        const customRegistry: Registry<EventContext> = {
          add: () => {},
          alias: () => {},
          locate: async () => ({} as any),
          destroy: async () => {},
        }
        const registered = new Set<string>()
        customRegistry.add = (options: any) => {
          registered.add(options.key)
        }

        @builder({
          key: 'test-service',
          scope: Scope.APPLICATION,
          registry: customRegistry,
        })
        class TestBuilder implements Builder<unknown> {
          async build() {
            return {}
          }
        }

        expect(registered.has('test-service')).toBe(true)
      })

      it('should support custom lifecycle manager', () => {
        const defaultRegistry = RegistryAPI.getRegistry()
        let lifecycleUsed = false
        const originalRegister = defaultRegistry.add

        class CustomLifecycle implements LifecycleManager<unknown> {
          constructor(readonly instance: unknown) {
            lifecycleUsed = true
          }
          async init() {}
          async destroy() {}
        }

        defaultRegistry.add = (options: any) => {
          expect(options.lifecycle).toBe(CustomLifecycle)
        }

        @builder({
          key: 'test-service',
          scope: Scope.APPLICATION,
          lifecycle: CustomLifecycle as LifecycleManagerCtor<unknown>,
        })
        class TestBuilder implements Builder<unknown> {
          async build() {
            return {}
          }
        }

        expect(lifecycleUsed).toBe(false) // Lifecycle is only used when instance is created
        defaultRegistry.add = originalRegister
      })

      it('should support custom binding function', () => {
        const defaultRegistry = RegistryAPI.getRegistry()
        const originalRegister = defaultRegistry.add
        let bindingCalled = false

        const customBinding: LateBindingFn<unknown> = async () => {
          bindingCalled = true
        }

        defaultRegistry.add = (options: any) => {
          expect(options.binding).toBe(customBinding)
        }

        @builder({
          key: 'test-service',
          scope: Scope.APPLICATION,
          binding: customBinding,
        })
        class TestBuilder implements Builder<unknown> {
          async build() {
            return {}
          }
        }

        expect(bindingCalled).toBe(false) // Binding is only called when instance is created
        defaultRegistry.add = originalRegister
      })
    })

    it('should throw error when used on non-class declarations', () => {
      expect(() => {
        class TestClass {
          @builder('test', Scope.APPLICATION)
          private testMethod() {}
        }
        new TestClass()
      }).toThrow('@builder can only be used on classes')
    })
  })

  describe('Integration Tests', () => {
    describe('Builder Dependencies', () => {
      interface DbOptions {
        readonly schema: string
      }

      // Mock interfaces for our components
      interface DbConnection {
        schema: string
        connect(): Promise<void>
      }

      interface UserRepository {
        connection: DbConnection
        findById(id: string): Promise<User>
      }

      interface User {
        id: string
        name: string
      }

      interface UserService {
        repository: UserRepository
        getUser(id: string): Promise<User>
      }

      it('should correctly inject dependencies with @key, @parameters, @registry and @locate decorators', async () => {
        // First, create the connection builder
        @builder('db/{schema}', Scope.APPLICATION)
        class DbConnectionBuilder implements Builder<DbConnection> {
          @registry()
          private registry: Registry = $required()

          @key()
          private key: string = $required()

          @parameters()
          private opts: DbConnection = $required()

          async build(): Promise<DbConnection> {
            return new (class implements DbConnection {
              constructor(readonly schema: string, readonly key: string, readonly registry: Registry) {}
              async connect() {}
            })(this.opts.schema, this.key, this.registry)
          }
        }

        // Then create the repository that depends on the connection
        @builder('user-repository', Scope.APPLICATION)
        class UserRepositoryBuilder implements Builder<UserRepository> {
          @key()
          private k = $required()

          @locate('db/{schema}', { schema: 'users' })
          private connection: DbConnection = $required()

          async build(): Promise<UserRepository> {
            return new (class implements UserRepository {
              constructor(readonly connection: DbConnection) {}
              async findById(id: string) {
                return { id, name: 'Test User' }
              }
            })(this.connection)
          }
        }

        // Finally create the service that depends on the repository
        @builder('user-service', Scope.APPLICATION)
        class UserServiceBuilder implements Builder<UserService> {
          @key()
          private k = $required()

          @locate('user-repository')
          private repository: UserRepository = $required()

          async build(): Promise<UserService> {
            return new (class implements UserService {
              constructor(readonly repository: UserRepository) {}
              async getUser(id: string) {
                return await this.repository.findById(id)
              }
            })(this.repository)
          }
        }

        // Get the default registry
        const r = RegistryAPI.getRegistry()

        // Create a user service instance
        const userService = await r.locate<UserService>('user-service')

        // Verify the dependency chain
        expect(userService.repository).toBeDefined()
        expect(userService.repository.connection).toBeDefined()
        expect((userService.repository.connection as any).key).toBe('db/{schema}')
        expect((userService.repository.connection as any).registry).toBe(r)
        expect(userService.repository.connection.schema).toBe('users')

        // Test the service functionality
        const user = await userService.getUser('123')
        expect(user.id).toBe('123')
        expect(user.name).toBe('Test User')
      })

      it('should support optional parameters with @parameters decorator', async () => {
        interface ConnectionConfig {
          readonly timeout: number
          readonly retries: number | null
        }

        interface ConfigurableConnection {
          readonly timeout: number
          readonly retries: number
          connect(): Promise<void>
        }

        interface ConfigurableRepository {
          readonly conn1: ConfigurableConnection
          readonly conn2: ConfigurableConnection
          find(): Promise<string[]>
        }

        // Connection builder that uses optional configuration
        @builder('connection/{timeout}/{retries}', Scope.APPLICATION)
        class ConfigurableConnectionBuilder implements Builder<ConfigurableConnection> {
          @parameters()
          private config: ConnectionConfig = $required()

          async build(): Promise<ConfigurableConnection> {
            return new (class implements ConfigurableConnection {
              constructor(
                readonly timeout: number,
                readonly retries: number,
              ) {}
              async connect() {}
            })(
              // Use default values if options not provided
              this.config?.timeout,
              this.config?.retries ?? 3,
            )
          }
        }

        // Repository that depends on the configurable connection
        @builder('configurable-repository', Scope.APPLICATION)
        class ConfigurableRepositoryBuilder implements Builder<ConfigurableRepository> {
          @key()
          private key: string = $required()

          @locate('connection/{timeout}/{retries}', { timeout: 2000, retries: null })
          private conn1: ConfigurableConnection = $required()

          @locate('connection/{timeout}/{retries}', { timeout: 3000, retries: 5 })
          private conn2: ConfigurableConnection = $required()

          async build(): Promise<ConfigurableRepository> {
            return new (class implements ConfigurableRepository {
              constructor(
                readonly conn1: ConfigurableConnection,
                readonly conn2: ConfigurableConnection,
              ) {}
              async find() {
                return ['item1', 'item2']
              }
            })(this.conn1, this.conn2)
          }
        }

        const registry = RegistryAPI.getRegistry()

        // Test with no configuration
        const repo = await registry.locate<ConfigurableRepository>('configurable-repository')
        expect(repo.conn1.timeout).toBe(2000)
        expect(repo.conn1.retries).toBe(3)

        expect(repo.conn2.timeout).toBe(3000)
        expect(repo.conn2.retries).toBe(5)
      })

      it('should throw error when path parameter is missing in input', async () => {
        const registry = RegistryAPI.getRegistry()
        registry.add<any>('connection/{timeout}', Scope.APPLICATION, async () => {})

        // Try to locate a component with missing path parameter
        await expect(
          registry.locate<any>('connection/{timeout}'),
        ).rejects.toThrow('Key requires the following path parameters: timeout')
      })

      it('should throw error when input has extra path parameter', async () => {
        const registry = RegistryAPI.getRegistry()
        registry.add<any>('connection/test', Scope.APPLICATION, async () => {})

        // Try to locate a component with an extra path parameter
        await expect(
          registry.locate<any>({
            key: 'connection/test',
            parameters: { extraParam: 'value' },
          }),
        ).rejects.toThrow('Key does not contain the following path parameters: extraParam')
      })

      it('should detect circular dependencies between builders with @locate decorators', async () => {
        interface ServiceA {
          name: string
          b: ServiceB
        }

        interface ServiceB {
          name: string
          a: ServiceA
        }

        class ServiceABuilder implements Builder<ServiceA> {
          @locate('service-b')
          private b: ServiceB = $required()

          async build(): Promise<ServiceA> {
            return {
              name: 'A',
              b: this.b,
            }
          }
        }

        class ServiceBBuilder implements Builder<ServiceB> {
          @locate('service-a')
          private a: ServiceA = $required()

          async build(): Promise<ServiceB> {
            return {
              name: 'B',
              a: this.a,
            }
          }
        }

        const registry = RegistryAPI.getRegistry()

        // Register service-b first
        registry.add<ServiceB>('service-b', Scope.APPLICATION, ServiceBBuilder)

        // Then try to register service-a, which should detect the circular dependency
        expect(() => {
          registry.add<ServiceA>('service-a', Scope.APPLICATION, ServiceABuilder)
        }).toThrow('Circular dependency detected: service-a -> service-b -> service-a')
      })
    })
  })
})
