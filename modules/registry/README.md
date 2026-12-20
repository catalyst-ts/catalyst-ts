# @catalyst-ts/registry

A dependency injection registry with scopes (application, event and prototype), builders, lifecycles and
optional field decorators.

## Install

```sh
npm install @catalyst-ts/registry
```

## Example

```ts
import { componentRegistry, Scope } from '@catalyst-ts/registry'

const registry = componentRegistry()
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

## Event-scoped components

An Event-scoped component has one instance for each event. In an event scope of `@catalyst-ts/async-context` (each
request, message and scheduled run of the catalyst runtimes has one), `locate()` needs no event, and the instances are
destroyed when the event ends.

```ts
import { runInEventScope } from '@catalyst-ts/async-context'
import { componentRegistry, Scope } from '@catalyst-ts/registry'

const registry = componentRegistry()
registry.add({
  key: 'unit-of-work',
  scope: Scope.Event,
  factory: async (_registry, event) => ({ eventId: event?.eventId, changes: [] as string[] }),
})

await runInEventScope({ eventId: 'r-1', trigger: 'http' }, async () => {
  const unit = await registry.locate<{ eventId: string; changes: string[] }>('unit-of-work')
  console.log(unit.eventId) // r-1, and the same instance for each locate() in this event
})
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
