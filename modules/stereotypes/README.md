# @catalyst-ts/stereotypes

Component stereotypes (component, service, controller, repository), request mappings and a component catalog. Use
the plain functions shown here, or the same metadata as TC39 decorators.

## Purpose

- **Owns:** the metadata of classes (stereotypes and mappings), the component catalog, and routes from mapped methods.
- **Follows:** TC39 decorators and decorator metadata.
- **Not here:** the dispatchers. Only the application depends on this package: the dispatchers take its routes by their
  shape.

## Install

```sh
npm install @catalyst-ts/stereotypes
```

## Example

```ts
import { createRegistry } from '@catalyst-ts/registry'
import { createComponentCatalog, defineComponent, registerComponents, Stereotype } from '@catalyst-ts/stereotypes'

class GreetingService {
  greet(name: string): string {
    return `Hello, ${name}`
  }
}

const catalog = createComponentCatalog()
defineComponent(GreetingService, { stereotype: Stereotype.Service, namespace: 'service', name: 'greeting', catalog })

const registry = createRegistry()
registerComponents(registry, { catalog })
const service = await registry.locate<GreetingService>('service/greeting')
console.log(service.greet('Ann'))
```

## Routes from classes

`mappedRoutes` gives a route for each mapped method of a class, and `catalogRoutes` gives the routes of the
`@Controller` classes in a registry. A route is `{ pattern, metadata, handler }`, and a dispatcher takes it by that
shape, so the dispatcher packages do not depend on this package:

```ts
import { createHttpDispatcher } from '@catalyst-ts/http-controller'
import {
  createComponentCatalog,
  defineComponent,
  defineMapping,
  mappedRoutes,
  Stereotype,
} from '@catalyst-ts/stereotypes'

class OrderController {
  async get() {
    return { statusCode: 200, body: { id: '1' } }
  }
}

const catalog = createComponentCatalog()
defineComponent(OrderController, { stereotype: Stereotype.Controller, metadata: { path: 'v1' }, catalog })
defineMapping(OrderController, 'get', 'orders/{id}', { method: 'GET' })

const dispatcher = createHttpDispatcher().addRoutes(mappedRoutes(OrderController, () => new OrderController()))
console.log(dispatcher.routes().map((route) => `${route.method} ${route.pattern}`))
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
