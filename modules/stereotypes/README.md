# @catalyst-ts/stereotypes

Component stereotypes (component, service, controller, repository), request mappings and a component catalog. Use
the plain functions shown here, or the same metadata as TC39 decorators.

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

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
