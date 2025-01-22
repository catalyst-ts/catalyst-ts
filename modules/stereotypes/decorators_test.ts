import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { Component, Controller, DEFAULT_NAMESPACE, getComponentStereotype, Repository, Service } from './decorators.ts'
import { isValidComponentName, isValidComponentNamespace, Stereotype } from './types.ts'

describe('Stereotype Decorators', () => {
  describe('Component Names', () => {
    it('should accept valid component names', () => {
      const validNames = [
        'MyComponent',
        'user-service',
        'path/to/component',
        'name_with_underscore',
        'template{id}',
      ]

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
      const validStereotypes = [
        'CustomType',
        'My-Service',
        'App.Component',
        'Version2.0',
        'Web+API',
      ]

      validStereotypes.forEach((kind) => {
        @Component({ kind })
        class TestComponent {}

        const metadata = getComponentStereotype(TestComponent)
        expect(metadata?.kind).toBe(kind)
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
          @Component({ kind })
          class TestComponent {}
          expect(true).toBe(false) // Should not reach here
        } catch (error) {
          expect(error).toBeInstanceOf(Error)
          expect((error as any).message).toBe(`Invalid stereotype kind: ${kind}`)
        }
      })
    })

    it('should always accept enum values', () => {
      const enumValues = Object.values(Stereotype)

      enumValues.forEach((kind) => {
        @Component({ kind })
        class TestComponent {}

        const metadata = getComponentStereotype(TestComponent)
        expect(metadata?.kind).toBe(kind)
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

      const metadata = getComponentStereotype(ValidComponent)
      expect(metadata?.name).toBe('valid-name')
      expect(metadata?.namespace).toBe('com.example.app')
    })

    it('should accept symbol as name', () => {
      const symbolName = Symbol('TestComponent')

      @Component({
        name: symbolName,
      })
      class SymbolComponent {}

      const metadata = getComponentStereotype(SymbolComponent)
      expect(metadata?.name).toBe(symbolName)
    })

    it('should throw error for invalid component name', () => {
      try {
        @Component({
          name: '1invalid-name', // starts with number
          namespace: 'com.example.app',
        })
        class InvalidNameComponent {}
        expect(true).toBe(false) // Should not reach here
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as any).message).toBe('Invalid component name: 1invalid-name')
      }
    })

    it('should throw error for invalid namespace', () => {
      try {
        @Component({
          name: 'valid-name',
          namespace: 'invalid..namespace', // consecutive dots
        })
        class InvalidNamespaceComponent {}
        expect(true).toBe(false) // Should not reach here
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as any).message).toBe('Invalid component namespace: invalid..namespace')
      }
    })

    it('should throw error for invalid name when using string parameter', () => {
      try {
        @Component('1invalid-name')
        class InvalidStringNameComponent {}
        expect(true).toBe(false) // Should not reach here
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as any).message).toBe('Invalid component name: 1invalid-name')
      }
    })

    it('should throw error when using symbol name with namespace', () => {
      try {
        @Component({
          name: Symbol('TestComponent'),
          namespace: 'com.example.app',
        })
        class InvalidSymbolComponent {}
        expect(true).toBe(false) // Should not reach here
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as any).message).toBe('Cannot specify a namespace when using a symbol as a component name')
      }
    })
  })

  describe('@Component', () => {
    it('should mark a class with default stereotype', () => {
      @Component()
      class TestComponent {}

      const metadata = getComponentStereotype(TestComponent)
      expect(metadata?.kind).toBe(Stereotype.Component)
      expect(metadata?.name).toBe('TestComponent')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom name as string parameter', () => {
      @Component('custom-name')
      class TestComponent {}

      const metadata = getComponentStereotype(TestComponent)
      expect(metadata?.kind).toBe(Stereotype.Component)
      expect(metadata?.name).toBe('custom-name')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom kind via options', () => {
      @Component({ kind: 'CustomFeature' })
      class TestComponent {}

      const metadata = getComponentStereotype(TestComponent)
      expect(metadata?.kind).toBe('CustomFeature')
      expect(metadata?.name).toBe('TestComponent')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom namespace', () => {
      @Component({ namespace: 'com.example.app' })
      class TestComponent {}

      const metadata = getComponentStereotype(TestComponent)
      expect(metadata?.kind).toBe(Stereotype.Component)
      expect(metadata?.name).toBe('TestComponent')
      expect(metadata?.namespace).toBe('com.example.app')
    })

    it('should support full options configuration', () => {
      @Component({
        kind: 'CustomFeature',
        name: 'custom-name',
        namespace: 'com.example.app',
        metadata: { key: 'value' },
      })
      class TestComponent {}

      const metadata = getComponentStereotype(TestComponent)
      expect(metadata?.kind).toBe('CustomFeature')
      expect(metadata?.name).toBe('custom-name')
      expect(metadata?.namespace).toBe('com.example.app')
      expect(metadata?.metadata).toEqual({ key: 'value' })
    })

    it('should throw error when used on non-class', () => {
      try {
        class Demo {
          @Component()
          notAClass() {}
        }
        throw Error('wrong error')
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect((error as any).message).toBe('Stereotype decorator can only be used on classes')
      }
    })
  })

  describe('@Service', () => {
    it('should mark a class as a Service with default values', () => {
      @Service()
      class TestService {}

      const metadata = getComponentStereotype(TestService)
      expect(metadata?.kind).toBe(Stereotype.Service)
      expect(metadata?.name).toBe('TestService')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom name', () => {
      @Service('custom-service')
      class TestService {}

      const metadata = getComponentStereotype(TestService)
      expect(metadata?.kind).toBe(Stereotype.Service)
      expect(metadata?.name).toBe('custom-service')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support metadata', () => {
      @Service('name', { key: 'value' })
      class TestService {}

      const metadata = getComponentStereotype(TestService)
      expect(metadata?.kind).toBe(Stereotype.Service)
      expect(metadata?.name).toBe('name')
      expect(metadata?.metadata).toEqual({ key: 'value' })
    })
  })

  describe('@Repository', () => {
    it('should mark a class as a Repository with default values', () => {
      @Repository()
      class TestRepository {}

      const metadata = getComponentStereotype(TestRepository)
      expect(metadata?.kind).toBe(Stereotype.Repository)
      expect(metadata?.name).toBe('TestRepository')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom name', () => {
      @Repository('custom-repo')
      class TestRepository {}

      const metadata = getComponentStereotype(TestRepository)
      expect(metadata?.kind).toBe(Stereotype.Repository)
      expect(metadata?.name).toBe('custom-repo')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support metadata', () => {
      @Repository('name', { key: 'value' })
      class TestRepository {}

      const metadata = getComponentStereotype(TestRepository)
      expect(metadata?.kind).toBe(Stereotype.Repository)
      expect(metadata?.name).toBe('name')
      expect(metadata?.metadata).toEqual({ key: 'value' })
    })
  })

  describe('@Controller', () => {
    it('should mark a class as a Controller with default values', () => {
      @Controller()
      class TestController {}

      const metadata = getComponentStereotype(TestController)
      expect(metadata?.kind).toBe(Stereotype.Controller)
      expect(metadata?.name).toBe('TestController')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support custom name', () => {
      @Controller('custom-controller')
      class TestController {}

      const metadata = getComponentStereotype(TestController)
      expect(metadata?.kind).toBe(Stereotype.Controller)
      expect(metadata?.name).toBe('custom-controller')
      expect(metadata?.namespace).toBe(DEFAULT_NAMESPACE)
    })

    it('should support metadata', () => {
      @Controller('name', { key: 'value' })
      class TestController {}

      const metadata = getComponentStereotype(TestController)
      expect(metadata?.kind).toBe(Stereotype.Controller)
      expect(metadata?.name).toBe('name')
      expect(metadata?.metadata).toEqual({ key: 'value' })
    })
  })

  describe('getComponentStereotype', () => {
    it('should return undefined for non-decorated class', () => {
      class TestClass {}
      expect(getComponentStereotype(TestClass)).toBeUndefined()
    })

    it('should return undefined for non-class values', () => {
      expect(getComponentStereotype(null)).toBeUndefined()
      expect(getComponentStereotype(undefined)).toBeUndefined()
      expect(getComponentStereotype({})).toBeUndefined()
      expect(getComponentStereotype(() => {})).toBeUndefined()
    })

    it('should handle inheritance correctly', () => {
      @Component({ namespace: 'parent' })
      class Parent {}

      @Service('child')
      class Child extends Parent {}

      const parentMetadata = getComponentStereotype(Parent)
      const childMetadata = getComponentStereotype(Child)

      expect(parentMetadata?.kind).toBe(Stereotype.Component)
      expect(parentMetadata?.namespace).toBe('parent')

      expect(childMetadata?.kind).toBe(Stereotype.Service)
      expect(childMetadata?.name).toBe('child')
    })
  })
})
