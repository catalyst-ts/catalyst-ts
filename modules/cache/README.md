# @catalyst-ts/cache

An object cache interface with `getOrLoad` to load a value on a cache miss (each key once at a time), a base class for
other stores, and an in-memory cache with a TTL and a size limit.

## Purpose

- **Owns:** the object cache interface with `getOrLoad`, a base class for stores, and an in-memory cache.
- **Follows:** no external standard: the interface stays small, so that a store for another service can implement it.
- **Not here:** the client of a cache service: a store package or the application implements the interface.

## Install

```sh
npm install @catalyst-ts/cache
```

## Example

```ts
import { createInMemoryObjectCache } from '@catalyst-ts/cache'

const cache = createInMemoryObjectCache<{ name: string }>({ ttlMs: 60_000, maxEntries: 1000 })

const user = await cache.getOrLoad('user/ann', async () => ({ name: 'Ann' }))
console.log(user, await cache.get('user/ann'))
```

## Another store

Extend `BaseObjectCache` and give `get`, `set` and `delete`: it gives `getOrLoad`. Override `getOrLoad` when the store
can do it in one step.

```ts
import { BaseObjectCache, type CacheSetOptions } from '@catalyst-ts/cache'

class MapCache<T> extends BaseObjectCache<T> {
  readonly #map = new Map<string, T>()

  async get(key: string): Promise<T | undefined> {
    return this.#map.get(key)
  }

  async set(key: string, value: T, _options?: CacheSetOptions): Promise<void> {
    this.#map.set(key, value)
  }

  async delete(key: string): Promise<void> {
    this.#map.delete(key)
  }
}

console.log(await new MapCache<number>().getOrLoad('n', async () => 42))
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
