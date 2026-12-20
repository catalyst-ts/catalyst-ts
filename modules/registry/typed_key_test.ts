import { describe, expect, expectTypeOf, it } from 'vitest'

import { createRegistry } from './registry.ts'
import { defineKey, Scope, type TypedKey } from './types.ts'

interface Orders {
  find(id: string): string
}

interface Animal {
  name: string
}

interface Dog extends Animal {
  bark(): string
}

const ORDERS = defineKey<Orders>('repository/orders')

describe('defineKey', () => {
  it('is the string key at run time', () => {
    expect(ORDERS).toBe('repository/orders')
    expect(typeof ORDERS).toBe('string')
  })

  it('throws for an invalid key', () => {
    expect(() => defineKey('1-not-valid')).toThrow(TypeError)
  })

  it('locate returns the type of the key', async () => {
    const registry = createRegistry()
    registry.add(ORDERS, Scope.Application, async () => ({ find: (id: string) => `order ${id}` }))

    const orders = await registry.locate(ORDERS)
    expectTypeOf(orders).toEqualTypeOf<Orders>()
    expect(orders.find('1')).toBe('order 1')

    const fromOptions = await registry.locate({ key: ORDERS })
    expectTypeOf(fromOptions).toEqualTypeOf<Orders>()

    const optional = await registry.locate({ key: defineKey<Orders>('repository/none'), optional: true })
    expectTypeOf(optional).toEqualTypeOf<Orders | undefined>()
    expect(optional).toBeUndefined()
  })

  it('add checks that the provider makes the type of the key', () => {
    const registry = createRegistry()
    const DOG = defineKey<Dog>('animal/dog')

    // @ts-expect-error an Animal is not a Dog
    registry.add(DOG, Scope.Application, async (): Promise<Animal> => ({ name: 'cat' }))

    registry.add({
      // @ts-expect-error an Animal is not a Dog
      key: defineKey<Dog>('animal/dog-from-options'),
      scope: Scope.Application,
      factory: async (): Promise<Animal> => ({ name: 'cat' }),
    })

    // A subtype is correct, in both forms
    const ANIMAL = defineKey<Animal>('animal/any')
    registry.add(ANIMAL, Scope.Application, async (): Promise<Dog> => ({ name: 'rex', bark: () => 'woof' }))
    registry.add({
      key: defineKey<Animal>('animal/other'),
      scope: Scope.Application,
      factory: async (): Promise<Dog> => ({ name: 'rex', bark: () => 'woof' }),
    })
  })

  it('a plain string is not a typed key, and a plain key still works', async () => {
    // @ts-expect-error a plain string has no component type
    const key: TypedKey<Orders> = 'repository/orders'
    expect(key).toBe('repository/orders')

    const registry = createRegistry()
    registry.add('config/prefix', Scope.Application, async () => 'order-')
    expectTypeOf(await registry.locate<string>('config/prefix')).toEqualTypeOf<string>()
    expectTypeOf(await registry.locate('config/prefix')).toEqualTypeOf<unknown>()
  })

  it('a type argument that does not match the key is an error', async () => {
    const registry = createRegistry()
    registry.add(ORDERS, Scope.Application, async () => ({ find: (id: string) => id }))
    // @ts-expect-error the key is for Orders
    await registry.locate<Dog>(ORDERS).catch(() => undefined)
  })
})
