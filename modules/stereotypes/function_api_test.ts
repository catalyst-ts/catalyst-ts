import { $required, createRegistry, locate, Scope } from '@catalyst-ts/registry'
import { describe, expect, it } from 'vitest'

import {
  Controller,
  componentKey,
  createComponentCatalog,
  defineComponent,
  defineMapping,
  getAllMappingDetails,
  getComponentDetails,
  getMappingDetails,
  mapping,
  registerComponents,
  Service,
} from './decorators.ts'
import { Stereotype } from './types.ts'

describe('defineComponent', () => {
  it('records the same details as the decorator', () => {
    const catalog = createComponentCatalog()
    class UserController {
      getUser(): string {
        return 'user'
      }
    }
    defineComponent(UserController, {
      stereotype: Stereotype.Controller,
      namespace: 'users',
      metadata: { version: 'v1' },
      scope: Scope.Event,
      catalog,
    })

    expect(getComponentDetails(UserController)).toEqual({
      stereotype: 'Controller',
      name: 'UserController',
      namespace: 'users',
      metadata: { version: 'v1' },
      key: undefined,
      scope: 'Event',
    })
    expect(catalog.query({ stereotype: Stereotype.Controller }).map((c) => c.constructor)).toEqual([UserController])
  })

  it('validates the options', () => {
    const catalog = createComponentCatalog()
    class A {}
    expect(() => defineComponent(A, { name: '1bad', catalog })).toThrow("Invalid component name: '1bad'")
    expect(() => defineComponent(A, { key: '1bad', catalog })).toThrow("Invalid component key: '1bad'")
    expect(() => defineComponent(A, { scope: 'Forever' as Scope, catalog })).toThrow(
      "Invalid component scope: 'Forever'",
    )
    expect(catalog.size).toBe(0)
  })
})

describe('defineMapping', () => {
  it('maps a method without decorators, and mixes with @mapping in a subclass', () => {
    class Base {
      list(): string[] {
        return []
      }
    }
    defineMapping(Base, 'list', 'users', { method: 'GET' })

    class Child extends Base {
      @mapping('users/{id}')
      get(): string {
        return 'user'
      }
    }

    expect(getMappingDetails(Base, 'list')).toEqual({ pattern: 'users', metadata: { method: 'GET' } })
    expect([...getAllMappingDetails(Base).keys()]).toEqual(['list'])
    expect([...getAllMappingDetails(Child).keys()]).toEqual(['list', 'get'])
  })

  it('keeps the mappings of a subclass out of its parent class', () => {
    class Parent {
      @mapping('parent')
      a(): void {}
    }
    class Child extends Parent {
      b(): void {}
    }
    defineMapping(Child, 'b', 'child')

    expect([...getAllMappingDetails(Parent).keys()]).toEqual(['a'])
    expect([...getAllMappingDetails(Child).keys()]).toEqual(['a', 'b'])
  })

  it('rejects a name that is not a method, and an invalid pattern', () => {
    class A {
      field = 1
      method(): void {}
    }
    expect(() => defineMapping(A, 'field', 'a')).toThrow("Mapping target 'field' is not a method of 'A'")
    expect(() => defineMapping(A, 'method', '//')).toThrow("Invalid mapping pattern: '//'")
  })
})

describe('componentKey', () => {
  it('uses the key, then namespace/name, then the name', () => {
    const symbol = Symbol('s')
    expect(componentKey({ stereotype: 'Service', name: 'A', key: 'custom' })).toBe('custom')
    expect(componentKey({ stereotype: 'Service', name: 'A', namespace: 'app.users' })).toBe('app.users/A')
    expect(componentKey({ stereotype: 'Service', name: 'A' })).toBe('A')
    expect(componentKey({ stereotype: 'Service', name: symbol })).toBe(symbol)
  })
})

describe('registerComponents', () => {
  it('registers the components with key, scope and metadata, and the registry injects their fields', async () => {
    const catalog = createComponentCatalog()

    @Service({ name: 'userService', catalog })
    class UserService {
      find(id: string): string {
        return `user ${id}`
      }
    }

    @Controller({ namespace: 'users', scope: Scope.Event, metadata: { version: 'v1' }, catalog })
    class UserController {
      @locate('userService') service = $required<UserService>()
      get(id: string): string {
        return this.service.find(id)
      }
    }

    const registry = createRegistry()
    expect(registerComponents(registry, { catalog })).toEqual(['userService', 'users/UserController'])

    expect(registry.scopeOf('userService')).toBe(Scope.Application)
    expect(registry.scopeOf('users/UserController')).toBe(Scope.Event)
    expect(registry.getMetadata('users/UserController')).toEqual({
      stereotype: 'Controller',
      name: 'UserController',
      namespace: 'users',
      metadata: { version: 'v1' },
    })

    const controller = await registry.locate<UserController>('users/UserController', { eventId: 'e1' })
    expect(controller).toBeInstanceOf(UserController)
    expect(controller.get('7')).toBe('user 7')
  })

  it('registers only the components that match the query, and can override', async () => {
    const catalog = createComponentCatalog()
    class Controller1 {}
    class Service1 {}
    defineComponent(Controller1, { stereotype: Stereotype.Controller, catalog })
    defineComponent(Service1, { stereotype: Stereotype.Service, catalog })

    const registry = createRegistry()
    registry.add('Controller1', Scope.Application, async () => 'old')
    expect(() => registerComponents(registry, { catalog })).toThrow("Key already in use: 'Controller1'")
    expect(
      registerComponents(registry, { catalog, query: { stereotype: Stereotype.Controller }, override: true }),
    ).toEqual(['Controller1'])
    expect(registry.has('Service1')).toBe(false)
    expect(await registry.locate('Controller1')).toBeInstanceOf(Controller1)
  })
})
