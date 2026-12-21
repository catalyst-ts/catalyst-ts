import { createRegistry } from '@catalyst-ts/registry'
import { describe, expect, it } from 'vitest'

import { createComponentCatalog, defineComponent, defineMapping, registerComponents } from './decorators.ts'
import { catalogRoutes, mappedRoutes } from './routes.ts'
import { Stereotype } from './types.ts'

interface Message {
  readonly body: string
}

describe('mappedRoutes', () => {
  it('gives a route for each mapped method, with the metadata of the component and the mapping', async () => {
    class OrderReceiver {
      readonly name = 'orders'
      async placed(message: Message) {
        return `${this.name}: ${message.body}`
      }
    }
    const catalog = createComponentCatalog()
    defineComponent(OrderReceiver, { stereotype: Stereotype.Controller, metadata: { version: '1' }, catalog })
    defineMapping(OrderReceiver, 'placed', 'order-placed', { version: '2', durable: true })

    const routes = mappedRoutes(OrderReceiver, (_message: Message) => new OrderReceiver())
    expect(routes.map(({ pattern, metadata }) => ({ pattern, metadata }))).toEqual([
      {
        pattern: 'order-placed',
        metadata: { version: '2', durable: true, controller: 'OrderReceiver', handler: 'placed' },
      },
    ])
    expect(await routes[0]?.handler({ body: 'A-1' })).toBe('orders: A-1')
  })

  it('throws for a class without mappings', () => {
    class Empty {}
    expect(() => mappedRoutes(Empty, () => new Empty())).toThrow("Controller 'Empty' has no mappings")
  })
})

describe('catalogRoutes', () => {
  it('gives the routes of the classes of a stereotype, with the instances from the registry', async () => {
    class PingController {
      async ping() {
        return 'pong'
      }
    }
    class PingService {
      async ping() {
        return 'not a controller'
      }
    }
    const catalog = createComponentCatalog()
    defineComponent(PingController, { stereotype: Stereotype.Controller, name: 'ping', catalog })
    defineMapping(PingController, 'ping', 'ping')
    defineComponent(PingService, { stereotype: Stereotype.Service, name: 'service', catalog })
    defineMapping(PingService, 'ping', 'service-ping')
    const registry = createRegistry()
    registerComponents(registry, { catalog })

    const routes = catalogRoutes(registry, { catalog })
    expect(routes.map((route) => route.pattern)).toEqual(['ping'])
    expect(await routes[0]?.handler(undefined)).toBe('pong')
    expect(catalogRoutes(registry, { catalog, stereotype: Stereotype.Service }).map((r) => r.pattern)).toEqual([
      'service-ping',
    ])
  })
})
