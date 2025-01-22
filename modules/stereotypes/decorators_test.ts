import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { Component, Controller, getStereotype, Repository, Service, Stereotype } from './decorators.ts'

describe('Stereotype Decorators', () => {
  describe('@Component', () => {
    it('should mark a class as a component with default stereotype', () => {
      @Component()
      class TestComponent {
        test() {
          return 'test'
        }
      }

      expect(getStereotype(TestComponent)).toBe(Stereotype.Component)
    })

    it('should support custom stereotypes', () => {
      @Component('CustomComponent')
      class TestComponent {
        test() {
          return 'test'
        }
      }

      expect(getStereotype(TestComponent)).toBe('CustomComponent')
    })

    it('should throw error when used on non-class', () => {
      expect(() => {
        class TestClass {
          @Component()
          test() {}
        }
        new TestClass()
      }).toThrow('@Component can only be used on classes')
    })
  })

  describe('@Service', () => {
    it('should mark a class as a service', () => {
      @Service()
      class TestService {
        serve() {
          return 'serving'
        }
      }

      expect(getStereotype(TestService)).toBe(Stereotype.Service)
    })

    it('should throw error when used on non-class', () => {
      expect(() => {
        class TestClass {
          @Service()
          serve() {}
        }
        new TestClass()
      }).toThrow('@Service can only be used on classes')
    })
  })

  describe('@Repository', () => {
    it('should mark a class as a repository', () => {
      @Repository()
      class TestRepository {
        find() {
          return 'found'
        }
      }

      expect(getStereotype(TestRepository)).toBe(Stereotype.Repository)
    })

    it('should throw error when used on non-class', () => {
      expect(() => {
        class TestClass {
          @Repository()
          find() {}
        }
        new TestClass()
      }).toThrow('@Repository can only be used on classes')
    })
  })

  describe('@Controller', () => {
    it('should mark a class as a controller', () => {
      @Controller()
      class TestController {
        handle() {
          return 'handled'
        }
      }

      expect(getStereotype(TestController)).toBe(Stereotype.Controller)
    })

    it('should throw error when used on non-class', () => {
      expect(() => {
        class TestClass {
          @Controller()
          handle() {}
        }
        new TestClass()
      }).toThrow('@Controller can only be used on classes')
    })
  })

  describe('getStereotype', () => {
    it('should return undefined for non-decorated class', () => {
      class TestClass {}
      expect(getStereotype(TestClass)).toBeUndefined()
    })

    it('should return correct stereotype for each decorator type', () => {
      @Component()
      class ComponentClass {}

      @Service()
      class ServiceClass {}

      @Repository()
      class RepositoryClass {}

      @Controller()
      class ControllerClass {}

      expect(getStereotype(ComponentClass)).toBe(Stereotype.Component)
      expect(getStereotype(ServiceClass)).toBe(Stereotype.Service)
      expect(getStereotype(RepositoryClass)).toBe(Stereotype.Repository)
      expect(getStereotype(ControllerClass)).toBe(Stereotype.Controller)
    })
  })
})
