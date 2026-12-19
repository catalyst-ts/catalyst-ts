import { describe, expect, it } from 'vitest'

import { RegistryAPI } from './api.ts'
import {
  _getEventFieldName,
  _getKeyFieldName,
  _getLocateFieldMetadata,
  _getParametersFieldName,
  _getRegistryFieldName,
  Builder,
  event,
  key,
  locate,
  parameters,
  registry,
} from './decorators.ts'
import {
  $optional,
  $required,
  type ComponentBuilder,
  type EventContext,
  type LateBindingFn,
  type LifecycleManager,
  type LifecycleManagerCtor,
  type Registry,
  Scope,
} from './types.ts'
import { DefaultRegistry } from './registry.ts'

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
      }).toThrow("Field 'testKey' with a @key decorator must be assigned $required()")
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
      }).toThrow("Field 'testKey' with a @key decorator must be assigned $required()")
    })

    it('should throw error when used on methods', () => {
      expect(() => {
        class TestClass {
          // @ts-expect-error: the type allows only fields, and the test checks the run-time check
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
      }).toThrow("Field 'opts' with a @parameters decorator must be assigned $required()")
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
      }).toThrow("Field 'opts' with a @parameters decorator must be assigned $required()")
    })

    it('should throw error when used on methods', () => {
      expect(() => {
        class TestClass {
          // @ts-expect-error: the type allows only fields, and the test checks the run-time check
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
      }).toThrow("Field 'reg' with a @registry decorator must be assigned $required()")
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
      }).toThrow("Field 'reg' with a @registry decorator must be assigned $required()")
    })

    it('should throw error when used on methods', () => {
      expect(() => {
        class TestClass {
          // @ts-expect-error: the type allows only fields, and the test checks the run-time check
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
      }).toThrow("Field 'evt' with a @event decorator must be assigned $required() or $optional()")
    })

    it('should throw error when used on methods', () => {
      expect(() => {
        class TestClass {
          // @ts-expect-error: the type allows only fields, and the test checks the run-time check
          @event()
          testMethod() {}
        }
        new TestClass()
      }).toThrow('@event can only be used on class instance fields')
    })

    it('should allow event injection only in Event scope', async () => {
      const r = new DefaultRegistry()
      const testContext: EventContext = { eventId: 'test' }

      class ServiceWithContextBuilder implements ComponentBuilder<any> {
        @event()
        private readonly e: EventContext = $required()

        async build(): Promise<object> {
          return { eventId: this.e.eventId }
        }
      }

      // Should work in Event scope
      r.add('eventService', Scope.Event, ServiceWithContextBuilder)
      expect((await r.locate<any>('eventService', testContext)).eventId).toBe('test')

      // Should fail in Prototype scope
      r.add('protoService', Scope.Prototype, ServiceWithContextBuilder)
      await expect(r.locate('protoService')).rejects.toThrow('Event context is required for @event injection')

      // Should fail in Application scope
      r.add('singletonService', Scope.Application, ServiceWithContextBuilder)
      await expect(r.locate('singletonService')).rejects.toThrow('Event context is required for @event injection')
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
      }).toThrow("Field 'cfg' with a @locate decorator must be assigned $required() or $optional()")
    })

    it('should throw error when used on methods', () => {
      expect(() => {
        class TestClass {
          // @ts-expect-error: the type allows only fields, and the test checks the run-time check
          @locate('config')
          testMethod() {}
        }
        new TestClass()
      }).toThrow('@locate can only be used on class instance fields')
    })
  })

  describe('@Builder', () => {
    describe('key-scope signature', () => {
      it('should register builder with default registry when using key and scope', () => {
        const defaultRegistry = RegistryAPI.getRegistry()
        const registered = new Set<string>()
        const originalRegister = defaultRegistry.add
        defaultRegistry.add = (options: any) => {
          registered.add(options.key)
        }

        @Builder('test-service', Scope.Application)
        class TestBuilder implements ComponentBuilder<unknown> {
          async build() {
            return {}
          }
        }

        expect(registered.has('test-service')).toBe(true)
        defaultRegistry.add = originalRegister
      })

      it('should throw error when scope is not provided', () => {
        expect(() => {
          @Builder('test-service')
          class TestBuilder implements ComponentBuilder<unknown> {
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

        @Builder('app-service', Scope.Application)
        class AppBuilder implements ComponentBuilder<unknown> {
          async build() {
            return {}
          }
        }

        @Builder('event-service', Scope.Event)
        class EventBuilder implements ComponentBuilder<unknown> {
          async build() {
            return {}
          }
        }

        @Builder('proto-service', Scope.Prototype)
        class ProtoBuilder implements ComponentBuilder<unknown> {
          async build() {
            return {}
          }
        }

        expect(registered.get('app-service')).toBe(Scope.Application)
        expect(registered.get('event-service')).toBe(Scope.Event)
        expect(registered.get('proto-service')).toBe(Scope.Prototype)
        defaultRegistry.add = originalRegister
      })
    })

    describe('options signature', () => {
      it('should register builder with custom registry when provided', () => {
        const customRegistry: Registry<EventContext> = {
          add: () => {},
          alias: () => {},
          has: () => false,
          scopeOf: () => undefined,
          list: () => [],
          getMetadata: () => undefined,
          locate: async () => ({}) as any,
          destroy: async () => {},
        }
        const registered = new Set<string>()
        customRegistry.add = (options: any) => {
          registered.add(options.key)
        }

        @Builder({
          key: 'test-service',
          scope: Scope.Application,
          registry: customRegistry,
        })
        class TestBuilder implements ComponentBuilder<unknown> {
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
          readonly instance: unknown

          constructor(instance: unknown) {
            this.instance = instance
            lifecycleUsed = true
          }
          async init() {}
          async destroy() {}
        }

        defaultRegistry.add = (options: any) => {
          expect(options.lifecycle).toBe(CustomLifecycle)
        }

        @Builder({
          key: 'test-service',
          scope: Scope.Application,
          lifecycle: CustomLifecycle as LifecycleManagerCtor<unknown>,
        })
        class TestBuilder implements ComponentBuilder<unknown> {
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

        @Builder({
          key: 'test-service',
          scope: Scope.Application,
          binding: customBinding,
        })
        class TestBuilder implements ComponentBuilder<unknown> {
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
          // @ts-expect-error: the type allows only classes, and the test checks the run-time check
          @Builder('test', Scope.Application)
          private testMethod() {}
        }
        new TestClass()
      }).toThrow('@Builder can only be used on classes')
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
        @Builder('db/{schema}', Scope.Application)
        class DbConnectionBuilder implements ComponentBuilder<DbConnection> {
          @registry()
          private registry: Registry = $required()

          @key()
          private key: string = $required()

          @parameters()
          private opts: DbConnection = $required()

          async build(): Promise<DbConnection> {
            return new (class implements DbConnection {
              readonly schema: string
              readonly key: string
              readonly registry: Registry

              constructor(schema: string, key: string, registry: Registry) {
                this.schema = schema
                this.key = key
                this.registry = registry
              }
              async connect() {}
            })(this.opts.schema, this.key, this.registry)
          }
        }

        // Then create the repository that depends on the connection
        @Builder('user-repository', Scope.Application)
        class UserRepositoryBuilder implements ComponentBuilder<UserRepository> {
          @key()
          private k = $required()

          @locate('db/{schema}', { schema: 'users' })
          private connection: DbConnection = $required()

          async build(): Promise<UserRepository> {
            return new (class implements UserRepository {
              readonly connection: DbConnection

              constructor(connection: DbConnection) {
                this.connection = connection
              }
              async findById(id: string) {
                return { id, name: 'Test User' }
              }
            })(this.connection)
          }
        }

        // Finally create the service that depends on the repository
        @Builder('user-service', Scope.Application)
        class UserServiceBuilder implements ComponentBuilder<UserService> {
          @key()
          private k = $required()

          @locate('user-repository')
          private repository: UserRepository = $required()

          async build(): Promise<UserService> {
            return new (class implements UserService {
              readonly repository: UserRepository

              constructor(repository: UserRepository) {
                this.repository = repository
              }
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
        @Builder('connection/{timeout}/{retries}', Scope.Application)
        class ConfigurableConnectionBuilder implements ComponentBuilder<ConfigurableConnection> {
          @parameters()
          private config: ConnectionConfig = $required()

          async build(): Promise<ConfigurableConnection> {
            return new (class implements ConfigurableConnection {
              readonly timeout: number
              readonly retries: number

              constructor(timeout: number, retries: number) {
                this.timeout = timeout
                this.retries = retries
              }
              async connect() {}
            })(
              // Use default values if options not provided
              this.config?.timeout,
              this.config?.retries ?? 3,
            )
          }
        }

        // Repository that depends on the configurable connection
        @Builder('configurable-repository', Scope.Application)
        class ConfigurableRepositoryBuilder implements ComponentBuilder<ConfigurableRepository> {
          @key()
          private key: string = $required()

          @locate('connection/{timeout}/{retries}', {
            timeout: 2000,
            retries: null,
          })
          private conn1: ConfigurableConnection = $required()

          @locate('connection/{timeout}/{retries}', {
            timeout: 3000,
            retries: 5,
          })
          private conn2: ConfigurableConnection = $required()

          async build(): Promise<ConfigurableRepository> {
            return new (class implements ConfigurableRepository {
              readonly conn1: ConfigurableConnection
              readonly conn2: ConfigurableConnection

              constructor(conn1: ConfigurableConnection, conn2: ConfigurableConnection) {
                this.conn1 = conn1
                this.conn2 = conn2
              }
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
        registry.add<any>('connection/{timeout}', Scope.Application, async () => {})

        // Try to locate a component with missing path parameter
        await expect(registry.locate<any>('connection/{timeout}')).rejects.toThrow(
          "Key 'connection/{timeout}' requires the path parameters: 'timeout'",
        )
      })

      it('should throw error when input has extra path parameter', async () => {
        const registry = RegistryAPI.getRegistry()
        registry.add<any>('connection/test', Scope.Application, async () => {})

        // Try to locate a component with an extra path parameter
        await expect(
          registry.locate<any>({
            key: 'connection/test',
            parameters: { extraParam: 'value' },
          }),
        ).rejects.toThrow("Key 'connection/test' does not contain the path parameters: 'extraParam'")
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

        class ServiceABuilder implements ComponentBuilder<ServiceA> {
          @locate('service-b')
          private b: ServiceB = $required()

          async build(): Promise<ServiceA> {
            return {
              name: 'A',
              b: this.b,
            }
          }
        }

        class ServiceBBuilder implements ComponentBuilder<ServiceB> {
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
        registry.add<ServiceB>('service-b', Scope.Application, ServiceBBuilder)

        // Then try to register service-a, which should detect the circular dependency
        expect(() => {
          registry.add<ServiceA>('service-a', Scope.Application, ServiceABuilder)
        }).toThrow('Circular dependency detected: service-a -> service-b -> service-a')
      })
    })
  })
})
