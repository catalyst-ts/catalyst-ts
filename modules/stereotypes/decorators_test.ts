import { beforeEach, describe, expect, it } from 'vitest'

import {
  Component,
  ComponentCatalog,
  Controller,
  defaultComponentCatalog,
  DEFAULT_NAMESPACE,
  getAllMappingDetails,
  getComponentDetails,
  getMappingDetails,
  mapping,
  queryComponents,
  Repository,
  Service,
} from './decorators.ts'
import { isValidComponentName, isValidComponentNamespace, isValidMappingPattern, Stereotype } from './types.ts'

describe('Stereotype Decorators', () => {
  describe('Component Names', () => {
    it('should accept valid component names', () => {
      const validNames = ['MyComponent', 'user-service', 'path/to/component', 'name_with_underscore', 'template{id}']

      validNames.forEach((name) => {
        expect(isValidComponentName(name)).toBe(true)
      })
    })

    it('should reject invalid component names', () => {
      const invalidNames = [
        '', // empty string
        '1Component', // starts with number
        'my:component', // contains colon
        'invalid@name', // contains @
        'space name', // contains space
      ]

      invalidNames.forEach((name) => {
        expect(isValidComponentName(name)).toBe(false)
      })
    })
  })

  describe('Component Namespaces', () => {
    it('should accept valid namespaces', () => {
      const validNamespaces = [
        'com.example.app',
        'org.apache.commons',
        'my.custom.service',
        'single',
        'with_underscore.name',
        'with0number.name9',
      ]

      validNamespaces.forEach((namespace) => {
        expect(isValidComponentNamespace(namespace)).toBe(true)
      })
    })

    it('should reject invalid namespaces', () => {
      const invalidNamespaces = [
        '', // empty string
        '.', // single dot
        'com.', // ends with dot
        '.com', // starts with dot
        'com..example', // consecutive dots
        'com.UPPER.case', // uppercase not allowed
        'com.space name', // spaces not allowed
        'com.#invalid.name', // special characters not allowed
      ]

      invalidNamespaces.forEach((namespace) => {
        expect(isValidComponentNamespace(namespace)).toBe(false)
      })
    })
  })

  describe('Stereotype Names', () => {
    it('should accept valid stereotype names', () => {
      const validStereotypes = ['CustomType', 'My-Service', 'App.Component', 'Version2.0', 'Web+API']

      validStereotypes.forEach((kind) => {
        @Component({ stereotype: kind })
        class TestComponent {}

        const metadata = getComponentDetails(TestComponent)
        expect(metadata?.stereotype).toBe(kind)
      })
    })

    it('should throw error for invalid stereotype names', () => {
      const invalidStereotypes = [
        '', // empty string
        '1Component', // starts with number
        'Invalid#Name', // invalid special character
        'Space Name', // contains space
        '@Component', // starts with special character
      ]

      invalidStereotypes.forEach((kind) => {
        try {
          @Component({ stereotype: kind })
          class _TestComponent {}
          throw new Error('wrong error')
        } catch (error) {
          expect(error).toBeInstanceOf(Error)
          expect((error as Error).message).toBe(`Invalid stereotype kind: '${kind}'`)
        }
      })
    })

    it('should always accept enum values', () => {
      const enumValues = Object.values(Stereotype)

      enumValues.forEach((kind) => {
        @Component({ stereotype: kind })
        class TestComponent {}

        const metadata = getComponentDetails(TestComponent)
        expect(metadata?.stereotype).toBe(kind)
      })
    })
  })

  describe('Mapping Patterns', () => {
    it('should accept valid mapping patterns', () => {
      const validPatterns = [
        // HTTP/REST patterns
        'api/v1/users',
        'users/{id}',
        'org/{orgId}/users/{userId}',
        'api.users.get',

        // Event patterns
        'user.created',
        'order.status.updated',
        'notification_sent',
        'audit-log-created',

        // Queue/Topic patterns
        'user-notifications',
        'order_processing',
        'email.notifications/high_priority',

        // gRPC patterns
        'UserService/GetUser',
        'OrderService/CreateOrder',

        // Complex patterns
        'api/v1/users/{userId}/orders/{orderId}',
        'events/user.profile.{action}',
        'notifications/email/{template}/send',
        'files/{path+}', // greedy parameter
      ]

      validPatterns.forEach((pattern) => {
        expect(isValidMappingPattern(pattern), `Pattern should be valid: ${pattern}`).toBe(true)
      })
    })

    it('should reject invalid mapping patterns', () => {
      const invalidPatterns = [
        '', // empty string
        ' ', // space
        '1api/users', // starts with number
        '/users/{id', // unclosed brace
        'user}/profile', // unopened brace
        'api//users', // consecutive slashes
        'user..profile', // consecutive dots
        'api\\users', // backslash
        'user@domain', // @ symbol
        'api$endpoint', // $ symbol
        'user+profile', // + symbol
        'files/{+}', // greedy parameter without a name
        'files/{pa+th}', // + inside a name
        'api#endpoint', // # symbol
        'user?profile', // ? symbol
        'api=endpoint', // = symbol
        'user&profile', // & symbol
      ]

      invalidPatterns.forEach((pattern) => {
        expect(isValidMappingPattern(pattern), `Pattern should be invalid: ${pattern}`).toBe(false)
      })
    })

    it('should handle edge cases', () => {
      // These are valid edge cases that should be accepted
      const validEdgeCases = [
        'a', // single letter
        'api',
        'A/b/c', // uppercase letters
        'api/v1',
        'order_123_processed',
        'user.1.created', // segment only has a number
      ]

      validEdgeCases.forEach((pattern) => {
        expect(isValidMappingPattern(pattern), `Pattern should be valid: ${pattern}`).toBe(true)
      })

      // These are invalid edge cases that should be rejected
      const invalidEdgeCases = [
        '.api', // starts with dot
        '/api', // starts with slash
        'api.', // ends with dot
        'api/', // ends with slash
        '{api}', // starts with brace
        'api{}', // empty braces
      ]

      invalidEdgeCases.forEach((pattern) => {
        expect(isValidMappingPattern(pattern), `Pattern should be invalid: ${pattern}`).toBe(false)
      })
    })
  })

  describe('@Component validation', () => {
    it('should accept valid names and namespaces', () => {
      @Component({
        name: 'valid-name',
        namespace: 'com.example.app',
      })
      class ValidComponent {}

      const metadata = getComponentDetails(ValidComponent)
      expect(metadata?.name).toBe('valid-name')
      expect(metadata?.namespace).toBe('com.example.app')
    })

    it('should accept symbol as name', () => {
      const symbolName = Symbol('TestComponent')

      @Component({
        name: symbolName,
      })
      class SymbolComponent {}

      const metadata = getComponentDetails(SymbolComponent)
      expect(metadata?.name).toBe(symbolName)
    })

    it('should throw error for invalid component name', () => {
      try {
        @Component({
          name: '1invalid-name', // starts with number
          namespace: 'com.example.app',
        })
        class _InvalidNameComponent {}
        throw new Error('wrong error')
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toBe("Invalid component name: '1invalid-name'")
      }
    })

    it('should throw error for invalid namespace', () => {
      try {
        @Component({
          name: 'valid-name',
          namespace: 'invalid..namespace', // consecutive dots
        })
        class _InvalidNamespaceComponent {}
        throw new Error('wrong error')
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toBe("Invalid component namespace: 'invalid..namespace'")
      }
    })

    it('should throw error for invalid name when using string parameter', () => {
      try {
        @Component('1invalid-name')
        class _InvalidStringNameComponent {}
        throw new Error('wrong error')
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toBe("Invalid component name: '1invalid-name'")
      }
    })

    it('should throw error when using symbol name with namespace', () => {
      try {
        @Component({
          name: Symbol('TestComponent'),
          namespace: 'com.example.app',
        })
        class _InvalidSymbolComponent {}
        throw new Error('wrong error')
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toBe('Cannot specify a namespace when using a symbol as a component name')
      }
    })
  })

  describe('@Component', () => {
    it('should mark a class with default stereotype', () => {
      @Component()
      class TestComponent {}

      const metadata = getComponentDetails(TestComponent)
      expect(metadata?.stereotype).toBe(Stereotype.Component)
      expect(metadata?.name).toBe('TestComponent')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom name as string parameter', () => {
      @Component('custom-name')
      class TestComponent {}

      const metadata = getComponentDetails(TestComponent)
      expect(metadata?.stereotype).toBe(Stereotype.Component)
      expect(metadata?.name).toBe('custom-name')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom kind via options', () => {
      @Component({ stereotype: 'CustomFeature' })
      class TestComponent {}

      const metadata = getComponentDetails(TestComponent)
      expect(metadata?.stereotype).toBe('CustomFeature')
      expect(metadata?.name).toBe('TestComponent')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom namespace', () => {
      @Component({ namespace: 'com.example.app' })
      class TestComponent {}

      const metadata = getComponentDetails(TestComponent)
      expect(metadata?.stereotype).toBe(Stereotype.Component)
      expect(metadata?.name).toBe('TestComponent')
      expect(metadata?.namespace).toBe('com.example.app')
    })

    it('should support full options configuration', () => {
      @Component({
        stereotype: 'CustomFeature',
        name: 'custom-name',
        namespace: 'com.example.app',
        metadata: { key: 'value' },
      })
      class TestComponent {}

      const metadata = getComponentDetails(TestComponent)
      expect(metadata?.stereotype).toBe('CustomFeature')
      expect(metadata?.name).toBe('custom-name')
      expect(metadata?.namespace).toBe('com.example.app')
      expect(metadata?.metadata).toEqual({ key: 'value' })
    })

    it('should throw error when used on non-class', () => {
      try {
        class _Demo {
          // @ts-expect-error: the type allows only classes, and the test checks the run-time check
          @Component()
          notAClass() {}
        }
        throw Error('wrong error')
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toBe('Stereotype decorator can only be used on classes')
      }
    })
  })

  describe('@Service', () => {
    it('should mark a class as a Service with default values', () => {
      @Service()
      class TestService {}

      const metadata = getComponentDetails(TestService)
      expect(metadata?.stereotype).toBe(Stereotype.Service)
      expect(metadata?.name).toBe('TestService')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom name', () => {
      @Service('custom-service')
      class TestService {}

      const metadata = getComponentDetails(TestService)
      expect(metadata?.stereotype).toBe(Stereotype.Service)
      expect(metadata?.name).toBe('custom-service')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support metadata', () => {
      @Service('name', { key: 'value' })
      class TestService {}

      const metadata = getComponentDetails(TestService)
      expect(metadata?.stereotype).toBe(Stereotype.Service)
      expect(metadata?.name).toBe('name')
      expect(metadata?.metadata).toEqual({ key: 'value' })
    })
  })

  describe('@Repository', () => {
    it('should mark a class as a Repository with default values', () => {
      @Repository()
      class TestRepository {}

      const metadata = getComponentDetails(TestRepository)
      expect(metadata?.stereotype).toBe(Stereotype.Repository)
      expect(metadata?.name).toBe('TestRepository')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom name', () => {
      @Repository('custom-repo')
      class TestRepository {}

      const metadata = getComponentDetails(TestRepository)
      expect(metadata?.stereotype).toBe(Stereotype.Repository)
      expect(metadata?.name).toBe('custom-repo')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support metadata', () => {
      @Repository('name', { key: 'value' })
      class TestRepository {}

      const metadata = getComponentDetails(TestRepository)
      expect(metadata?.stereotype).toBe(Stereotype.Repository)
      expect(metadata?.name).toBe('name')
      expect(metadata?.metadata).toEqual({ key: 'value' })
    })
  })

  describe('@Controller', () => {
    it('should mark a class as a Controller with default values', () => {
      @Controller()
      class TestController {}

      const metadata = getComponentDetails(TestController)
      expect(metadata?.stereotype).toBe(Stereotype.Controller)
      expect(metadata?.name).toBe('TestController')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom name', () => {
      @Controller('custom-controller')
      class TestController {}

      const metadata = getComponentDetails(TestController)
      expect(metadata?.stereotype).toBe(Stereotype.Controller)
      expect(metadata?.name).toBe('custom-controller')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support metadata', () => {
      @Controller('name', { key: 'value' })
      class TestController {}

      const metadata = getComponentDetails(TestController)
      expect(metadata?.stereotype).toBe(Stereotype.Controller)
      expect(metadata?.name).toBe('name')
      expect(metadata?.metadata).toEqual({ key: 'value' })
    })
  })

  describe('getComponentDetails', () => {
    it('should return undefined for non-decorated class', () => {
      class TestClass {}
      expect(getComponentDetails(TestClass)).toBeUndefined()
    })

    it('should return undefined for non-class values', () => {
      expect(getComponentDetails(null)).toBeUndefined()
      expect(getComponentDetails(undefined)).toBeUndefined()
      expect(getComponentDetails({})).toBeUndefined()
      expect(getComponentDetails(() => {})).toBeUndefined()
    })

    it('should handle inheritance correctly', () => {
      @Component({ namespace: 'parent' })
      class Parent {}

      @Service('child')
      class Child extends Parent {}

      const parentMetadata = getComponentDetails(Parent)
      const childMetadata = getComponentDetails(Child)

      expect(parentMetadata?.stereotype).toBe(Stereotype.Component)
      expect(parentMetadata?.namespace).toBe('parent')

      expect(childMetadata?.stereotype).toBe(Stereotype.Service)
      expect(childMetadata?.name).toBe('child')
    })
  })

  describe('@mapping decorator', () => {
    it('should decorate methods with pattern', () => {
      @Controller()
      class TestController {
        @mapping('users/{id}')
        getUser() {}
      }

      const metadata = getMappingDetails(TestController, 'getUser')
      expect(metadata?.pattern).toBe('users/{id}')
      expect(metadata?.metadata).toBeUndefined()
    })

    it('should support metadata', () => {
      @Controller()
      class TestController {
        @mapping('users', { method: 'GET' })
        listUsers() {}
      }

      const metadata = getMappingDetails(TestController, 'listUsers')
      expect(metadata?.pattern).toBe('users')
      expect(metadata?.metadata).toEqual({ method: 'GET' })
    })

    it('should throw error for invalid patterns', () => {
      try {
        @Controller()
        class _TestController {
          @mapping('/users') // Invalid: starts with slash
          listUsers() {}
        }
        throw new Error('wrong error')
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toBe("Invalid mapping pattern: '/users'")
      }
    })

    it('should throw error when used on non-methods', () => {
      try {
        class _InvalidTest {
          // @ts-expect-error: the type allows only methods, and the test checks the run-time check
          @mapping('test')
          testProperty = 'test'
        }
        throw new Error('wrong error')
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toBe('Mapping decorator can only be used on methods')
      }
    })

    // TODO looks like deno does not implement this correctly yet, static and private are not set on method context
    // it('should throw error when used on static or private methods', () => {
    //   try {
    //     @Controller()
    //     class TestController {
    //       @mapping('test')
    //       private testMethod() {}
    //     }
    //     throw new Error('wrong error')
    //   } catch (error) {
    //     expect(error).toBeInstanceOf(Error)
    //     expect((error as Error).message).toBe('Mapping decorator can only be used on public instance methods')
    //   }

    //   try {
    //     @Controller()
    //     class TestController {
    //       @mapping('test')
    //       static testMethod() {}
    //     }
    //     throw new Error('wrong error')
    //   } catch (error) {
    //     expect(error).toBeInstanceOf(Error)
    //     expect((error as Error).message).toBe('Mapping decorator can only be used on public instance methods')
    //   }
    // })

    it('should allow multiple mappings in same controller', () => {
      @Controller()
      class TestController {
        @mapping('users')
        listUsers() {}

        @mapping('users/{id}')
        getUser() {}

        @mapping('users/{id}/profile')
        getUserProfile() {}
      }

      const allMappings = getAllMappingDetails(TestController)

      expect(allMappings.size).toBe(3)
      expect(allMappings.get('listUsers')?.pattern).toBe('users')
      expect(allMappings.get('getUser')?.pattern).toBe('users/{id}')
      expect(allMappings.get('getUserProfile')?.pattern).toBe('users/{id}/profile')
    })

    it('should support different pattern types', () => {
      @Controller()
      class TestController {
        // HTTP/REST patterns
        @mapping('api/v1/users')
        listUsers() {}

        // Event patterns
        @mapping('user.created')
        handleUserCreated() {}

        // Queue/Topic patterns
        @mapping('notifications/email')
        sendEmail() {}

        // gRPC patterns
        @mapping('UserService/GetUser')
        getUser() {}
      }

      const allMappings = getAllMappingDetails(TestController)

      expect(allMappings.size).toBe(4)
      expect(allMappings.get('listUsers')?.pattern).toBe('api/v1/users')
      expect(allMappings.get('handleUserCreated')?.pattern).toBe('user.created')
      expect(allMappings.get('sendEmail')?.pattern).toBe('notifications/email')
      expect(allMappings.get('getUser')?.pattern).toBe('UserService/GetUser')
    })
  })

  describe('Component Registration', () => {
    beforeEach(() => {
      // Clear all registered components before each test
      defaultComponentCatalog.clear()
    })

    it('should register components', () => {
      @Component('test')
      class _TestComponent {}

      const components = queryComponents()
      expect(components.length).toBe(1)
      expect(components[0].name).toBe('test')
      expect(components[0].stereotype).toBe(Stereotype.Component)
    })

    it('should query components by stereotype', () => {
      @Controller('users')
      class _UsersController {}

      @Service('user-service')
      class _UserService {}

      @Repository('user-repo')
      class _UserRepository {}

      const controllers = queryComponents({
        stereotype: Stereotype.Controller,
      })
      expect(controllers.length).toBe(1)
      expect(controllers[0].name).toBe('users')

      const services = queryComponents({ stereotype: Stereotype.Service })
      expect(services.length).toBe(1)
      expect(services[0].name).toBe('user-service')

      const repos = queryComponents({ stereotype: Stereotype.Repository })
      expect(repos.length).toBe(1)
      expect(repos[0].name).toBe('user-repo')
    })

    it('should query components by namespace', () => {
      @Component({
        name: 'users',
        namespace: 'com.example.app',
      })
      class _UsersComponent {}

      @Component({
        name: 'products',
        namespace: 'com.example.shop',
      })
      class _ProductsComponent {}

      const appComponents = queryComponents({ namespace: 'com.example.app' })
      expect(appComponents.length).toBe(1)
      expect(appComponents[0].name).toBe('users')

      const allComExampleComponents = queryComponents({
        namespace: 'com.example',
      })
      expect(allComExampleComponents.length).toBe(2)
    })

    it('should query components by name', () => {
      @Component('user-service')
      class _UserService {}

      @Component('user-repository')
      class _UserRepository {}

      @Component('product-service')
      class _ProductService {}

      const userComponents = queryComponents({ name: 'user-repository' })
      expect(userComponents.length).toBe(1)

      const productComponents = queryComponents({ name: 'product-service' })
      expect(productComponents.length).toBe(1)
    })

    it('should combine multiple query criteria', () => {
      @Controller('user-controller')
      class _DefaultUserController {}

      @Controller({
        name: 'user-controller',
        namespace: 'factory',
      })
      class _FactoryUserController {}

      @Controller({
        name: 'product-controller',
        namespace: 'factory',
      })
      class _ProductController {}

      const factoryControllers = queryComponents({
        stereotype: Stereotype.Controller,
        namespace: 'factory',
      })
      expect(factoryControllers.length).toBe(2)

      const allControllers = queryComponents({
        stereotype: Stereotype.Controller,
      })
      expect(allControllers.length).toBe(3)
    })

    it('should add components to the catalog in the options', () => {
      const catalog = new ComponentCatalog()

      @Service({ name: 'isolated', catalog })
      class _Isolated {}

      @Service('shared')
      class _Shared {}

      expect(catalog.query().map((c) => c.name)).toEqual(['isolated'])
      expect(queryComponents().map((c) => c.name)).toEqual(['shared'])
      expect(catalog.size).toBe(1)
      catalog.clear()
      expect(catalog.size).toBe(0)
      expect(defaultComponentCatalog.size).toBe(1)
    })

    it('should query components by symbol name', () => {
      const name = Symbol('symbolic')
      @Component(name)
      class _Symbolic {}
      expect(queryComponents({ name }).length).toBe(1)
      expect(queryComponents({ name: 'symbolic' }).length).toBe(0)
    })
  })
})
