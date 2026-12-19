# @catalyst-ts/registry

A dependency injection registry with scopes (application, event and prototype), builders, lifecycles and
optional field decorators.

## Install

```sh
npm install @catalyst-ts/registry
```

## Example

```ts
import { DefaultRegistry, Scope } from '@catalyst-ts/registry'

const registry = new DefaultRegistry()
registry.add({ key: 'config/prefix', scope: Scope.Application, factory: async () => 'order-' })
registry.add({
  key: 'service/ids',
  scope: Scope.Application,
  factory: async (registry) => {
    const prefix = await registry.locate<string>('config/prefix')
    return { next: () => `${prefix}${crypto.randomUUID()}` }
  },
})

const ids = await registry.locate<{ next(): string }>('service/ids')
console.log(ids.next())
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
