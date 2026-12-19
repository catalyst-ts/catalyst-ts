# @catalyst-ts/cache

An object cache interface, an in-memory cache with a TTL and a size limit, and `getOrLoad` to load a value on a
cache miss.

## Install

```sh
npm install @catalyst-ts/cache
```

## Example

```ts
import { getOrLoad, InMemoryObjectCache } from '@catalyst-ts/cache'

const cache = new InMemoryObjectCache<{ name: string }>({ ttlMs: 60_000, maxEntries: 1000 })

const user = await getOrLoad(cache, 'user/ann', async () => ({ name: 'Ann' }))
console.log(user, await cache.get('user/ann'))
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
