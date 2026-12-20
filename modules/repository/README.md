# @catalyst-ts/repository

Lazy connection templates, health checks, a health-check filter, and SQL and CRUD repository interfaces.
`@catalyst-ts/repository/testing` has an in-memory CRUD repository.

## Install

```sh
npm install @catalyst-ts/repository
```

## Example

```ts
import { createConnectionTemplate } from '@catalyst-ts/repository'
import { createInMemoryCrudRepository } from '@catalyst-ts/repository/testing'

// The connection opens on first use, and the health check reports its state
const database = createConnectionTemplate({
  connect: async () => ({ query: async (sql: string) => [{ sql }] }),
  check: async () => undefined,
})
console.log(await database.execute((client) => client.query('select 1')))

const orders = createInMemoryCrudRepository<{ id: string; item: string }, string>((order) => order.id)
await orders.save({ id: 'o-1', item: 'book' })
console.log(await orders.findById('o-1'))
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
