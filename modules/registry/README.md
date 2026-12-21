# @catalyst-ts/registry

A dependency injection registry with scopes (application, event and prototype), builders, lifecycles and
optional field decorators.

## Purpose

- **Owns:** dependency injection: component keys, scopes (application, event and prototype), builders, lifecycles and
  field decorators.
- **Follows:** no external standard. The optional field decorators follow TC39 decorators.
- **Not here:** the metadata of classes and the component catalog (`stereotypes`).

## Install

```sh
npm install @catalyst-ts/registry
```

## Example

```ts
import { createRegistry, Scope } from '@catalyst-ts/registry'

const registry = createRegistry()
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

## Typed keys

With a plain key, the caller of `locate` gives the type, and nothing checks it. A key from `defineKey` carries the type
of the component: `locate` returns that type, and `add` checks that the provider makes it. At run time the key is the
string, so `has`, `alias`, `list` and the decorators take it as any other key.

```ts
import { createRegistry, defineKey, Scope } from '@catalyst-ts/registry'

interface Clock {
  now(): Date
}

const CLOCK = defineKey<Clock>('service/clock')

const registry = createRegistry()
registry.add(CLOCK, Scope.Application, async () => ({ now: () => new Date() }))

const clock = await registry.locate(CLOCK) // a Clock, without a type argument
console.log(clock.now().toISOString())
```

Define the key once, next to the type, and import it where you add and locate the component.

## Event-scoped components

An Event-scoped component has one instance for each event. In an event scope of `@catalyst-ts/async-context` (each
request, message and scheduled run of the catalyst runtimes has one), `locate()` needs no event, and the instances are
destroyed when the event ends.

```ts
import { runInEventScope } from '@catalyst-ts/async-context'
import { createRegistry, Scope } from '@catalyst-ts/registry'

const registry = createRegistry()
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
